import { BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { createShipParts } from './launch-ship-parts';
import { createLiftExhaust, type LiftPort } from './lander-engines';
import { createDropPod } from './drop-pod';
import { stackPaint } from './stack-paint';
import { finishMiniature } from './painted-miniature';
import type { TransportKind } from './transports';
import { DROPSHIP_DECK, oxEngineX, shuttleBeamScale } from './launch-berths';
export { DROPSHIP_DECK, DROPSHIP_WIDTH } from './launch-berths';
export { createWayfarer } from './wayfarer';

type Parts = ReturnType<typeof createShipParts>;
const sides = [-1, 1] as const;
const { height, hinge, toe, halfWidth } = DROPSHIP_DECK;

// Both ferries take the same walkable deck and door hardware. Dimensions are
// in rig space throughout, with +Z out the stern and no stretch on the engines.
const buildHold = function (parts: Parts, root: Group, half: number) {
	const { box, hull, beam, steel, dark, trim, accent, piston, recess, glass } = parts;
	const single = half < halfWidth;
	box(root, 'keel', dark, 0, height - 8, 34, 2 * half + 32, 15, 343);
	box(root, 'deck', steel, 0, height - 1, 35, 2 * half, 2, 340);
	box(root, 'forward-bulkhead', dark, 0, 115, -124, 2 * half + 22, 170, 14);
	for (const side of sides) {
		const x = side * (half + 10);
		hull(root, 'hold-wall', steel, 'z', x, [[-132, 111, 87, 10], [-94, 115, 93, 10], [158, 115, 93, 10], [204, 111, 87, 10]]);
		box(root, 'inner-rail', dark, side * half, 83, 40, 4, 10, 315);
		box(root, 'floor-line', accent, side * (half - 9), height + .3, 39, 3, .6, 312);
		for (const z of [-100, -13, 76, 168]) {
			box(root, 'rib', dark, side * half, 112, z, 6, 166, 10);
			beam(root, 'roof-knee', piston, [side * half, 175, z], [side * (half - 18), 199, z], 5, 7);
			box(root, 'rib-latch', trim, side * (half - 2.8), 96, z, 1.5, 16, 7);
			box(root, 'tie-down', recess, side * (single ? 40 : 83), height + .4, z, 35, .8, 9);
		}
		for (const z of [-85, 6, 97, 174]) {
			const span = z === 174 ? 60 : 87;
			box(root, 'flank-armor', dark, x + side * 10, 108, z, 6, 138, span);
			box(root, 'flank-tile', steel, x + side * 13, 127, z, 5, 89, span - 4);
			box(root, 'flank-latch', piston, x + side * 16, 98, z, 2, 6, 13);
		}
		box(root, 'door-jamb', dark, x, 112, 201, 20, 168, 14);
		box(root, 'edge-guard', accent, x, 114, 209, 10, 110, 3);
		for (const y of [50, 179]) box(root, 'jamb-marker', glass, x, y, 209, 6, 8, 3);
	}
	box(root, 'pressure-roof', dark, 0, 202, 36, 2 * half + 23, 13, 341);
	for (const z of [-84, 0, 84, 168]) {
		const depth = z === 168 ? 75 : 81;
		hull(root, 'roof-slab', steel, 'x', z, [[-half - 20, 197, 7, depth / 2], [-half + 6, 210, 7, depth / 2],
			[half - 6, 210, 7, depth / 2], [half + 20, 197, 7, depth / 2]]);
	}
	for (const z of [-49, 48, 147]) {
		box(root, 'overhead-frame', steel, 0, 193, z, half * 2, 6, 10);
		for (const side of sides) box(root, 'fixture', recess, side * 49, 194, z, 21, 7, 77);
	}
	box(root, 'lintel', trim, 0, 204, 205, 2 * half + 10, 16, 8);
	const ramp = parts.group(root, 'aft-ramp');
	ramp.position.set(0, height, hinge);
	const run = toe - hinge, fall = height - 1, length = Math.hypot(run, fall);
	hull(ramp, 'ramp-armature', dark, 'z', 0, [[0, -3, 3, half], [length - 9, -3, 3, half], [length, -.6, .6, half - 4]]);
	box(ramp, 'walkway', piston, 0, 0, length / 2, 2 * half - 18, .8, length - 5);
	for (const side of sides) {
		box(ramp, 'ramp-edge', accent, side * (half - 8), .6, length / 2, 5, 1, length - 9);
		box(ramp, 'door-plate', steel, side * half / 2, -6.6, length / 2, half - 9, 2, length - 15);
		box(ramp, 'hinge', dark, side * half * .71, -8, length - 20, 37, 3, 11);
		box(ramp, 'pin', piston, side * half * .71, -9.5, length - 20, 23, 1, 4);
		box(ramp, 'door-sill', dark, side * half / 2, -8, 16, half - 9, 3, 11);
		box(ramp, 'lock', recess, side * (half - 27), -8, 31, 27, 3, 15);
		box(ramp, 'lock-handle', piston, side * (half - 27), -9.7, 31, 17, .6, 6);
		box(ramp, 'door-marker', accent, side * half * .35, -8, 16, 27, 4, 4);
	}
	for (let z = 13; z < length; z += 19) box(ramp, 'tread', dark, 0, .7, z, 2 * half - 28, .8, 3);
	const seal = parts.group(root, 'upper-door-seal');
	box(seal, 'weather-strip', dark, 0, 189, 202, 2 * half, 24, 10);
	for (const side of sides) box(seal, 'header-stripe', accent, side * half * .73, 188, 208, 30, 6, 3);
	return function (open: number) {
		ramp.rotation.x = -Math.PI / 2 + (Math.PI / 2 + Math.atan2(fall, run)) * open;
		seal.scale.y = 1 - open; seal.position.y = 201 * open; seal.visible = open < 1;
	};
};

const radiator = function (parts: Parts, root: Group, x: number, y: number, z: number, width: number) {
	parts.box(root, 'vent-tray', parts.dark, x, y, z, width, 5, 50);
	parts.box(root, 'radiator', parts.recess, x, y + 3, z, width - 7, 2, 43);
	for (let dz = -16; dz <= 16; dz += 8) parts.box(root, 'louver', parts.steel, x, y + 4, z + dz, width - 13, 3, 3);
};

const buildOx = function (parts: Parts, root: Group): LiftPort[] {
	const { hull, box, beam, cylinder, steel, trim, dark, accent, glass, recess, piston } = parts;
	hull(root, 'chin', dark, 'z', 0, [[-226, 77, 37, 99], [-180, 85, 65, 157], [-126, 85, 65, 173]]);
	hull(root, 'armored-bow', trim, 'z', 0, [[-229, 119, 44, 95], [-186, 136, 65, 164], [-125, 145, 71, 174]]);
	hull(root, 'bow-spine', steel, 'z', 0, [[-226, 151, 12, 43], [-188, 198, 13, 55], [-99, 211, 9, 54]]);
	radiator(parts, root, 0, 219, -140, 79);
	// The off-centre bridge sits above the starboard front lifting frame.
	hull(root, 'wheelhouse', trim, 'z', 100, [[-209, 183, 17, 30], [-189, 202, 29, 41], [-124, 211, 22, 42], [-97, 219, 9, 34]]);
	hull(root, 'wraparound-visor', recess, 'z', 100, [[-203, 232, 8, 33], [-190, 232, 12, 40], [-131, 232, 10, 40]]);
	for (const side of sides) {
		box(root, 'windscreen', glass, 100 + side * 16, 233, -203, 29, 7, 2);
		box(root, 'side-window', glass, 100 + side * 40, 233, -169, 2, 7, 34);
		box(root, 'headlamp-socket', dark, side * 68, 110, -230, 43, 15, 3);
		box(root, 'bow-light', glass, side * 68, 110, -232, 27, 6, 2);
		box(root, 'bow-lug', dark, side * 45, 70, -229, 17, 15, 5);
		box(root, 'tow-eye', accent, side * 45, 70, -232, 9, 8, 3);
	}
	hull(root, 'tow-plate', steel, 'x', -228, [[-34, 116, 13, 3], [-26, 116, 22, 4], [26, 116, 22, 4], [34, 116, 13, 3]]);
	for (const y of [108, 118, 128]) box(root, 'nose-slot', dark, 0, y, -232, 41, 5, 2);
	hull(root, 'bridge-cap', trim, 'z', 100, [[-206, 242, 4, 34], [-181, 246, 8, 40], [-130, 244, 6, 36]]);
	cylinder(root, 'beacon-base', 8, 9, dark, 111, 256, -151);
	cylinder(root, 'beacon', 2, 14, piston, 111, 267, -151);
	box(root, 'roof-hatch', dark, 0, 218, 13, 141, 5, 116);
	box(root, 'raised-hatch', steel, 0, 222, 13, 129, 5, 104);
	const ports: LiftPort[] = [];
	for (const side of sides) {
		radiator(parts, root, side * 64, 218, 148, 79);
		const x = side * oxEngineX, rail = side * 174;
		// A clear gap beneath each long orange arch separates it from the hold.
		box(root, 'arch-web', dark, rail, 226, 2, 30, 10, 246);
		hull(root, 'lifting-arch', accent, 'z', rail, [[-140, 236, 13, 22], [141, 236, 13, 22]]);
		for (const z of [-148, 150]) {
			ports.push([x, z]);
			hull(root, 'arch-knee', accent, 'z', rail, [[Math.sign(z) * 136, 232, 17, 22], [Math.sign(z) * 195, 158, 25, 19]]);
			beam(root, 'sponson', dark, [side * 166, 99, z], [x, 141, z], 40, 69);
			hull(root, 'lift-house', trim, 'z', x, [[z - 48, 122, 56, 27], [z - 31, 126, 76, 42],
				[z + 31, 126, 76, 42], [z + 48, 122, 56, 27]]);
			hull(root, 'service-band', accent, 'z', x, [[z - 49, 142, 12, 28], [z - 32, 142, 12, 43],
				[z + 32, 142, 12, 43], [z + 49, 142, 12, 28]]);
			box(root, 'arch-bearing', dark, rail, 233, z * .83, 45, 34, 9);
			box(root, 'bolt', piston, rail, 250, z * .83, 25, 2, 6);
			box(root, 'access-slot', recess, x, 95, z + Math.sign(z) * 48, 31, 13, 2);
			box(root, 'service-lamp', glass, x, 95, z + Math.sign(z) * 49, 19, 3, 2);
		}
	}
	return ports;
};

// The shuttle's bow is also its forward engine mount. In plan the crossbar
// overhangs the narrow spine, with daylight between it and the two aft packs.
const buildHammerhead = function (parts: Parts, root: Group): LiftPort[] {
	const { hull, box, steel, trim, dark, accent, glass, recess } = parts;
	hull(root, 'chin', dark, 'z', 0, [[-224, 78, 38, 71], [-182, 84, 61, 111], [-121, 91, 68, 129]]);
	hull(root, 'pilothouse', recess, 'z', 0, [[-230, 132, 21, 60], [-215, 136, 24, 110], [-126, 132, 32, 127]]);
	hull(root, 'hammerhead', trim, 'x', -164, [[-194, 132, 39, 36], [-169, 134, 61, 56], [-106, 150, 55, 58],
		[106, 150, 55, 58], [169, 134, 61, 56], [194, 132, 39, 36]]);
	hull(root, 'visor-brow', steel, 'z', 0, [[-233, 158, 9, 64], [-217, 178, 18, 103], [-183, 192, 19, 121], [-105, 204, 12, 124]]);
	box(root, 'sight-recess', recess, 0, 137, -229, 120, 24, 5);
	box(root, 'keel-plate', trim, 0, 85, -224, 110, 47, 5);
	radiator(parts, root, 0, 217, -80, 132);
	radiator(parts, root, 0, 217, 93, 105);
	parts.sash(root, 'squadron-band', accent, 0, 3, 43, 0, [[-147, 70], [-147, 196], [-115, 219], [115, 219], [147, 196], [147, 70]]);
	const ports: LiftPort[] = [];
	for (const side of sides) {
		const x = side * 161;
		box(root, 'windshield', glass, side * 29, 138, -232, 54, 10, 2);
		box(root, 'corner-light', glass, side * 83, 138, -224, 44, 9, 2).rotation.y = -side * .30;
		box(root, 'keel-latch', dark, side * 39, 84, -227, 14, 12, 2);
		box(root, 'shoulder-line', dark, side * 103, 217, 68, 7, 4, 264);
		hull(root, 'wing-band', accent, 'x', -164, [[side * 121, 146, 58, 59], [side * 139, 141, 60, 59]]);
		box(root, 'wing-recess', dark, side * 165, 133, -220, 27, 18, 4);
		box(root, 'wing-light', glass, side * 165, 133, -222, 18, 5, 2);
		hull(root, 'aft-outrigger', dark, 'z', x, [[34, 98, 21, 18], [93, 109, 56, 31], [179, 106, 44, 30]]);
		hull(root, 'aft-pack', trim, 'z', x, [[74, 119, 27, 27], [100, 116, 55, 32], [174, 119, 52, 32], [195, 117, 42, 27]]);
		hull(root, 'engine-band', accent, 'z', x, [[111, 116, 57, 33], [132, 116, 57, 33]]);
		box(root, 'aft-cap', dark, x, 114, 195, 47, 64, 5);
		box(root, 'tail-light', glass, x, 134, 198, 29, 4, 2);
		radiator(parts, root, x, 171, 150, 39);
		ports.push([x, -162], [x, 141]);
	}
	return ports;
};

// Paint the seat count on a roof panel with the same stenciled strokes at
// either scale. The digits face the ramp, readable in the departure shot.
const roofNumber = function (parts: Parts, root: Group, shuttle: boolean) {
	const paint = shuttle ? parts.dark : parts.trim;
	const scale = shuttle ? .62 : 1, y = shuttle ? 219.5 : 225, z = shuttle ? 24 : 13;
	const stroke = function (x: number, dz: number, w: number, d: number) {
		parts.box(root, 'roof-stencil', paint, x * scale, y, z + dz * scale, w * scale, 1, d * scale);
	};
	for (const side of sides) {
		stroke(-21 + side * 13, 0, 6, 48);
		stroke(-21, side * 24, 27, 6);
	}
	stroke(21, 0, 31, 6);
	if (shuttle) {
		stroke(21, -24, 31, 6); stroke(34, -12, 6, 24);
		stroke(8, 12, 6, 24); stroke(21, 24, 31, 6);
	} else {
		stroke(32, 0, 6, 54); stroke(8, -12, 6, 27);
	}
};

type ShipColors = { steel: string; accent: string };

// Reinforcements share the company dropship's slices. Select the opposing
// paint per material so the first faction to land cannot recolor later waves.
const paintDropship = function (parts: Parts, livery: ShipColors) {
	stackPaint.set(parts.solid, {
		uniforms: {
			hullBase: { value: parts.steel.color }, trimBase: { value: parts.trim.color }, bandBase: { value: parts.accent.color },
			hullColor: { value: new Color(livery.steel).convertLinearToSRGB() },
			bandColor: { value: new Color(livery.accent).convertLinearToSRGB() },
		},
		shader: `
			uniform vec3 hullBase, trimBase, bandBase, hullColor, bandColor;
			vec3 stackCoat(vec3 paint, vec3 local) {
				if (distance(sourceColor, bandBase) < .004) return bandColor;
				if (min(distance(sourceColor, hullBase), distance(sourceColor, trimBase)) < .004) return hullColor;
				return paint;
			}`,
	});
};

const createFerry = function (shuttle: boolean, livery?: ShipColors, stacked = false) {
	const baked = stacked ? undefined : livery;
	const parts = createShipParts(baked?.steel ?? '#758a99', baked?.accent ?? (shuttle ? '#ffb536' : '#e76522'));
	const { box, beam, cylinder, dark, trim, recess, piston } = parts;
	trim.color.set(baked?.steel ?? '#eedfc4');
	if (stacked && livery) paintDropship(parts, livery);
	const root = new Group();
	root.name = livery ? 'hostile-dropship-vehicle' : shuttle ? 'company-shuttle-vehicle' : 'company-dropship-vehicle';
	const half = halfWidth * (shuttle ? shuttleBeamScale : 1);
	const moveRamp = buildHold(parts, root, half);
	const ports = shuttle ? buildHammerhead(parts, root) : buildOx(parts, root);
	roofNumber(parts, root, shuttle);
	const radius = shuttle ? 26 : 34;
	const nozzle = parts.own(new CylinderGeometry(radius * .78, radius, 27, 12));
	for (const [x, z] of ports) {
		cylinder(root, 'lift-collar', radius + 5, shuttle ? 58 : 36, dark, x, shuttle ? 82 : 71, z);
		parts.mesh(root, 'rocket-bell', nozzle, piston, x, 43, z);
		cylinder(root, 'bell-rim', radius + 1, 9, dark, x, 31, z);
		cylinder(root, 'throat', radius - 5, 3, recess, x, 26, z);
		const foot = Math.sign(x) * (half - 8);
		// The fore legs sit behind the crossbar. All four struts attach
		// under the keel, below the walking surface and inboard of the bells.
		const axle = z < 0 ? -108 : z;
		box(root, 'gear-well', dark, foot * .94, 19, axle, 40, 12, 50);
		beam(root, 'landing-piston', piston, [foot * .94, 21, axle], [foot, 6, axle + 12], 12, 11);
		beam(root, 'shoe-brace', dark, [foot, 19, axle - 22], [foot, 6, axle + 3], 10, 9);
		box(root, 'landing-shoe', dark, foot, 4, axle + 5, 35, 8, 44);
		box(root, 'heel', trim, foot, 10, axle + 16, 28, 6, 18);
	}
	parts.batch(root, baked ? undefined : shuttle ? 'shuttle' : 'dropship');

	const lamps = new MeshBasicMaterial({ color: '#e8f3ce' });
	const lens = parts.own(new BoxGeometry(1, 1, 1));
	const lamp = function (x: number, y: number, z: number, width: number, depth: number) {
		const mesh = new Mesh(lens, lamps); mesh.position.set(x, y, z); mesh.scale.set(width, 3, depth); root.add(mesh);
	};
	lamp(0, 194, 188, 92, 6);
	for (const side of sides) {
		lamp(side * (half - 1.8), 66, 178, 3, 21);
		for (const z of [-49, 48, 147]) lamp(side * 49, 190, z, 7, 55);
	}
	const jets = createLiftExhaust(root, ports, 25, radius - 6);
	const setRamp = function (open: number) {
		moveRamp(Math.min(1, Math.max(0, open)));
		lamps.color.setHex(open > .5 ? 0xe8f3ce : 0xff794e);
	};
	setRamp(0);
	finishMiniature(root, 'structure');
	return { root, setRamp, setThrust: jets.setThrust, dispose: function () { root.clear(); lamps.dispose(); jets.dispose(); parts.dispose(); } };
};

export const createDropship = function (livery?: ShipColors, stacked = false) {
	return createFerry(false, livery, stacked);
};

export const createCompanyTransport = function (kind: TransportKind | undefined) {
	if (kind === 'pod') return createDropPod();
	return createFerry(kind === 'shuttle');
};
