import { createSpatialIndex, type StandaloneSpatialIndex } from 'ecspresso/plugins/spatial/spatial-index';
import type { Point } from './simulation';
import type { SpatialPoint } from './weapon-rig';
import { groundContact, groundHeight, type TerrainElevation } from './terrain-elevation';
import { axisInterval, bounds, contact, inside, navigationShape, nearestBankExit, type GroundFootprint, type NavigationShape } from './terrain-navigation';

export interface ObstacleField {
	readonly obstacles: readonly GroundFootprint[];
}
export interface TerrainObstacle extends GroundFootprint {
	readonly kind: 'fissure' | 'channel' | 'shed' | 'tree' | 'turbine' | 'outcrop' | 'crystal' | 'housing' | 'hangar' | 'tank-bank' | 'wall';
	readonly height: number;
}

export const fieldStructureKinds: ReadonlySet<TerrainObstacle['kind']> = new Set(['shed', 'turbine', 'housing', 'hangar', 'tank-bank', 'wall']);

export interface ObjectiveSite extends GroundFootprint {
	readonly kind: 'city' | 'garrison';
}

export interface MissionCompound {
	readonly name: string;
	readonly siteIndex: number;
	readonly buildings: readonly TerrainObstacle[];
}

export interface FieldTerrain {
	readonly obstacles: readonly TerrainObstacle[];
	/** Cruise-height navigation can reserve a wider crown than the trunk on the ground. */
	readonly flightObstacles?: readonly TerrainObstacle[];
	readonly roads: readonly (readonly Point[])[];
	readonly elevation?: TerrainElevation;
	readonly site?: ObjectiveSite;
	readonly compounds?: readonly MissionCompound[];
}

interface Corner { point: Point; index: number; visibility: Int8Array }
interface Clearance { boxes: NavigationShape[]; points?: Point[]; corners?: Corner[] }
const clearanceCache = new WeakMap<ObstacleField, Map<number, Clearance>>();

const clearanceFor = function (terrain: ObstacleField, radius: number): Clearance {
	let sizes = clearanceCache.get(terrain);
	if (!sizes) { sizes = new Map(); clearanceCache.set(terrain, sizes); }
	let clearance = sizes.get(radius);
	if (!clearance) {
		clearance = { boxes: terrain.obstacles.map(function (obstacle) { return navigationShape(obstacle, radius); }) };
		sizes.set(radius, clearance);
	}
	return clearance;
};
const distance = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
const firstContact = function (from: Point, to: Point, boxes: readonly NavigationShape[]) {
	let first: ReturnType<typeof contact>;
	for (const box of boxes) {
		const hit = contact(from, to, box);
		if (hit && (!first || hit.fraction < first.fraction)) first = hit;
	}
	return first;
};
const clear = function (from: Point, to: Point, boxes: readonly NavigationShape[]) {
	return !boxes.some(function (box) { return contact(from, to, box) !== undefined; });
};
const turnMargin = 24;
// A rig in a recess may see neither end of a winding bank. Its cross-section
// leads straight out to the open side, where the usual corner graph applies.
const bankAccess = function (point: Point, boxes: readonly NavigationShape[]): Point {
	let nearest = point, shortest = Infinity;
	for (const box of boxes) {
		if (!box.banks || point.x < box.left || point.x > box.right || point.y < box.top || point.y > box.bottom) continue;
		const sides = box.banks.profile.horizontal
			? [{ x: point.x, y: box.top - turnMargin }, { x: point.x, y: box.bottom + turnMargin }]
			: [{ x: box.left - turnMargin, y: point.y }, { x: box.right + turnMargin, y: point.y }];
		for (const side of sides) {
			const length = distance(point, side);
			if (length < shortest && clear(point, side, boxes)) { nearest = side; shortest = length; }
		}
	}
	return nearest;
};
// Placement checks arbitrary clearances once. Only moving bodies need the
// persistent per-radius navigation cache used by sweeps and waypoints.
export const terrainPointClear = function (terrain: ObstacleField, point: Point, radius: number): boolean {
	return terrain.obstacles.every(function (obstacle) { return !inside(point, navigationShape(obstacle, radius)); });
};
export const terrainPathClear = function (terrain: ObstacleField, from: Point, to: Point, radius: number): boolean {
	const { boxes } = clearanceFor(terrain, radius);
	return clear(from, to, boxes);
};
const nearestFree = function (point: Point, boxes: readonly NavigationShape[]): Point {
	const containing = boxes.find(function (box) { return inside(point, box); });
	if (!containing) return point;
	if (containing.banks || boxes.some(function (box) { return box.banks && inside(point, box); })) return nearestBankExit(point, boxes);
	// A formation slot or firing position can fall inside a building. Pick an
	// exterior face, including clearance, without sending the unit through it.
	const exits = [
		{ x: containing.left - 1, y: point.y }, { x: containing.right + 1, y: point.y },
		{ x: point.x, y: containing.top - 1 }, { x: point.x, y: containing.bottom + 1 },
	];
	return exits.filter(function (at) { return !boxes.some(function (box) { return inside(at, box); }); })
		.sort(function (a, b) { return distance(a, point) - distance(b, point); })[0] ?? point;
};

export const moveOnTerrain = function (terrain: ObstacleField, from: Point, to: Point, radius: number): Point {
	const { boxes } = clearanceFor(terrain, radius);
	const origin = nearestFree(from, boxes);
	let at = origin; let destination = origin === from ? to : { x: origin.x + (to.x - from.x), y: origin.y + (to.y - from.y) };
	// On the first impact discard the blocked velocity component; a second
	// sweep stops the remaining slide at an adjoining wall.
	for (let sweep = 0; sweep < 2; sweep++) {
		const hit = firstContact(at, destination, boxes);
		if (!hit) return destination;
		const dx = destination.x - at.x; const dy = destination.y - at.y;
		const f = Math.max(0, hit.fraction - .001 / Math.max(1, Math.hypot(dx, dy)));
		at = { x: at.x + dx * f, y: at.y + dy * f };
		if (hit.ny === 0) destination = { x: at.x, y: destination.y };
		else if (hit.nx === 0) destination = { x: destination.x, y: at.y };
		else {
			const inward = Math.min(0, ((destination.x - at.x) * hit.nx + (destination.y - at.y) * hit.ny) / (hit.nx * hit.nx + hit.ny * hit.ny));
			destination = { x: destination.x - inward * hit.nx, y: destination.y - inward * hit.ny };
		}
	}
	return at;
};

const freeCorners = function (boxes: readonly NavigationShape[]) {
	// Extra stand-off gives a turning rig room to round a corner before steering
	// to its next waypoint. Geometry is static throughout a sortie.
	return boxes.flatMap(function (box) {
		return [box.left - turnMargin, box.right + turnMargin].flatMap(function (x) {
			return [box.top - turnMargin, box.bottom + turnMargin].map(function (y) { return { x, y }; });
		});
	}).filter(function (point) { return !boxes.some(function (box) { return inside(point, box); }); });
};

const visibleBetweenCorners = function (a: Corner, b: Corner, boxes: readonly NavigationShape[]) {
	const known = a.visibility[b.index];
	if (known) return known > 0;
	const visible = clear(a.point, b.point, boxes);
	a.visibility[b.index] = b.visibility[a.index] = visible ? 1 : -1;
	return visible;
};
// Posting a guard only needs connectivity. Search the same visible corners
// as the steering graph, stopping as soon as a route reaches the objective.
export const hasTerrainRoute = function (terrain: ObstacleField, from: Point, to: Point, radius: number): boolean {
	const clearance = clearanceFor(terrain, radius), boxes = clearance.boxes;
	const target = nearestFree(to, boxes);
	if (clear(from, target, boxes)) return true;
	const start = bankAccess(from, boxes), goal = bankAccess(target, boxes);
	const seesGoal = function (p: Point) { return clear(p, target, boxes) || goal !== target && clear(p, goal, boxes); };
	if (start !== from && seesGoal(start) || goal !== target && clear(from, goal, boxes)) return true;
	const points = clearance.points ??= freeCorners(boxes);
	const visited = new Set<Point>();
	const frontier = start === from ? [from] : [from, start];
	for (const at of frontier) {
		for (const point of points) {
			if (visited.has(point) || !clear(at, point, boxes)) continue;
			if (seesGoal(point)) return true;
			visited.add(point);
			frontier.push(point);
		}
	}
	return false;
};
const cornerWaypoint = function (clearance: Clearance, from: Point, goal: Point): Point | undefined {
	const { boxes } = clearance;
	const points = clearance.points ??= freeCorners(boxes);
	const corners = clearance.corners ??= points.map(function (point, index) {
		return { point, index, visibility: new Int8Array(points.length) };
	});
	// Search backwards from the goal. Straight-line distance to the moving rig
	// is an admissible A* heuristic. Only tested, static corner-to-corner sight
	// lines are shared between queries, so new destinations need no invalidation.
	const search = corners.map(function (corner) {
		const firstLeg = distance(from, corner.point);
		const remaining = clear(corner.point, goal, boxes) ? distance(corner.point, goal) : Infinity;
		return { corner, firstLeg, remaining, estimate: firstLeg + remaining, settled: false };
	});
	let best: Corner | undefined, bestTotal = Infinity, bestFirstLeg = 0;
	for (;;) {
		let next: (typeof search)[number] | undefined;
		for (const entry of search) {
			if (!entry.settled && entry.estimate < (next?.estimate ?? Infinity)) next = entry;
		}
		if (!next || next.estimate > bestTotal + .01) break;
		next.settled = true;
		if (clear(from, next.corner.point, boxes)) {
			// Prefer the farther visible waypoint on an equally short path so a
			// rig standing on a corner can continue around the obstacle.
			if (next.estimate < bestTotal - .01 || Math.abs(next.estimate - bestTotal) <= .01 && next.firstLeg > bestFirstLeg) {
				best = next.corner; bestTotal = next.estimate; bestFirstLeg = next.firstLeg;
			}
			continue;
		}
		for (const entry of search) {
			if (entry.settled) continue;
			const remaining = next.remaining + distance(next.corner.point, entry.corner.point);
			if (remaining >= entry.remaining || remaining + entry.firstLeg > bestTotal + .01) continue;
			if (!visibleBetweenCorners(next.corner, entry.corner, boxes)) continue;
			entry.remaining = remaining; entry.estimate = remaining + entry.firstLeg;
		}
	}
	return best?.point;
};
export const terrainWaypoint = function (terrain: ObstacleField, from: Point, to: Point, radius: number): Point {
	const clearance = clearanceFor(terrain, radius), boxes = clearance.boxes;
	const target = nearestFree(to, boxes);
	if (clear(from, target, boxes)) return target;
	if (boxes.some(function (box) { return box.banks && inside(from, box); })) return nearestBankExit(from, boxes);
	const direct = cornerWaypoint(clearance, from, target);
	if (direct) return direct;
	const goal = bankAccess(target, boxes);
	if (goal !== target) {
		if (clear(from, goal, boxes)) return goal;
		const approach = cornerWaypoint(clearance, from, goal);
		if (approach) return approach;
	}
	return bankAccess(from, boxes);
};

// Cover footprints are static for a sortie. The index returns overlapping
// footprints in map order, including shots grazing the edge of a building.
const coverCache = new WeakMap<readonly TerrainObstacle[], { index: StandaloneSpatialIndex<number>; candidates: number[] }>();
const shotCandidates = function (obstacles: readonly TerrainObstacle[], from: Point, to: Point) {
	let cover = coverCache.get(obstacles);
	if (!cover) {
		const index = createSpatialIndex<number>(1024);
		index.rebuild(obstacles.map(function (obstacle, id) {
			return { id, x: obstacle.x, y: obstacle.y, halfWidth: obstacle.width / 2, halfHeight: obstacle.depth / 2 };
		}));
		cover = { index, candidates: [] };
		coverCache.set(obstacles, cover);
	}
	cover.index.queryRectInto(Math.min(from.x, to.x), Math.min(from.y, to.y), Math.max(from.x, to.x), Math.max(from.y, to.y), cover.candidates);
	return cover.candidates;
};
export const terrainShotContact = function (terrain: FieldTerrain, from: SpatialPoint, to: SpatialPoint) {
	let first: { fraction: number; obstacle: TerrainObstacle; normal: SpatialPoint } | undefined;
	for (const id of shotCandidates(terrain.obstacles, from, to)) {
		const obstacle = terrain.obstacles[id];
		if (!obstacle || obstacle.kind === 'fissure' || obstacle.kind === 'channel') continue;
		const box = bounds(obstacle, 0);
		const x = axisInterval(from.x, to.x - from.x, box.left, box.right);
		const y = axisInterval(from.y, to.y - from.y, box.top, box.bottom);
		if (!x || !y || Math.max(0, x[0], y[0]) > Math.min(1, x[1], y[1])) continue;
		const base = groundHeight(terrain, obstacle);
		const z = axisInterval(from.elevation, to.elevation - from.elevation, base, base + obstacle.height);
		if (!z) continue;
		const entry = Math.max(0, x[0], y[0], z[0]);
		if (entry > Math.min(1, x[1], y[1], z[1]) || first && entry >= first.fraction) continue;
		const normal = { x: 0, y: 0, elevation: 0 };
		const leading = Math.max(x[0], y[0], z[0]);
		if (leading === x[0]) normal.x = Math.sign(from.x - to.x);
		else if (leading === y[0]) normal.y = Math.sign(from.y - to.y);
		else normal.elevation = Math.sign(from.elevation - to.elevation);
		first = { fraction: entry, obstacle, normal };
	}
	return first;
};
export const terrainShotFraction = function (terrain: FieldTerrain, from: SpatialPoint, to: SpatialPoint): number | undefined {
	const ground = groundContact(terrain, from, to)?.fraction;
	const cover = terrainShotContact(terrain, from, to)?.fraction;
	return ground === undefined ? cover : cover === undefined ? ground : Math.min(ground, cover);
};
