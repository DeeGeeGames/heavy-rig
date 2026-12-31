import type { Contract, MissionMap } from './campaign-types';
import { isAuthoredContract } from './contract-chains';
import { terrainPathClear, type FieldTerrain } from './field-terrain';
import { isContainment } from './infestation';
import { isLifeline } from './lifeline';
import { selectedVariant } from './mission-variants';
import { roadDistance } from './road-paint';
import type { RoutePostKind, RoutePostPlacement } from './route-posts';
import type { Point } from './simulation';
import { groundHeight, groundNormal } from './terrain-elevation';
import { mixSeed, randomSource } from './universe';

const groups: readonly (readonly RoutePostKind[])[] = [
	['nest'], ['infantry'], ['nest', 'infantry'], ['nest', 'nest'],
	['fuel', 'infantry'], ['fuel', 'nest', 'infantry'], ['truck', 'truck'],
];
const distance = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };

interface Lane { road: readonly Point[]; from: Point; to: Point; length: number; focus?: number }
const RAID_SEARCH_RADIUS = 950;

// Reserve the long roads between Raid sites before distributing extra groups.
// Distances along a road survive the field's rotations and changing bends.
const raidApproaches = function (roads: FieldTerrain['roads'], lanes: readonly Lane[], dispatch: readonly Lane[], count: number) {
	const [, haul, delivery, north, detour] = roads;
	const along = function (road: readonly Point[] | undefined, fraction: number) {
		const route = lanes.filter(function (lane) { return lane.road === road; });
		let offset = route.reduce(function (sum, lane) { return sum + lane.length; }, 0) * fraction;
		return route.flatMap(function (lane) {
			const focus = offset;
			offset -= lane.length;
			return focus >= -RAID_SEARCH_RADIUS && focus <= lane.length + RAID_SEARCH_RADIUS ? [{ ...lane, focus }] : [];
		});
	};
	return [
		// The radio looks over the near bank. Another group guards the depot approach.
		along(haul, .29), along(haul, .67),
		...(count === 5 ? [along(delivery, .48)] : [along(delivery, .31), along(delivery, .65)]),
		dispatch, along(north, .54), ...(count === 7 ? [along(detour, .4)] : []),
	];
};

// Small bases follow the slope, but shouldn't straddle a sharp crest.
const footing = Array.from({ length: 8 }, function (_, i) {
	const angle = i * Math.PI / 4;
	return { dx: 24 * Math.cos(angle), dy: 24 * Math.sin(angle) };
});
const supported = function (terrain: FieldTerrain, post: RoutePostPlacement, end: Point) {
	const steps = post.patrolEnd ? 8 : 0;
	for (let i = 0; i <= steps; i++) {
		const t = steps ? i / steps : 0;
		const x = post.x + t * (end.x - post.x), y = post.y + t * (end.y - post.y);
		const normal = groundNormal(terrain, { x, y });
		if (normal.elevation < (post.patrolEnd ? .94 : .965)) return false;
		const z = groundHeight(terrain, { x, y });
		for (const { dx, dy } of footing) {
			const level = z - (dx * normal.x + dy * normal.y) / normal.elevation;
			if (Math.abs(groundHeight(terrain, { x: x + dx, y: y + dy }) - level) > 3.5) return false;
		}
	}
	return true;
};

// Survey the finished field so adding an encounter never shifts a road, a
// garrison roll, an objective or the landing sites on a replayed seed.
export const planRoutePosts = function (contract: Contract, map: MissionMap, garrison: readonly Point[]): RoutePostPlacement[] {
	const terrain = map.terrain;
	if (!terrain || contract.fieldLayout !== 'spread-sites' || contract.kind === 'defend' || contract.kind === 'escort'
		|| selectedVariant(contract) || isAuthoredContract(contract) || isContainment(contract) || isLifeline(contract)) return [];

	const random = randomSource(mixSeed(contract.seed, 0x504f5354));
	const posts: RoutePostPlacement[] = [];
	const field = terrain.site ? { obstacles: [...terrain.obstacles, terrain.site] } : terrain;
	const pickups = [map.extraction, ...terrain.elevation?.pickupSites ?? []];
	const clear = function (post: RoutePostPlacement) {
		const end = post.patrolEnd ?? post;
		if ([post, end].some(function (p) { return Math.min(p.x, p.y, map.width - p.x, map.height - p.y) < 100; })) return false;
		const gap = function (point: Point) { return roadDistance(point, post, end); };
		if (gap(map.drop) < 800 || gap(map.objective) < 650 || map.sites.some(function (site) { return gap(site) < 580; })
			|| pickups.some(function (site) { return gap(site) < 430; })
			|| garrison.some(function (unit) { return gap(unit) < 160; })
			|| map.landmarks.some(function (mark) { return gap(mark) < mark.radius + 34; })) return false;
		// A single clearance covers the largest post and a truck's entire run.
		return terrainPathClear(field, post, end, 34) && supported(terrain, post, end);
	};

	// The dispatch road leaves the drop. On both crossings, side roads
	// terminate at the junctions on opposite banks.
	const junction = function (point: Point) {
		return terrain.roads.some(function (road) {
			const start = road[0], end = road.at(-1);
			return start && end && (distance(start, point) < 1 || distance(end, point) < 1);
		});
	};
	const lanes: Lane[] = terrain.roads.flatMap(function (road) {
		return road.flatMap(function (to, i) {
			const from = road[i - 1];
			const length = from ? distance(from, to) : 0;
			return from && length >= 600 ? [{ road, from, to, length }] : [];
		});
	});
	if (!lanes.length) return [];
	const dispatch = lanes.slice(0, 1);
	const crossings = lanes.filter(function ({ from, to }) { return junction(from) && junction(to); });
	const raid = contract.kind === 'raid';
	const count = (raid ? 5 : 2) + Math.floor(random() * 3);
	const preferred = raid ? raidApproaches(terrain.roads, lanes, dispatch, count)
		: random() < .84 ? [dispatch, crossings] : [crossings];
	const radio = raid ? 0 : random() < .25 ? Math.floor(random() * count) : -1;
	const localAttempts = raid ? 88 : 24;
	const pool = [...groups];
	for (let i = 0; i < count; i++) {
		const planned = i === radio ? ['radio', 'nest'] as const : pool.splice(Math.floor(random() * pool.length), 1)[0];
		if (!planned) continue;
		// Widen the Raid search along this road, then try a compact post on
		// one shoulder. Fall back to other roads only after the local survey.
		for (let attempt = 0; attempt < 128; attempt++) {
			const choices = attempt < localAttempts ? preferred[i] ?? lanes : lanes;
			const lane = choices[Math.floor(random() * choices.length)];
			if (!lane) continue;
			const { from, to, length, focus } = lane;
			const dx = (to.x - from.x) / length, dy = (to.y - from.y) / length;
			const compact = raid && attempt >= 48;
			const kinds = compact && i !== radio ? ['nest'] as const : planned;
			const patrol = kinds[0] === 'truck';
			const margin = patrol ? 260 : 90;
			const early = choices === dispatch && !compact;
			const spread = attempt < 24 ? 320 : RAID_SEARCH_RADIUS;
			const low = early ? 820 + margin : Math.max(margin, (focus ?? 0) - spread);
			const high = Math.min(length - margin, early ? 1550 - margin : (focus ?? length) + spread);
			if (low > high) continue;
			const at = low + random() * (high - low);
			const point = function (along: number, side = 0) {
				return { x: from.x + dx * (at + along) - dy * side, y: from.y + dy * (at + along) + dx * side };
			};
			const center = point(0);
			if (posts.some(function (p) { return distance(center, p) < 1100; })) continue;
			const towardObjective = dx * (map.objective.y - from.y) > dy * (map.objective.x - from.x) ? 66 : -66;
			const shoulder = random() < (early ? .85 : .5) ? towardObjective : -towardObjective;
			const facing = Math.atan2(map.drop.y - center.y, map.drop.x - center.x);
			const group = kinds.map(function (kind, index): RoutePostPlacement {
				// Two disjoint runs keep the patrol together through turnarounds.
				if (kind === 'truck') {
					const start = index ? 40 : -260;
					return { kind, ...point(start), patrolEnd: point(start + 220), facing: Math.atan2(dy, dx) };
				}
				// Offset the drums so a rig approaching along the road can shoot
				// past the guard. One blast reaches this shoulder, not both.
				if (kind === 'fuel') return { kind, ...point(-42, shoulder * 1.9), facing };
				if (compact && index === 1) return { kind, ...point(90, shoulder), facing };
				const nearSide = index === 0 || index === 1 && kinds[0] === 'fuel';
				return { kind, ...point(0, nearSide ? shoulder : -shoulder), facing };
			});
			if (!group.every(clear)) continue;
			posts.push(...group);
			break;
		}
	}
	return posts;
};
