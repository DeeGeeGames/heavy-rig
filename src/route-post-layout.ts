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
interface Checkpoint {
	center: Point;
	shoulder: number;
	heading: number;
	approach: number;
	point: (along: number, side?: number) => Point;
}
const RAID_SEARCH_RADIUS = 950;

// Reserve the long roads between Raid sites before distributing extra groups.
// Distances along a road survive the field's rotations and changing bends.
const raidApproaches = function (roads: FieldTerrain['roads'], lanes: readonly Lane[], dispatch: readonly Lane[], count: number, supplyLines = false) {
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
		dispatch, along(north, .54), ...(count === 7 || supplyLines ? [along(detour, .4)] : []),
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

// Expand the existing camps after surveying them. A higher tier never moves
// an earlier lookout or spends a garrison slot on an infantry team.
const reinforceRoads = function (tier: number, checkpoints: readonly Checkpoint[], place: (post: RoutePostPlacement) => boolean) {
	if (tier < 4 || !checkpoints.length) return;
	for (let i = 0; i < tier - 1; i++) {
		const camp = checkpoints[i % checkpoints.length];
		if (!camp) continue;
		const { point, heading, approach, shoulder } = camp;
		// Give the lead truck a short, clear patrol on the approach. Infantry
		// can fill the gap on a shoulder if a bend or a crest blocks the lane.
		if (i % 2 === 0 && approach >= 250 && place({ kind: 'truck', ...point(-250), facing: heading, patrolEnd: point(-68) })) continue;
		for (const offset of [-100, 110, -190, 200]) {
			const side = i % 2 ? shoulder : -shoulder;
			if (place({ kind: 'infantry', ...point(offset, side), facing: heading + Math.PI })) break;
		}
	}
};

const placeScenery = function (camps: readonly Checkpoint[], sites: readonly Point[], place: (post: RoutePostPlacement, yard?: boolean) => boolean) {
	// Keep the haul lane and the 108 m weak-point apron clear. Scenery is
	// expendable and never participates in terrain or cover generation.
	for (const [i, { point, heading, shoulder }] of camps.entries()) {
		for (const [kind, along] of [[i % 2 ? 'parked' : 'tower', 84], [i % 2 ? 'crates' : 'aerial', 158]] as const) {
			for (const side of [shoulder * 2, -shoulder * 2, shoulder * 3]) {
				if (place({ kind, ...point(along, side), facing: heading })) break;
			}
		}
	}
	const kinds = ['cistern', 'parked', 'aerial', 'crates'] as const;
	for (const [i, site] of sites.entries()) {
		for (const kind of [kinds[i], 'crates', 'parked'] as const) {
			if (!kind) continue;
			for (let j = 0; j < 24; j++) {
				const angle = i + j * 2.4;
				const at = { x: site.x + Math.cos(angle) * 198, y: site.y + Math.sin(angle) * 198 };
				if (place({ ...at, kind, facing: angle + Math.PI / 2 }, true)) break;
			}
		}
	}
};

// Survey the finished field so adding an encounter never shifts a road, a
// garrison roll, an objective or the landing sites on a replayed seed.
export const planRoutePosts = function (contract: Contract, map: MissionMap, garrison: readonly Point[]): RoutePostPlacement[] {
	const terrain = map.terrain;
	if (!terrain || contract.fieldLayout !== 'spread-sites' || contract.kind === 'defend' || contract.kind === 'escort'
		|| !contract.supplyLines && selectedVariant(contract) || isAuthoredContract(contract) || isContainment(contract) || isLifeline(contract)) return [];

	const random = randomSource(mixSeed(contract.seed, 0x504f5354));
	const posts: RoutePostPlacement[] = [];
	const camps: Checkpoint[] = [];
	const field = terrain.site ? { obstacles: [...terrain.obstacles, terrain.site] } : terrain;
	const pickups = [map.extraction, ...terrain.elevation?.pickupSites ?? []];
	const clear = function (post: RoutePostPlacement, yard = false) {
		const end = post.patrolEnd ?? post;
		if ([post, end].some(function (p) { return Math.min(p.x, p.y, map.width - p.x, map.height - p.y) < 100; })) return false;
		const gap = function (point: Point) { return roadDistance(point, post, end); };
		if (gap(map.drop) < 800 || !yard && gap(map.objective) < 650 || map.sites.some(function (site) { return gap(site) < (yard ? 185 : 580); })
			|| pickups.some(function (site) { return gap(site) < 430; })
			|| garrison.some(function (unit) { return gap(unit) < (yard ? 90 : 160); })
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
	const segments: Lane[] = terrain.roads.flatMap(function (road) {
		return road.flatMap(function (to, i) {
			const from = road[i - 1];
			const length = from ? distance(from, to) : 0;
			return from ? [{ road, from, to, length }] : [];
		});
	});
	const lanes = segments.filter(function (lane) { return lane.length >= 600; });
	if (!lanes.length) return [];
	const dispatch = lanes.slice(0, 1);
	const crossings = lanes.filter(function ({ from, to }) { return junction(from) && junction(to); });
	const raid = contract.kind === 'raid';
	const count = (raid ? 5 : 2) + Math.floor(random() * 3);
	const preferred = raid ? raidApproaches(terrain.roads, lanes, dispatch, count, contract.supplyLines)
		: random() < .84 ? [dispatch, crossings] : [crossings];
	const radio = raid ? 0 : random() < .25 ? Math.floor(random() * count) : -1;
	const localAttempts = raid ? 88 : 24;
	const pool = [...groups];
	// A station-first run takes the long detour from the drop. When the
	// ordinary survey skips it, give that road one light infantry position.
	const positions = raid ? preferred.length : count;
	for (let i = 0; i < positions; i++) {
		const planned = i >= count ? ['infantry'] as const
			: i === radio ? ['radio', 'nest'] as const : pool.splice(Math.floor(random() * pool.length), 1)[0];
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
			if (!group.every(function (post) { return clear(post); })) continue;
			if (raid) camps.push({ center, shoulder, point, heading: Math.atan2(dy, dx), approach: at });
			posts.push(...group);
			break;
		}
	}
	if (!raid) return posts;
	const place = function (post: RoutePostPlacement, yard = false) {
		if (!clear(post, yard)) return false;
		// All moving additions run parallel to their own checkpoint lane.
		const end = post.patrolEnd ?? post;
		if (posts.some(function (other) {
			const to = other.patrolEnd ?? other;
			return Math.min(roadDistance(post, other, to), roadDistance(end, other, to),
				roadDistance(other, post, end), roadDistance(to, post, end)) < 65;
		})) return false;
		posts.push(post);
		return true;
	};
	camps.sort(function (a, b) { return distance(a.center, map.drop) - distance(b.center, map.drop); });
	reinforceRoads(contract.tier, camps, place);
	placeScenery(camps, map.sites, function (post, yard) {
		if (segments.some(function (lane) { return roadDistance(post, lane.from, lane.to) < 66; })) return false;
		return place(post, yard);
	});
	return posts;
};
