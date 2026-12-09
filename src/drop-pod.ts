import { CylinderGeometry, Group, Mesh, MeshBasicMaterial, Vector3, type MeshStandardMaterial } from 'three';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { DROPSHIP_DECK, podBerthZ } from './launch-berths';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';

type Corner = readonly [x: number, z: number];
type Ring = readonly [y: number, scale: number];
const sides = [-1, 1] as const;
const hatchZ = DROPSHIP_DECK.hinge - podBerthZ;
// Start and end at the hatch jambs. The broad, flat face between them opens
// far enough for a heavy rig's shoulders. The other seven facets stay sealed.
const perimeter: readonly Corner[] = [
	[94, hatchZ], [124, 53], [124, -42], [70, -106],
	[-70, -106], [-124, -42], [-124, 53], [-94, hatchZ],
];

export const createDropPod = function () {
	const parts = createShipParts('#dddcc8', '#488e96');
	const { box, beam, cylinder, steel, accent, dark, trim, recess, piston, glass } = parts;
	const root = new Group(); root.name = 'company-pod-vehicle';
	const capsule = parts.group(root, 'capsule'); capsule.position.z = podBerthZ;
	const { height, hinge, toe } = DROPSHIP_DECK;
	const plate = function (name: string, material: MeshStandardMaterial, corners: readonly Corner[], rings: readonly Ring[]) {
		const vertices = rings.flatMap(function ([y, scale]) {
			return corners.map(function ([x, z]) { return new Vector3(x * scale, y, z * scale); });
		});
		parts.mesh(capsule, name, parts.own(new ConvexGeometry(vertices)), material);
	};
	plate('ablative-heat-shield', dark, perimeter, [[5, .78], [13, .97], [24, 1.04]]);
	plate('deck', trim, perimeter, [[24, 1.04], [height, 1]]);
	plate('deck-inset', dark, perimeter, [[height, .94], [height + .5, .94]]);
	for (const [i, a] of perimeter.entries()) {
		const b = perimeter[i + 1];
		if (!b) break;
		const wall: readonly Corner[] = [a, b, [b[0] * .94, b[1] * .94], [a[0] * .94, a[1] * .94]];
		plate('lower-skirt', dark, wall, [[height, 1], [52, 1.035]]);
		plate('bumper-band', accent, wall, [[52, 1.035], [67, 1.035]]);
		plate('ceramic-shell', steel, wall, [[67, 1.03], [124, 1.01], [207, .89]]);
	}
	plate('shoulder-seal', dark, perimeter, [[207, .89], [212, .89]]);
	plate('recovery-band', accent, perimeter, [[212, .89], [224, .78]]);
	plate('crown', steel, perimeter, [[224, .78], [247, .50], [253, .37]]);
	cylinder(capsule, 'docking-collar', 33, 8, dark, 0, 255, 0);
	cylinder(capsule, 'docking-lip', 26, 3, trim, 0, 260, 0);
	cylinder(capsule, 'docking-socket', 18, 3, recess, 0, 262, 0);

	// The guidance optics and the berth bulkhead follow the slope of the shell.
	const guidance = parts.group(capsule, 'guidance-head');
	guidance.position.set(0, 151, -103); guidance.rotation.x = .15;
	parts.hull(guidance, 'optics-surround', dark, 'x', 0, [[-55, 2, 7, 3], [-45, 4, 14, 5], [39, 4, 14, 5], [53, 2, 8, 3]]);
	box(guidance, 'optical-recess', recess, -9, 4, -5, 58, 15, 2);
	box(guidance, 'guidance-lens', glass, -19, 5, -6.4, 27, 6, 2);
	box(guidance, 'running-light', glass, 33, 4, -5.6, 5, 5, 2);
	const bulkhead = parts.group(capsule, 'berth-bulkhead');
	bulkhead.position.set(0, 113, -96); bulkhead.rotation.x = .1;
	box(bulkhead, 'service-recess', dark, 0, 0, 0, 85, 83, 6);
	for (const y of [-22, -8, 6]) box(bulkhead, 'service-louver', trim, 0, y, 4, 56, 3, 5);
	box(bulkhead, 'bay-light', glass, 0, 29, 4, 42, 4, 2);

	const cowl = parts.own(new CylinderGeometry(12, 22, 65, 8));
	const bell = parts.own(new CylinderGeometry(14, 20, 18, 8));
	for (const side of sides) {
		beam(capsule, 'hatch-jamb', dark, [side * 94, height, hatchZ], [side * 83, 208, hatchZ - 9], 7, 11);
		box(capsule, 'sill-light', glass, side * 89, 60, hatchZ + 1, 3, 23, 3);
		box(capsule, 'berth-rail', piston, side * 48, height + 1, 0, 6, 1.2, 145);
		const vent = parts.group(capsule, 'radiator');
		vent.position.set(side * 122, 144, 3); vent.rotation.z = side * .18;
		box(vent, 'radiator-recess', dark, 0, 0, 0, 5, 29, 59);
		for (const z of [-20, -7, 6, 19]) box(vent, 'radiator-fin', trim, side * 3, 0, z, 3, 18, 4);
		for (const z of [-65, 65]) {
			const x = side * 120;
			// Independent retro packs straddle the bay, leaving the deck and the hatch clear.
			parts.mesh(capsule, 'retro-cowl', cowl, steel, x, 84, z);
			cylinder(capsule, 'retro-collar', 22, 13, accent, x, 48, z);
			parts.mesh(capsule, 'retro-bell', bell, dark, x, 34, z);
			cylinder(capsule, 'retro-throat', 13, 3, recess, x, 25, z);
			beam(capsule, 'landing-strut', piston, [side * 108, 42, z], [side * 144, 6, z], 9, 10);
			box(capsule, 'landing-shoe', dark, side * 144, 3, z, 23, 6, 33);
		}
	}

	// The lower hatch is the boarding ramp. A short brow folds up over it
	// so even the tallest chassis can walk out beneath the tapered crown.
	const ramp = parts.group(root, 'aft-ramp'); ramp.position.set(0, height, hinge);
	const run = toe - hinge, fall = height - 1, length = Math.hypot(run, fall);
	const down = Math.atan2(fall, run);
	parts.hull(ramp, 'hatch-plate', steel, 'z', 0, [[0, -2, 2, 92], [length - 12, -2.6, 2.6, 84], [length, -.75, .75, 81]]);
	for (const side of sides) {
		box(ramp, 'threshold-stripe', accent, side * 77, .5, length / 2, 4, 1, length - 9);
		box(ramp, 'hatch-chevron', accent, side * 34, -5.8, 90, 63, 2, 14).rotation.y = side * .39;
		box(ramp, 'hatch-lock', dark, side * 71, -6, 119, 11, 3, 18);
	}
	for (const z of [18, 43, 68, 93, 118]) box(ramp, 'non-slip-tread', dark, 0, .7, z, 140, 1.4, 3);
	const brow = parts.group(root, 'upper-hatch'); brow.position.set(0, 208, hinge - 8);
	parts.hull(brow, 'upper-hatch-plate', dark, 'x', 0, [[-85, -15, 14, 8], [-76, -15, 16, 9], [76, -15, 16, 9], [85, -15, 14, 8]]);
	box(brow, 'hatch-lamp', glass, 0, -15, 9, 52, 5, 2);
	parts.batch(root);

	const jets = parts.group(capsule, 'retro-exhaust'); jets.position.y = 24;
	const flame = parts.own(new CylinderGeometry(12, 3, 46, 8));
	const exhaust = new MeshBasicMaterial({ color: '#ffd79c' });
	for (const side of sides) for (const z of [-65, 65]) {
		const plume = new Mesh(flame, exhaust); plume.position.set(side * 120, -23, z); jets.add(plume);
	}
	const setRamp = function (open: number) {
		const travel = Math.max(0, Math.min(1, open));
		ramp.rotation.x = -Math.PI / 2 + travel * (Math.PI / 2 + down);
		brow.rotation.x = -Math.PI / 2 * travel;
	};
	const setThrust = function (level: number) {
		jets.visible = level > 0; jets.scale.y = Math.max(0, Math.min(1, level));
	};
	setRamp(0); setThrust(0);
	finishMiniature(root, 'structure');
	return { root, setRamp, setThrust, dispose: function () { root.clear(); exhaust.dispose(); parts.dispose(); } };
};
