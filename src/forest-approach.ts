import type { TerrainMap } from './biome-layout';
import type { MissionMap } from './campaign-types';
import { RIG_RADIUS } from './combat-spatial';
import { transferAirspaceClear } from './commander-transfer';
import { terrainPathClear, terrainPointClear, type ObstacleField, type TerrainObstacle } from './field-terrain';
import { sceneryFlightBounds } from './scenery-flight';
import type { Point } from './simulation';
import { mixSeed, randomSource } from './universe';

export interface ForestClearing {
	readonly center: Point;
	readonly along: Point;
	readonly across: Point;
	readonly incomingSlope: number;
	readonly outgoingSlope: number;
}

const distance = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
const bearing = function (a: Point, b: Point) { return Math.atan2(b.y - a.y, b.x - a.x); };
const roadLength = function (road: readonly Point[]) {
	return road.reduce(function (length, to, i) { const from = road[i - 1]; return length + (from ? distance(from, to) : 0); }, 0);
};
const clearing = function (center: Point, incoming: number, outgoing: number, flip: number): ForestClearing {
	const turn = Math.atan2(Math.sin(outgoing - incoming), Math.cos(outgoing - incoming));
	const heading = incoming + turn * .625;
	const along = { x: Math.cos(heading), y: Math.sin(heading) };
	const side = Math.abs(turn) < .04 ? flip : turn < 0 ? 1 : -1;
	return { center, along, across: { x: -side * along.y, y: side * along.x },
		incomingSlope: side * Math.tan(incoming - heading), outgoingSlope: side * Math.tan(outgoing - heading) };
};
const alongRoad = function (road: readonly Point[], target: number, flip: number) {
	let remaining = target;
	for (const [i, to] of road.entries()) {
		const from = road[i - 1];
		if (!from) continue;
		const length = distance(from, to);
		if (length < 1) continue;
		if (remaining <= length) {
			const t = remaining / length, heading = bearing(from, to);
			return clearing({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }, heading, heading, flip);
		}
		remaining -= length;
	}
	return undefined;
};

/** Woods follow surveyed roads, including the inbound route added to extended defense fields. */
export const forestClearings = function (map: MissionMap): ForestClearing[] {
	const roads = map.terrain?.roads, approach = roads?.[0], start = approach?.[0], bend = approach?.[1], exit = approach?.[2];
	if (map.biome !== 'forest' || !roads || !approach || !start || !bend) return [];
	const random = randomSource(mixSeed(map.seed, 0x574f4f44));
	const flip = function () { return random() < .5 ? -1 : 1; };
	const length = roadLength(approach);
	const incoming = bearing(start, bend), outgoing = exit ? bearing(bend, exit) : incoming;
	const opening = !map.defenseApproach && exit && distance(start, bend) >= 300 && distance(bend, exit) >= 210
		&& Math.cos(outgoing - incoming) > -.25 ? clearing(bend, incoming, outgoing, flip())
		: alongRoad(approach, Math.min(1100, length * .39), flip());
	if (!opening) return [];
	const result = [opening];
	const limit = map.defenseApproach ? 3 : map.width * map.height > 85_000_000 ? 5 : map.width >= 6000 ? 4 : 2;
	if (map.defenseApproach) {
		const stand = alongRoad(approach, length * .69, flip());
		if (stand && distance(opening.center, stand.center) > 1260) result.push(stand);
	}
	const choices: ForestClearing[] = [];
	for (const road of roads.slice(1)) {
		const span = roadLength(road);
		if (span < 850) continue;
		const stand = alongRoad(road, span * (.39 + random() * .22), flip());
		if (stand && [map.drop, map.extraction, ...map.sites].every(function (p) { return distance(p, stand.center) > 620; })) choices.push(stand);
	}
	// A district map can have several streets at one installation and a long outer haul road.
	// Select the more distant road shoulders first to carry the forest across the whole approach.
	while (result.length < limit) {
		let best: ForestClearing | undefined, farthest = 1260;
		for (const stand of choices) {
			const nearest = Math.min(...result.map(function (other) { return distance(other.center, stand.center); }));
			if (nearest > farthest) { best = stand; farthest = nearest; }
		}
		if (!best) break;
		result.push(best);
	}
	return result;
};

export const forestStation = function (patch: ForestClearing, along: number, across: number): Point {
	return { x: patch.center.x + patch.along.x * along + patch.across.x * across,
		y: patch.center.y + patch.along.y * along + patch.across.y * across };
};

// The logging road runs between a timbered ridge, a lighter cutover and two stands on the near shoulder.
// Width is the old-growth trunk footprint. The established scenery renderer grows the wider crown from it.
const ridge = [
	[-526, -309, 89, 173], [-454, -425, 96, 195], [-385, -330, 78, 162], [-333, -468, 90, 191],
	[-280, -262, 79, 166], [-227, -382, 63, 142], [-148, -303, 72, 161], [-82, -224, 46, 119],
	[-369, -242, 27, 74], [-192, -212, 22, 65], [-32, -280, 21, 63],
	[377, -452, 78, 158], [489, -366, 82, 179], [513, -247, 39, 97],
	[489, 215, 89, 177], [365, 238, 74, 160], [430, 409, 93, 173], [317, 385, 31, 81],
	[-483, 276, 87, 166], [-429, 389, 59, 142], [-376, 274, 28, 77],
] as const;
const cutover = [
	[-9, -179, 45, 16], [69, -314, 62, 21], [215, -339, 45, 14], [290, -209, 54, 18],
	[323, -357, 37, 12], [96, 230, 55, 21], [-157, 342, 31, 11],
] as const;

const overlaps = function (a: ObstacleField['obstacles'][number], b: ObstacleField['obstacles'][number], margin: number) {
	return Math.abs(a.x - b.x) <= (a.width + b.width) / 2 + margin && Math.abs(a.y - b.y) <= (a.depth + b.depth) / 2 + margin;
};
const segmentDistance = function (p: Point, from: Point, to: Point) {
	const x = to.x - from.x, y = to.y - from.y, length = x * x + y * y;
	const t = length ? Math.max(0, Math.min(1, ((p.x - from.x) * x + (p.y - from.y) * y) / length)) : 0;
	return Math.hypot(p.x - from.x - t * x, p.y - from.y - t * y);
};
type FlightLeg = { start: Point; arrival: Point };
interface ForestReservations {
	footings: ObstacleField['obstacles'];
	gunRoutes: readonly { from: Point; to: Point }[];
	flights: readonly FlightLeg[];
	protectCommanderFlight: boolean;
}

export const forestObstacles = function (map: TerrainMap, { footings, gunRoutes, flights, protectCommanderFlight }: ForestReservations): TerrainObstacle[] {
	const added: TerrainObstacle[] = [];
	const random = randomSource(mixSeed(map.seed, 0x47524f56));
	const terrain = map.terrain;
	const fits = function (tree: TerrainObstacle) {
		const canopy = sceneryFlightBounds(tree);
		if (Math.min(tree.x, map.width - tree.x, tree.y, map.height - tree.y) < Math.max(canopy.width, canopy.depth) / 2 + 62
			|| [map.drop, map.extraction].some(function (pad) { return distance(tree, pad) < 695 + canopy.width / 2; })
			|| map.sites.some(function (site) { return distance(tree, site) < 235 + tree.width / 2; })
			|| (terrain.site && overlaps(tree, terrain.site, 110))
			|| footings.some(function (footing) { return overlaps(canopy, footing, 35); })
			|| terrain.obstacles.some(function (body) { return overlaps(tree, body, 62); })
			|| added.some(function (body) { return overlaps(tree, body, 62); })
			|| map.landmarks.some(function (landmark) { return distance(tree, landmark) < landmark.radius + tree.width / 2; })) return false;
		// Sweep a circular formation envelope around the real road. A world-axis-aligned
		// square would remove substantially more of the bank on diagonal roads.
		const squad = 115 + Math.hypot(RIG_RADIUS + tree.width / 2, RIG_RADIUS + tree.depth / 2);
		const field = { obstacles: [tree] };
		return terrain.roads.every(function (road) {
			return road.every(function (to, i) { const from = road[i - 1]; return !from || segmentDistance(tree, from, to) > squad; });
		}) && gunRoutes.every(function ({ from, to }) { return terrainPathClear(field, from, to, RIG_RADIUS); })
			&& (!map.commanderRoute || !protectCommanderFlight || transferAirspaceClear(map.commanderRoute, tree))
			&& flights.every(function (leg) { return terrainPathClear({ obstacles: [canopy] }, leg.start, leg.arrival, 36); });
	};
	for (const [index, patch] of forestClearings(map).entries()) {
		const templates = index === 0 ? [...ridge, ...cutover] : [
			ridge[0], ridge[3], ridge[5], ridge[7], ridge[12], ridge[15], ridge[19], cutover[1], cutover[3], cutover[5],
		];
		const displaced: { along: number; across: number; tree: TerrainObstacle }[] = [];
		for (const [along, across, diameter, height] of templates) {
			const jitter = index === 0 ? 9 : 65, scale = .94 + random() * .12;
			const center = forestStation(patch, along + (random() - .5) * jitter, across + (random() - .5) * jitter);
			const tree: TerrainObstacle = { ...center, kind: 'tree', width: diameter * scale, depth: diameter * scale * .95, height: height * scale };
			if (fits(tree)) added.push(tree);
			else displaced.push({ along, across, tree });
		}
		// A reflected bend, service road or existing stand can occupy the designed shoulder.
		// Keep its mature crowns together by retreating into the same bank, leaving the opening and accepted trunks in place.
		for (const { along, across, tree } of displaced) {
			const slope = along < 0 ? patch.incomingSlope : patch.outgoingSlope;
			const side = across < along * slope ? -1 : 1;
			for (const [shift, back] of [[0, 52], [-48, 86], [56, 108], [0, 166], [-68, 194], [95, 204], [-80, 255]] as const) {
				const candidate = { ...tree, ...forestStation(patch, along + shift, across + side * back) };
				if (fits(candidate)) { added.push(candidate); break; }
			}
		}
	}
	return added;
};

/** Clearance for small passable forest-floor details. Keep the painted carriageway and yards readable. */
export const forestFloorClear = function (map: TerrainMap, point: Point, margin: number) {
	if (Math.min(point.x, map.width - point.x, point.y, map.height - point.y) < 55 + margin
		|| (map.terrain.site && !terrainPointClear({ obstacles: [map.terrain.site] }, point, margin))
		|| !terrainPointClear(map.terrain, point, margin)
		|| [map.drop, map.extraction, ...map.sites].some(function (p) { return distance(p, point) < 150 + margin; })
		|| map.landmarks.some(function (p) { return distance(p, point) < p.radius + margin; })) return false;
	return map.terrain.roads.every(function (road, index) {
		const radius = (index === 0 ? 45 : 34) + margin;
		return road.every(function (to, i) {
			const from = road[i - 1];
			return !from || segmentDistance(point, from, to) > radius;
		});
	});
};
