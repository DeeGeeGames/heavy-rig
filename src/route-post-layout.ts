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
	const lanes = terrain.roads.flatMap(function (road) {
		return road.flatMap(function (to, i) {
			const from = road[i - 1];
			const length = from ? distance(from, to) : 0;
			return from && length >= 600 ? [{ from, to, length }] : [];
		});
	});
	if (!lanes.length) return [];
	const dispatch = lanes.slice(0, 1);
	const crossings = lanes.filter(function ({ from, to }) { return junction(from) && junction(to); });
	const count = 2 + Math.floor(random() * 3);
	const preferred = random() < .84 ? [dispatch, crossings] : [crossings];
	const radio = random() < .25 ? Math.floor(random() * count) : -1;
	const pool = [...groups];
	for (let i = 0; i < count; i++) {
		const kinds = i === radio ? ['radio', 'nest'] as const : pool.splice(Math.floor(random() * pool.length), 1)[0];
		if (!kinds) continue;
		// If a preferred bend is crowded or too steep, relocate the whole group.
		for (let attempt = 0; attempt < 128; attempt++) {
			const choices = attempt < 24 ? preferred[i] ?? lanes : lanes;
			const lane = choices[Math.floor(random() * choices.length)];
			if (!lane) continue;
			const { from, to, length } = lane;
			const dx = (to.x - from.x) / length, dy = (to.y - from.y) / length;
			const patrol = kinds[0] === 'truck';
			const margin = patrol ? 260 : 90;
			const early = choices === dispatch;
			const low = early ? 820 + margin : margin;
			const high = Math.min(length - margin, early ? 1550 - margin : Infinity);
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
