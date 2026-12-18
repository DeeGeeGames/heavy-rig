import { CylinderGeometry, Group, Vector3, type MeshStandardMaterial } from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { DROPSHIP_DECK, podBerthZ } from './launch-berths';
import { createLiftExhaust, type LiftPort } from './lander-engines';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';

type Corner = readonly [x: number, z: number];
type Ring = readonly [y: number, scale: number];
const sides = [-1, 1] as const;
const hatchZ = DROPSHIP_DECK.hinge - podBerthZ;
// Seven ceramic facets and one full-height opening for the walking rig.
const perimeter: readonly Corner[] = [
	[94, hatchZ], [124, 53], [124, -42], [70, -106],
	[-70, -106], [-124, -42], [-124, 53], [-94, hatchZ],
];

export const createDropPod = function () {
	const parts = createShipParts('#eedfc4', '#eb6725');
	const { box, beam, cylinder, steel, accent, dark, trim, recess, piston, glass } = parts;
	trim.color.set('#798890');
	const root = new Group(); root.name = 'company-pod-vehicle';
	const capsule = parts.group(root, 'capsule'); capsule.position.z = podBerthZ;
	const { height, hinge, toe } = DROPSHIP_DECK;
	const plate = function (name: string, material: MeshStandardMaterial, corners: readonly Corner[], rings: readonly Ring[]) {
		const vertices = rings.flatMap(function ([y, scale]) {
			return corners.map(function ([x, z]) { return new Vector3(x * scale, y, z * scale); });
		});
		parts.mesh(capsule, name, parts.own(new ConvexGeometry(vertices)), material);
	};
	plate('heat-shield', dark, perimeter, [[5, .76], [16, 1], [24, 1.04]]);
	plate('deck', trim, perimeter, [[24, 1.04], [height, 1]]);
	plate('deck-inset', dark, perimeter, [[height, .94], [height + .5, .94]]);
	for (const [i, a] of perimeter.entries()) {
		const b = perimeter[i + 1];
		if (!b) break;
		const wall: readonly Corner[] = [a, b, [b[0] * .94, b[1] * .94], [a[0] * .94, a[1] * .94]];
		plate('thermal-tile', dark, wall, [[height, 1.04], [51, 1.057], [65, 1.04]]);
		plate('seam', recess, wall, [[65, 1.035], [70, 1.035]]);
		plate('ceramic-petal', steel, wall, [[70, 1.04], [95, 1.04], [212, .82]]);
		beam(capsule, 'panel-edge', trim, [a[0] * 1.04, 95, a[1] * 1.04], [a[0] * .82, 212, a[1] * .82], 2, 2);
	}
	plate('pressure-ring', dark, perimeter, [[212, .82], [218, .82]]);
	plate('recovery-band', accent, perimeter, [[218, .84], [240, .68]]);
	plate('crown', steel, perimeter, [[240, .68], [252, .53]]);
	// Reusable docking socket with a dark well and eight capture dogs.
	cylinder(capsule, 'collar', 48, 9, dark, 0, 255, 0);
	cylinder(capsule, 'lip', 38, 5, piston, 0, 260, 0);
	cylinder(capsule, 'socket', 32, 3, recess, 0, 262, 0);
	for (let i = 0; i < 8; i++) {
		const angle = Math.PI * i / 4;
		box(capsule, 'capture-dog', steel, 42 * Math.sin(angle), 260, 42 * Math.cos(angle), 8, 5, 6).rotation.y = angle;
	}
	const guidance = parts.group(capsule, 'guidance-head');
	guidance.position.set(0, 182, -94); guidance.rotation.x = .2;
	parts.hull(guidance, 'visor', dark, 'x', 0, [[-54, 0, 7, 5], [-45, 0, 12, 6], [45, 0, 12, 6], [54, 0, 7, 5]]);
	box(guidance, 'optical-recess', recess, 0, 0, -6, 82, 16, 2);
	box(guidance, 'guidance-lens', glass, 0, 0, -7, 62, 6, 2);
	box(capsule, 'service-hatch', dark, 0, 101, -108, 77, 39, 6).rotation.x = .14;
	for (const y of [91, 100, 109]) box(capsule, 'louver', trim, 0, y, -111 + (y - 100) * .14, 58, 4, 3);
	box(capsule, 'berth-light', glass, 0, 194, -82, 52, 4, 3);

	const ports: LiftPort[] = [];
	const cowl = parts.own(new CylinderGeometry(16, 25, 54, 8));
	const bell = parts.own(new CylinderGeometry(14, 19, 17, 8));
	for (const side of sides) {
		beam(capsule, 'hatch-jamb', dark, [side * 94, height, hatchZ], [side * 80, 213, hatchZ - 18], 8, 13);
		box(capsule, 'sill-light', glass, side * 89, 60, hatchZ + 1, 3, 23, 3);
		box(capsule, 'berth-rail', piston, side * 48, height + .5, 0, 6, .6, 145);
		for (const z of [-65, 65]) {
			const x = side * 130;
			ports.push([x, z]);
			beam(capsule, 'pack-mount', trim, [side * 96, 133, z], [x, 95, z], 32, 32);
			parts.mesh(capsule, 'retro-cowl', cowl, steel, x, 104, z);
			cylinder(capsule, 'igniter-cap', 14, 10, dark, x, 135, z);
			cylinder(capsule, 'retro-collar', 25, 15, accent, x, 71, z);
			cylinder(capsule, 'insulator', 21, 6, recess, x, 61, z);
			parts.mesh(capsule, 'retro-bell', bell, dark, x, 50, z);
			cylinder(capsule, 'retro-throat', 14, 3, recess, x, 41, z);
			const legZ = Math.sign(z) * 91;
			beam(capsule, 'shock', piston, [side * 81, 50, legZ * .9], [side * 103, 7, legZ], 12, 12);
			beam(capsule, 'knee', dark, [side * 69, 25, legZ], [side * 103, 7, legZ], 11, 9);
			box(capsule, 'landing-shoe', dark, side * 102, 4, legZ, 44, 8, 28);
			box(capsule, 'toe-cap', steel, side * 113, 9, legZ, 19, 5, 26);
		}
	}

	const ramp = parts.group(root, 'aft-ramp'); ramp.position.set(0, height, hinge);
	const run = toe - hinge, fall = height - 1, length = Math.hypot(run, fall);
	const down = Math.atan2(fall, run);
	parts.hull(ramp, 'hatch-liner', dark, 'z', 0, [[0, -2, 2, 92], [length - 12, -2.6, 2.6, 84], [length, -.75, .75, 81]]);
	parts.hull(ramp, 'ceramic-door', steel, 'z', 0, [[31, -5, 2, 91], [length - 15, -5, 2, 81], [length - 3, -4, 2, 76]]);
	parts.hull(ramp, 'inset-panel', trim, 'z', 0, [[45, -7, 1, 61], [126, -7, 1, 47]]);
	parts.hull(ramp, 'panel-lid', steel, 'z', 0, [[48, -8, 1, 57], [123, -8, 1, 44]]);
	for (const side of sides) {
		box(ramp, 'threshold-stripe', accent, side * 77, .5, length / 2, 4, 1, length - 9);
		for (const z of [58, 113]) box(ramp, 'hatch-lock', dark, side * (69 - z * .16), -8, z, 7, 3, 13);
	}
	for (const z of [18, 43, 68, 93, 118]) box(ramp, 'non-slip-tread', piston, 0, .7, z, 140, 1.4, 3);
	const brow = parts.group(root, 'upper-hatch'); brow.position.set(0, 212, hinge - 16);
	parts.hull(brow, 'upper-hatch-plate', steel, 'x', 0, [[-82, -17, 16, 9], [-72, -17, 18, 11], [72, -17, 18, 11], [82, -17, 16, 9]]);
	box(brow, 'hatch-lamp', glass, 0, -12, 11, 52, 5, 2);
	parts.batch(root, 'pod', capsule);
	const jets = createLiftExhaust(capsule, ports, 40, 14);
	const setRamp = function (open: number) {
		const travel = Math.max(0, Math.min(1, open));
		// Close against the tapered jambs. The brow folds above walking height.
		const closed = -Math.PI / 2 - .084;
		ramp.rotation.x = closed + travel * (down - closed);
		brow.rotation.x = -Math.PI / 2 * travel;
	};
	setRamp(0);
	finishMiniature(root, 'structure');
	return { root, setRamp, setThrust: jets.setThrust, dispose: function () { root.clear(); jets.dispose(); parts.dispose(); } };
};
