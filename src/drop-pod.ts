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
const inset = function (p: Corner, q: Corner): Corner { return [p[0] * .97 + q[0] * .03, p[1] * .97 + q[1] * .03]; };
// Seven ceramic facets and one full-height opening for the walking rig.
const perimeter: readonly Corner[] = [
	[94, hatchZ], [124, 53], [124, -42], [70, -106],
	[-70, -106], [-124, -42], [-124, 53], [-94, hatchZ],
];

export const createDropPod = function () {
	const parts = createShipParts('#eedfc4', '#eb6725');
	const { box, beam, hull, cylinder, steel, accent, dark, trim, recess, piston, glass } = parts;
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
	cylinder(capsule, 'heat-plug', 72, 5, trim, 0, 4, 0);
	cylinder(capsule, 'heat-plug-liner', 58, 2, recess, 0, 2, 0);
	cylinder(capsule, 'ablator', 52, 1, dark, 0, 1, 0);
	plate('deck', trim, perimeter, [[24, 1.04], [height, 1]]);
	plate('deck-inset', dark, perimeter, [[height, .94], [height + .5, .94]]);
	for (const [i, a] of perimeter.entries()) {
		const b = perimeter[i + 1];
		if (!b) break;
		const wall: readonly Corner[] = [a, b, [b[0] * .94, b[1] * .94], [a[0] * .94, a[1] * .94]];
		plate('thermal-tile', dark, wall, [[height, 1.04], [51, 1.057], [65, 1.04]]);
		plate('seam', recess, wall, [[65, 1.035], [70, 1.035]]);
		// Stagger the ceramic shells over a continuous pressure seal. Leave a
		// seam along each rib, including on the sloping shoulders of the pod.
		plate('liner', recess, wall, [[70, 1.02], [95, 1.02], [212, .81]]);
		const left = inset(a, b), right = inset(b, a);
		const face: readonly Corner[] = [left, right, [right[0] * .96, right[1] * .96], [left[0] * .96, left[1] * .96]];
		plate('ceramic-skirt', trim, face, [[70, 1.04], [95, 1.04], [123, .984]]);
		plate('ceramic-petal', steel, face, [[126, .99], [200, .856], [212, .82]]);
	}
	plate('pressure-ring', dark, perimeter, [[212, .82], [218, .82]]);
	plate('recovery-band', accent, perimeter, [[218, .84], [240, .68]]);
	plate('crown', steel, perimeter, [[240, .68], [252, .53]]);
	for (const side of sides) {
		// Armored couplings carry the lifting load from the socket to the
		// engine frames, with the tension links exposed between castings.
		const x = side * 119;
		hull(capsule, 'coupling-guard', dark, 'z', x, [[-33, 128, 32, 8], [-23, 133, 53, 12], [23, 133, 53, 12], [33, 128, 32, 8]]);
		beam(capsule, 'shoulder', trim, [side * 119, 151, 0], [side * 100, 220, 0], 22, 43);
		beam(capsule, 'shoulder-mark', accent, [side * 126, 183, 0], [side * 119, 205, 0], 4, 14);
		cylinder(capsule, 'trunnion', 24, 18, recess, side * 132, 131, 0, 'x');
		cylinder(capsule, 'trunnion-cover', 18, 7, steel, side * 142, 131, 0, 'x');
		cylinder(capsule, 'trunnion-pin', 9, 4, dark, side * 146, 131, 0, 'x');
		for (const sign of sides) {
			beam(capsule, 'engine-link', dark, [side * 102, 190, sign * 37], [side * 128, 128, sign * 65], 14, 17);
			beam(capsule, 'engine-strut', piston, [side * 110, 177, sign * 44], [side * 133, 130, sign * 66], 7, 9);
			beam(capsule, 'guard', steel, [side * 122, 78, sign * 44], [side * 136, 105, sign * 10], 11, 13);
		}
		hull(capsule, 'forehead', steel, 'z', side * 29, [[-84, 236, 6, 13], [-62, 248, 6, 17], [-32, 247, 6, 19]]);
	}
	// Reusable docking socket with a dark well and eight capture dogs.
	cylinder(capsule, 'collar', 48, 9, dark, 0, 255, 0);
	cylinder(capsule, 'lip', 38, 5, piston, 0, 260, 0);
	cylinder(capsule, 'socket', 32, 2, recess, 0, 262, 0);
	cylinder(capsule, 'docking-pin', 13, 2, trim, 0, 262.5, 0);
	for (const side of sides) box(capsule, 'dog-mark', accent, side * 21, 263, 0, 6, 1, 12);
	for (let i = 0; i < 8; i++) {
		const angle = Math.PI * i / 4;
		box(capsule, 'capture-dog', steel, 42 * Math.sin(angle), 260, 42 * Math.cos(angle), 8, 5, 6).rotation.y = angle;
	}
	const guidance = parts.group(capsule, 'guidance-head');
	guidance.position.set(0, 182, -94); guidance.rotation.x = .2;
	hull(guidance, 'optical-shroud', trim, 'x', 0, [[-61, 0, 10, 5], [-48, 0, 23, 10], [48, 0, 23, 10], [61, 0, 10, 5]]);
	hull(guidance, 'visor', dark, 'x', -9, [[-54, 0, 8, 5], [-45, 0, 16, 6], [45, 0, 16, 6], [54, 0, 8, 5]]);
	box(guidance, 'optical-recess', recess, 0, 0, -15, 83, 22, 2);
	box(guidance, 'guidance-lens', glass, -10, 0, -16, 49, 10, 2);
	box(guidance, 'radar-return', glass, 26, 0, -16, 13, 10, 2);
	hull(capsule, 'vent-sill', steel, 'x', -104, [[-58, 103, 11, 4], [-44, 104, 26, 7], [44, 104, 26, 7], [58, 103, 11, 4]]);
	box(capsule, 'service-hatch', dark, 0, 105, -110, 77, 39, 3);
	for (const y of [96, 105, 114]) box(capsule, 'louver', trim, 0, y, -112, 58, 4, 3);
	for (const side of sides) {
		beam(capsule, 'panel-mark', accent, [side * 9 - 12, 130, -104], [side * 9 + 2, 151, -100], 9, 3);
		hull(capsule, 'chin-lug', trim, 'z', side * 46, [[-112, 50, 13, 16], [-104, 46, 24, 21]]);
		box(capsule, 'chin-inset', recess, side * 46, 50, -112, 19, 13, 1.5);
		box(capsule, 'chin-latch', accent, side * 46, 50, -113, 13, 6, 1);
	}
	box(capsule, 'berth-light', glass, 0, 194, -82, 52, 4, 3);

	const ports: LiftPort[] = [];
	const cowl = parts.own(new CylinderGeometry(19, 25, 54, 8));
	const bell = parts.own(new CylinderGeometry(14, 19, 17, 8));
	for (const side of sides) {
		beam(capsule, 'hatch-jamb', dark, [side * 94, height, hatchZ], [side * 80, 213, hatchZ - 18], 8, 13);
		box(capsule, 'sill-light', glass, side * 89, 60, hatchZ + 1, 3, 23, 3);
		box(capsule, 'berth-rail', piston, side * 48, height + .5, 0, 6, .6, 145);
		for (const z of [-65, 65]) {
			const x = side * 130;
			ports.push([x, z]);
			// Recess the motor into the flank with an armored interior wall.
			// Its inner face stays outside the rig's walking lane.
			const sign = Math.sign(z);
			hull(capsule, 'motor-well', dark, 'z', side * 108, [[sign * 31, 72, 44, 7],
				[sign * 61, 81, 52, 11], [sign * 83, 70, 38, 10]]);
			box(capsule, 'well-stripe', trim, side * 97, 81, z, 2, 52, 6);
			beam(capsule, 'pack-mount', trim, [side * 112, 121, z], [x, 95, z], 18, 22);
			parts.mesh(capsule, 'retro-cowl', cowl, steel, x, 104, z);
			cylinder(capsule, 'igniter-cap', 19, 10, dark, x, 135, z);
			cylinder(capsule, 'injector', 12, 4, trim, x, 141, z);
			box(capsule, 'pack-vent', recess, x, 105, z + sign * 21, 15, 33, 5).rotation.x = -sign * .11;
			for (const y of [96, 106, 116]) box(capsule, 'pack-fin', trim, x, y, z + sign * (24 - (y - 105) * .11), 13, 4, 2);
			cylinder(capsule, 'retro-collar', 25, 15, accent, x, 71, z);
			cylinder(capsule, 'insulator', 21, 6, recess, x, 61, z);
			parts.mesh(capsule, 'retro-bell', bell, trim, x, 50, z);
			cylinder(capsule, 'bell-rim', 19, 4, dark, x, 43, z);
			cylinder(capsule, 'retro-throat', 14, 3, recess, x, 41, z);
			const legZ = sign * 91;
			beam(capsule, 'shock', piston, [side * 106, 44, legZ * .94], [side * 103, 7, legZ], 10, 10);
			beam(capsule, 'knee', dark, [side * 69, 25, legZ], [side * 103, 7, legZ], 11, 9);
			hull(capsule, 'landing-shoe', dark, 'x', legZ, [[side * 80, 4, 4, 11], [side * 106, 6, 6, 15], [side * 124, 4, 4, 14]]);
			cylinder(capsule, 'shock-pin', 6, 26, trim, side * 102, 10, legZ, 'z');
			box(capsule, 'toe-cap', steel, side * 113, 9, legZ, 19, 5, 26);
		}
	}

	const ramp = parts.group(root, 'aft-ramp'); ramp.position.set(0, height, hinge);
	const run = toe - hinge, fall = height - 1, length = Math.hypot(run, fall);
	hull(ramp, 'hatch-liner', dark, 'z', 0, [[0, -2, 2, 92], [length - 25, -2, 2, 84], [length, -.35, .35, 81]]);
	hull(ramp, 'ceramic-door', steel, 'z', 0, [[31, -4, 2, 91], [length - 28, -3, 2, 81], [length - 4, -1, .7, 77]]);
	hull(ramp, 'inset-panel', trim, 'z', 0, [[41, -6, 1, 61], [112, -5, 1, 47]]);
	hull(ramp, 'panel-lid', steel, 'z', 0, [[46, -7, 1, 55], [108, -6, 1, 43]]);
	box(ramp, 'lock-bar', dark, 0, -8, 74, 126, 3, 13);
	cylinder(ramp, 'lock-ring', 16, 3, accent, 0, -9.6, 74);
	cylinder(ramp, 'lock-body', 10, 2, recess, 0, -11, 74);
	box(ramp, 'lock-key', piston, 0, -11.8, 74, 6, .7, 13);
	for (const side of sides) {
		box(ramp, 'threshold-stripe', accent, side * 77, .5, length / 2, 4, 1, length - 9);
		box(ramp, 'hatch-lock', accent, side * 60, -8.5, 74, 9, 3, 27);
		box(ramp, 'hatch-pin', piston, side * 37, -10, 74, 25, 2, 5);
		box(ramp, 'caution', accent, side * 35, -6, 39, 45, 2, 6);
		box(ramp, 'tread-lane', trim, side * 39, .3, 73, 46, .6, 133);
	}
	for (const z of [16, 34, 52, 70, 88, 106, 124]) {
		for (const side of sides) box(ramp, 'non-slip-tread', piston, side * 39, .9, z, 35, .8, 5);
	}
	const brow = parts.group(root, 'upper-hatch'); brow.position.set(0, 212, hinge - 16);
	hull(brow, 'upper-hatch-plate', steel, 'x', 0, [[-82, -17, 16, 9], [-72, -17, 18, 11], [72, -17, 18, 11], [82, -17, 16, 9]]);
	box(brow, 'hatch-visor', dark, 0, -16, 11, 96, 17, 4);
	for (const x of [-25, 0, 25]) box(brow, 'hatch-lamp', glass, x, -16, 13, 18, 6, 2);
	parts.batch(root);
	const jets = createLiftExhaust(capsule, ports, 40, 14);
	const setRamp = function (open: number, extraDrop = 0) {
		const travel = Math.max(0, Math.min(1, open));
		// Close against the tapered jambs. The brow folds above walking height.
		const closed = -Math.PI / 2 - .084;
		const down = Math.atan2(fall + extraDrop, run);
		ramp.rotation.x = closed + travel * (down - closed);
		// Extend only once the hatch reaches its normal open angle. This
		// keeps the toe over the same spot as it lowers to the bank.
		ramp.scale.z = Math.max(1, run / (length * Math.cos(Math.max(0, ramp.rotation.x))));
		brow.rotation.x = -Math.PI / 2 * travel;
	};
	setRamp(0);
	finishMiniature(root, 'structure');
	return { root, setRamp, setThrust: jets.setThrust, dispose: function () { root.clear(); jets.dispose(); parts.dispose(); } };
};
