import { Group, type MeshStandardMaterial } from 'three';
import { barrierPoint, horizontalBarrier, interpolateSection, type BarrierSection } from './barrier-shape';
import type { MissionMap } from './campaign-types';
import type { FieldTerrain, TerrainObstacle } from './field-terrain';
import { createShipParts } from './launch-ship-parts';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';

type Axis = 'x' | 'y';
interface CraneSite extends Point { yaw: number; deck: number; foundationDepth: number }

const span = function (cut: TerrainObstacle, axis: Axis) { return axis === 'x' ? cut.width : cut.depth; };
const low = function (cut: TerrainObstacle, axis: Axis) { return cut[axis] - span(cut, axis) / 2; };
const high = function (cut: TerrainObstacle, axis: Axis) { return cut[axis] + span(cut, axis) / 2; };

// Swing down the length of an irregular cut. Both the 74 × 58 m plinth
// and the full 177 m boom must fit between the banks along their reach.
const surveyedSite = function (terrain: FieldTerrain, cut: TerrainObstacle, rows: readonly BarrierSection[], side: number, travel: number): CraneSite | undefined {
	const horizontal = horizontalBarrier(cut), length = horizontal ? cut.width : cut.depth;
	const bankRange = function (a: number, b: number, clearance: number) {
		const from = Math.min(a, b), to = Math.max(a, b);
		const first = interpolateSection(rows, from), last = interpolateSection(rows, to);
		let low = Math.max(first.low, last.low), high = Math.min(first.high, last.high);
		for (const row of rows) if (row.along > from && row.along < to) {
			low = Math.max(low, row.low); high = Math.min(high, row.high);
		}
		return { low: low + clearance, high: high - clearance };
	};
	for (let inset = 50; inset + 180 < length; inset += 18) {
		const along = side * (inset - length / 2);
		const base = bankRange(along - side * 46, along + side * 42, 30);
		const arm = bankRange(along, along + side * 180, 17);
		const lo = Math.max(base.low, arm.low), hi = Math.min(base.high, arm.high);
		if (lo > hi) continue;
		const at = barrierPoint(cut, along, travel > 0 ? hi : lo), bank = interpolateSection(rows, along);
		const rim = barrierPoint(cut, along, travel > 0 ? bank.high : bank.low);
		const yaw = horizontal ? (side > 0 ? 0 : Math.PI) : -side * Math.PI / 2;
		return { ...at, yaw, deck: groundHeight(terrain, rim), foundationDepth: Math.min(96, (horizontal ? cut.depth : cut.width) * .56) };
	}
	return undefined;
};

const craneSite = function (map: MissionMap): CraneSite | undefined {
	const terrain = map.terrain, haul = terrain?.roads[0];
	if (map.biome !== 'volcanic' || !terrain || !haul) return;
	const cuts = terrain.obstacles.filter(function (obstacle) { return obstacle.kind === 'fissure'; });
	const first = cuts[0];
	if (!first) return;
	const across = horizontalBarrier(first) ? 'y' : 'x', along = across === 'x' ? 'y' : 'x';
	const point = function (u: number, v: number): Point { return across === 'x' ? { x: u, y: v } : { x: v, y: u }; };
	cuts.sort(function (a, b) { return a[along] - b[along]; });
	for (const [i, after] of cuts.entries()) {
		const before = cuts[i - 1];
		if (!before) continue;
		const fromBank = Math.max(low(before, across), low(after, across));
		const toBank = Math.min(high(before, across), high(after, across));
		if (toBank <= fromBank) continue;
		const seam = (fromBank + toBank) / 2;
		const gapStart = high(before, along), gapEnd = low(after, along);
		for (const [j, to] of haul.entries()) {
			const from = haul[j - 1];
			if (!from || to[across] === from[across]) continue;
			const fraction = (seam - from[across]) / (to[across] - from[across]);
			if (fraction < 0 || fraction > 1) continue;
			const intersection = from[along] + fraction * (to[along] - from[along]);
			if (intersection - 56 < gapStart || intersection + 56 > gapEnd) continue;
			const travel = Math.sign(to[across] - from[across]);
			// A road can turn back or terminate in the mouth of a gap. Both banks
			// must be reached by this haul route in its direction of travel.
			const entry = travel > 0 ? fromBank : toBank, exit = travel > 0 ? toBank : fromBank;
			if (!haul.slice(0, j).some(function (p) { return (entry - p[across]) * travel >= 0; })
				|| !haul.slice(j).some(function (p) { return (p[across] - exit) * travel >= 0; })) continue;

			const preferredSide = across === 'x' ? travel : -travel;
			for (const side of [preferredSide, -preferredSide]) {
				const cut = side < 0 ? before : after;
				const breadth = span(cut, across), length = span(cut, along);
				const rows = cut.sections;
				if (rows?.some(function (row) { return row.low !== -breadth / 2 || row.high !== breadth / 2; })) {
					const site = surveyedSite(terrain, cut, rows, side, travel);
					if (site) return site;
					continue;
				}
				// Keep both the plinth and the hanging hook inside the existing
				// impassable cut. On a narrow cut the boom swings along the chasm.
				const inset = 50, hookReach = 177, tipClearance = 15;
				if (breadth < inset * 2) continue;
				const reachAcross = Math.min(Math.cos(.32), (breadth - inset - tipClearance) / hookReach);
				const reachAlong = Math.sqrt(1 - reachAcross ** 2);
				if (length < inset + reachAlong * hookReach + tipClearance) continue;
				const bank = cut[across] + travel * breadth / 2, end = side < 0 ? gapStart : gapEnd;
				const u = bank - travel * inset, v = end + side * inset;
				const at = point(u, v), direction = point(-travel * reachAcross, side * reachAlong);
				const deck = Math.max(groundHeight(terrain, point(bank, v)), groundHeight(terrain, point(u, end)));
				return { ...at, yaw: Math.atan2(-direction.y, direction.x), deck, foundationDepth: Math.min(96, breadth * .56) };
			}
		}
	}
	return undefined;
};

export const createOreCrane = function (map: MissionMap) {
	const site = craneSite(map);
	if (!site) return;
	const root = new Group(); root.name = 'ore-crane';
	root.position.set(site.x, site.deck, site.y); root.rotation.y = site.yaw;

	const parts = createShipParts('#4f5c60', '#e5a247');
	const { steel, accent, trim, piston: concrete, glass, dark } = parts;
	trim.color.setHex(0xffc265); concrete.color.setHex(0x9d9e90);
	glass.color.setHex(0x83a6aa); glass.emissive.copy(glass.color); glass.emissiveIntensity = .52;
	parts.solid.roughness = .90; parts.solid.metalness = 0;
	type XYZ = readonly [x: number, y: number, z: number];
	const block = function (name: string, finish: MeshStandardMaterial, x: number, y: number, z: number, width: number, height: number, depth: number) {
		parts.box(root, name, finish, x, y, z, width, height, depth);
	};
	const beam = function (name: string, finish: MeshStandardMaterial, a: XYZ, b: XYZ, width: number) {
		parts.beam(root, name, finish, a, b, width, width);
	};
	block('loading-platform', concrete, 0, 3.5, 0, 74, 7, 58);
	for (const x of [-1, 1]) for (const z of [-1, 1]) {
		const footX = x * 28, footZ = z * 19;
		const foot = { x: site.x + Math.cos(site.yaw) * footX + Math.sin(site.yaw) * footZ,
			y: site.y - Math.sin(site.yaw) * footX + Math.cos(site.yaw) * footZ };
		// Older maps draw their canyon floor procedurally without an elevation grid.
		const depth = map.terrain?.elevation ? Math.max(2, site.deck - groundHeight(map.terrain, foot) + 10) : site.foundationDepth + 6;
		block('footing-pile', concrete, footX, -depth / 2, footZ, 11, depth, 11);
		block('base-shoe', steel, footX, 9, footZ, 13, 8, 14);
		beam('tower-leg', accent, [footX, 10, footZ], [x * 13, 65, z * 11], 8);
	}
	for (const z of [-1, 1]) {
		beam('tower-brace', steel, [-26, 17, z * 18], [14, 60, z * 11], 4.6);
		beam('tower-brace', steel, [26, 17, z * 18], [-14, 60, z * 11], 4.6);
	}
	block('slewing-deck', steel, 0, 66, 0, 45, 9, 36);
	parts.cylinder(root, 'slewing-ring', 18, 9, trim, 0, 75, 0);
	block('machine-platform', accent, -8, 84, 0, 68, 11, 39);
	block('counterweight', steel, -28, 97, 0, 28, 17, 35);
	block('counterweight-cap', concrete, -28, 107, 0, 33, 5, 37);
	block('operator-cab', trim, 8, 101, 16, 23, 28, 20);
	block('cab-windshield', glass, 9, 105, 22, 22, 13, 10);
	block('cab-window', dark, 21, 105, 16, 2.5, 13, 15);
	block('cab-roof', steel, 8, 116, 16, 28, 4, 24);

	// Two tapering trusses carry the hoist. Leave their triangular openings
	// clear so the arm keeps its distinctive profile over the dark fissure.
	const chord = function (t: number, top: boolean, z: number): XYZ {
		return [169 * t, 95 + 86 * t + (top ? 20 * (1 - .63 * t) : 0), z];
	};
	for (const flank of [-1, 1]) {
		const z = -4 + flank * 8;
		beam('boom-lower-chord', accent, chord(0, false, z), chord(1, false, z), 4.8);
		beam('boom-upper-chord', trim, chord(0, true, z), chord(1, true, z), 5);
		for (let bay = 0; bay < 6; bay++) {
			beam('boom-web', accent, chord(bay / 6, bay % 2 === 0, z), chord((bay + 1) / 6, bay % 2 !== 0, z), 3.8);
		}
		beam('gantry', steel, [-32, 100, flank * 12], [-24, 153, flank * 5], 4.5);
		beam('boom-pendant', steel, [-24, 153, flank * 5], [99, 159, z], 2.7);
		const cableZ = -4 + flank * 3.5;
		beam('hoist-wire', steel, [169, 177, cableZ], [169, 84, cableZ], 2.2);
	}
	beam('backstay', trim, [-43, 104, -4], [-24, 153, -4], 4);
	block('boom-head', steel, 169, 185, -4, 13, 11, 22);
	block('hook-block', trim, 169, 83, -4, 12, 12, 12);
	beam('hook', steel, [169, 80, -4], [169, 70, -4], 3.2);
	beam('hook', steel, [169, 70, -4], [174, 68, -4], 3.6);
	beam('hook', steel, [174, 68, -4], [177, 73, -4], 3.4);

	parts.batch(root);
	return { root, dispose: function () { root.removeFromParent(); parts.dispose(); } };
};
