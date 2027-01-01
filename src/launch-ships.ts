import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial } from 'three';
import { createShipParts } from './launch-ship-parts';
import { createLiftExhaust, type LiftPort } from './lander-engines';
import { buildFerryRamp, liftIntake } from './lander-hardware';
import { createDropPod } from './drop-pod';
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
	for (const z of [-86, 32, 150]) {
		hull(root, 'belly-armor', steel, 'x', z, [[-half + 34, 14, 2, 46], [-half + 54, 13, 5, 54],
			[half - 54, 13, 5, 54], [half - 34, 14, 2, 46]]);
		box(root, 'keel-tray', dark, 0, 8, z, 63, 4, 86);
		for (const dz of [-17, 0, 17]) box(root, 'keel-fin', steel, 0, 6, z + dz, 45, 2, 8);
	}
	for (const side of sides) {
		const x = side * (half + 10);
		hull(root, 'hold-wall', steel, 'z', x, [[-132, 111, 87, 10], [-94, 115, 93, 10], [158, 115, 93, 10], [204, 111, 87, 10]]);
		box(root, 'inner-rail', dark, side * half, 83, 40, 4, 10, 315);
		box(root, 'deck-track', dark, side * half * .52, height + .1, 34, 8, .3, 338);
		box(root, 'deck-rail', piston, side * half * .52, height + .4, 34, 3, .4, 338);
		for (const z of [-55, 34, 122, 192]) {
			box(root, 'panel-seam', dark, side * half / 2, height + .12, z, half - 29, .32, 2);
			box(root, 'kick-plate', dark, side * (half - 1), 48, z, 4, 28, z > 180 ? 15 : 68);
		}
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
			hull(root, 'flank-tile', steel, 'z', x + side * 13, [[z - span / 2 + 3, 125, 33, 3],
				[z - span / 2 + 15, 125, 46, 4], [z + span / 2 - 6, 125, 46, 4]]);
			box(root, 'plate-slot', recess, x + side * 17, 143, z, 2, 13, span - 35);
			box(root, 'skirt', steel, x + side * 13, 59, z, 5, 26, span - 9);
			box(root, 'flank-latch', piston, x + side * 17, 104, z, 2, 6, 13);
		}
		box(root, 'door-jamb', dark, x, 112, 201, 20, 168, 14);
		box(root, 'edge-guard', accent, x, 114, 209, 12, 104, 3);
		for (const y of [77, 144]) {
			box(root, 'jamb-catch', recess, x, y, 210, 14, 19, 5);
			box(root, 'jamb-pawl', piston, x, y, 213, 7, 9, 3);
		}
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
	hull(root, 'lintel', trim, 'x', 205, [[-half - 6, 204, 6, 5], [-half + 13, 204, 11, 8],
		[half - 13, 204, 11, 8], [half + 6, 204, 6, 5]]);
	for (const side of sides) {
		box(root, 'approach-light', dark, side * half * .57, 204, 212.5, 53, 11, 2.5);
		for (const dx of [-14, 0, 14]) box(root, 'approach-lens', glass, side * (half * .57 + dx), 204, 214, 10, 4, 2);
	}
	const ramp = parts.group(root, 'aft-ramp');
	ramp.position.set(0, height, hinge);
	const run = toe - hinge, fall = height - 1, length = Math.hypot(run, fall);
	buildFerryRamp(parts, ramp, half, length);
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
	// The off-centre bridge sits in an armored cradle above the forward frame.
	hull(root, 'bridge-plinth', dark, 'z', 93, [[-212, 180, 12, 43], [-195, 193, 24, 53], [-95, 211, 10, 46]]);
	hull(root, 'wheelhouse', trim, 'z', 93, [[-216, 193, 9, 36], [-198, 207, 17, 48], [-122, 211, 19, 51], [-91, 219, 9, 42]]);
	hull(root, 'wraparound-visor', recess, 'z', 93, [[-213, 222, 13, 35], [-194, 227, 18, 49], [-124, 231, 16, 49], [-101, 228, 8, 40]]);
	hull(root, 'bridge-cap', trim, 'z', 93, [[-216, 237, 5, 37], [-191, 245, 8, 50], [-121, 246, 8, 46], [-101, 228, 6, 39]]);
	for (const side of sides) {
		box(root, 'windscreen', glass, 93 + side * 17, 222, -213, 29, 15, 3);
		box(root, 'quarter-glass', glass, 93 + side * 42, 224, -204, 3, 13, 20).rotation.y = side * .63;
		for (const z of [-177, -148]) box(root, 'side-window', glass, 93 + side * 49, 229, z, 2, 12, 23);
		box(root, 'cabin-rail', steel, 93 + side * 49, 209, -159, 5, 8, 55);
		// Wrap the armor around each headlamp, keeping a shadow gap below it.
		hull(root, 'bow-guard', steel, 'z', side * 81, [[-231, 104, 21, 28], [-209, 108, 34, 46], [-189, 97, 27, 65]]);
		box(root, 'headlamp-socket', recess, side * 81, 110, -231, 48, 18, 3);
		box(root, 'bow-light', glass, side * 75, 110, -232.5, 25, 8, 2);
		box(root, 'running-light', glass, side * 96, 110, -232.5, 7, 8, 2);
		hull(root, 'bow-lug', dark, 'z', side * 49, [[-231, 74, 13, 13], [-217, 71, 22, 16], [-186, 55, 20, 17]]);
		box(root, 'tow-eye', accent, side * 49, 73, -231.5, 16, 10, 2);
		box(root, 'tow-slot', recess, side * 49, 73, -233, 8, 4, 1);
	}
	hull(root, 'tow-plate', steel, 'x', -228, [[-41, 116, 13, 3], [-29, 116, 26, 4], [29, 116, 26, 4], [41, 116, 13, 3]]);
	for (const y of [103, 114, 125]) box(root, 'nose-slot', recess, 0, y, -232, 46, 6, 3);
	hull(root, 'spine-cap', dark, 'z', 0, [[-227, 159, 8, 30], [-190, 205, 9, 37], [-179, 207, 5, 39]]);
	hull(root, 'spine-shield', steel, 'z', 0, [[-228, 164, 6, 24], [-193, 208, 9, 33], [-179, 209, 6, 33]]);
	box(root, 'nose-stripe', accent, 0, 191, -211, 12, 4, 54).rotation.x = -.89;
	// A service deck balances the flight cabin on the opposite shoulder.
	hull(root, 'service-case', dark, 'z', -98, [[-206, 178, 10, 29], [-171, 208, 15, 43], [-95, 214, 8, 44]]);
	hull(root, 'service-shield', trim, 'z', -98, [[-207, 185, 7, 24], [-174, 216, 13, 40], [-102, 221, 6, 41]]);
	radiator(parts, root, -98, 228, -141, 61);
	for (const side of sides) {
		hull(root, 'hatch-shoulder', dark, 'z', side * 103, [[-74, 219, 3, 19], [-63, 221, 6, 31],
			[72, 221, 6, 31], [89, 219, 3, 23]]);
		hull(root, 'hatch-fairing', steel, 'z', side * 103, [[-71, 221, 3, 15], [-60, 226, 6, 27],
			[45, 226, 6, 27], [84, 221, 3, 21]]);
		for (const z of [-37, -25]) box(root, 'hatch-guide', trim, side * 103, 232, z, 29, 1.5, 6);
		box(root, 'latch-well', recess, side * 103, 232, 18, 18, 2, 33);
		box(root, 'latch-pin', piston, side * 103, 234, 18, 6, 3, 21);
	}
	cylinder(root, 'beacon-base', 10, 9, dark, 105, 256, -151);
	cylinder(root, 'beacon', 2, 14, piston, 105, 267, -151);
	box(root, 'aerial-base', steel, 80, 254, -151, 16, 8, 23);
	box(root, 'aerial', dark, 80, 261, -151, 5, 13, 18);
	box(root, 'roof-hatch', dark, 0, 218, 13, 141, 5, 116);
	box(root, 'raised-hatch', steel, 0, 222, 13, 129, 5, 104);
	const ports: LiftPort[] = [];
	for (const side of sides) {
		radiator(parts, root, side * 64, 218, 148, 79);
		const x = side * oxEngineX, rail = side * 174;
		// A clear gap beneath each long orange arch separates it from the hold.
		box(root, 'arch-web', dark, rail, 226, 2, 30, 10, 246);
		hull(root, 'lifting-arch', accent, 'z', rail, [[-140, 236, 13, 22], [-44, 239, 15, 22],
			[54, 239, 15, 22], [141, 236, 13, 22]]);
		box(root, 'lifting-well', dark, rail, 254, 0, 24, 3, 73);
		box(root, 'lifting-slot', recess, rail, 256, 0, 14, 2, 62);
		for (const dz of [-21, 21]) box(root, 'cleat', piston, rail, 258, dz, 20, 4, 8);
		for (const z of [-88, -73]) box(root, 'recognition-band', trim, rail, 252, z, 25, 2, 8).rotation.x = -.06;
		hull(root, 'flank-guard', dark, 'z', rail + side * 5, [[-97, 75, 18, 10], [-58, 72, 31, 15], [78, 72, 31, 15], [102, 75, 19, 10]]);
		for (const z of [-57, 0, 57]) {
			hull(root, 'flank-shoe', steel, 'z', rail + side * 16, [[z - 26, 72, 16, 6], [z + 26, 72, 22, 6]]);
		}
		for (const z of [-148, 150]) {
			ports.push([x, z]);
			hull(root, 'arch-knee', accent, 'z', rail, [[Math.sign(z) * 136, 232, 17, 22], [Math.sign(z) * 195, 158, 25, 19]]);
			beam(root, 'sponson', dark, [side * 166, 99, z], [x, 141, z], 40, 69);
			hull(root, 'lift-house', steel, 'z', x, [[z - 49, 126, 43, 27], [z - 31, 126, 70, 41],
				[z + 31, 126, 70, 41], [z + 49, 126, 43, 27]]);
			hull(root, 'lift-fairing', trim, 'z', x, [[z - 48, 161, 13, 26], [z - 31, 171, 35, 42],
				[z + 31, 171, 35, 42], [z + 48, 161, 13, 26]]);
			liftIntake(parts, root, x + side * 9, 207, z, 26);
			box(root, 'lift-exchanger', dark, x + side * 41.5, 111, z, 1.5, 42, 43);
			for (const y of [99, 110, 121]) box(root, 'lift-fin', piston, x + side * 42, y, z, 2, 4, 31).rotation.x = .19;
			const end = z + Math.sign(z) * 49;
			box(root, 'service-well', dark, x, 112, end, 40, 44, 4);
			for (const y of [107, 117, 127]) box(root, 'service-fin', steel, x, y, end + Math.sign(z) * 3, 28, 5, 4);
			cylinder(root, 'arch-pivot', 16, 10, dark, rail, 172, z + Math.sign(z) * 45, 'x');
			cylinder(root, 'arch-cap', 10, 13, piston, rail, 172, z + Math.sign(z) * 45, 'x');
			hull(root, 'service-band', accent, 'z', x, [[z - 52, 144, 11, 28], [z - 33, 144, 11, 43],
				[z + 33, 144, 11, 43], [z + 52, 144, 11, 28]]);
			box(root, 'arch-bearing', dark, rail, 233, z * .83, 45, 34, 9);
			box(root, 'bolt', piston, rail, 250, z * .83, 25, 2, 6);
			box(root, 'access-slot', recess, x, 95, end + Math.sign(z) * 2, 31, 11, 2);
			box(root, 'service-lamp', glass, x, 95, end + Math.sign(z) * 3, 19, 4, 2);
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
	hull(root, 'hammerhead', trim, 'x', -164, [[-192, 132, 39, 36], [-169, 134, 61, 56], [-106, 150, 55, 58],
		[106, 150, 55, 58], [169, 134, 61, 56], [192, 132, 39, 36]]);
	hull(root, 'visor-brow', steel, 'z', 0, [[-233, 161, 9, 64], [-221, 176, 19, 107], [-183, 192, 19, 121], [-105, 204, 12, 124]]);
	hull(root, 'avionics-bay', dark, 'z', 0, [[-225, 179, 6, 42], [-187, 206, 11, 55], [-136, 212, 8, 60]]);
	hull(root, 'avionics-cover', trim, 'z', 0, [[-224, 183, 5, 36], [-186, 211, 9, 48], [-140, 215, 7, 53]]);
	box(root, 'overhead-glass', recess, 0, 205, -205, 55, 4, 32).rotation.x = -.62;
	for (const side of sides) box(root, 'skylight', glass, side * 12, 206, -206, 19, 3, 23).rotation.x = -.62;
	box(root, 'sight-recess', recess, 0, 137, -229, 120, 24, 5);
	hull(root, 'keel-plate', trim, 'x', -222, [[-73, 87, 15, 5], [-48, 85, 25, 8], [48, 85, 25, 8], [73, 87, 15, 5]]);
	box(root, 'intake-well', dark, 0, 85, -230, 57, 32, 3);
	for (const y of [76, 85, 94]) box(root, 'intake-grille', steel, 0, y, -232, 46, 4, 2);
	hull(root, 'aft-dorsal', dark, 'z', 0, [[124, 216, 4, 61], [178, 218, 4, 53]]);
	for (const x of [-35, 0, 35]) box(root, 'aft-latch', steel, x, 221, 152, 24, 3, 38);
	radiator(parts, root, 0, 217, -80, 132);
	radiator(parts, root, 0, 217, 93, 105);
	parts.sash(root, 'squadron-band', accent, 0, 3, 43, 0, [[-147.5, 70], [-147.5, 196], [-115, 219], [115, 219], [147.5, 196], [147.5, 70]]);
	const ports: LiftPort[] = [];
	for (const side of sides) {
		const x = side * 161;
		box(root, 'windshield', glass, side * 29, 138, -232, 52, 16, 2);
		box(root, 'corner-recess', recess, side * 83, 136, -223, 52, 26, 9).rotation.y = -side * .15;
		box(root, 'corner-light', glass, side * 83, 138, -228, 42, 14, 2).rotation.y = -side * .15;
		box(root, 'keel-latch', dark, side * 39, 84, -230, 14, 16, 2);
		for (const z of [-63, 124]) {
			hull(root, 'shoulder-rail', dark, 'z', side * 99, [[z - 64, 216, 3, 8], [z - 44, 217, 5, 16],
				[z + 51, 217, 5, 16], [z + 64, 216, 3, 8]]);
			box(root, 'shoulder-inlay', trim, side * 99, 222, z, 10, 1, 87);
		}
		hull(root, 'wing-root', steel, 'z', x, [[-211, 170, 8, 16], [-187, 190, 14, 27], [-134, 190, 14, 27], [-107, 176, 9, 15]]);
		liftIntake(parts, root, x, 204, -162, 23);
		box(root, 'wingtip-slot', dark, side * 192, 134, -164, 2, 33, 58);
		for (const dz of [-17, 0, 17]) box(root, 'wingtip-louver', parts.piston, side * 193, 134, -164 + dz, 2, 21, 6).rotation.x = -.22;
		hull(root, 'wing-band', accent, 'x', -164, [[side * 121, 146, 58, 59], [side * 139, 141, 60, 59]]);
		box(root, 'wing-recess', dark, side * 165, 133, -220, 27, 18, 4);
		box(root, 'wing-light', glass, side * 165, 133, -222, 18, 5, 2);
		hull(root, 'aft-outrigger', dark, 'z', x, [[34, 98, 21, 18], [93, 109, 56, 31], [179, 106, 44, 30]]);
		hull(root, 'aft-pack', trim, 'z', x, [[74, 119, 27, 27], [100, 116, 55, 32], [174, 119, 52, 32], [195, 117, 42, 27]]);
		hull(root, 'engine-band', accent, 'z', x, [[111, 116, 57, 33], [132, 116, 57, 33]]);
		box(root, 'aft-cap', dark, x, 114, 195, 47, 64, 5);
		for (const y of [96, 107, 118]) box(root, 'aft-fin', steel, x, y, 198, 30, 5, 4);
		hull(root, 'aft-guard', steel, 'z', x, [[72, 114, 16, 27], [91, 115, 32, 33], [105, 112, 30, 33]]);
		box(root, 'aft-vent', dark, side * 192, 118, 155, 3, 44, 27);
		for (const y of [107, 118, 129]) box(root, 'aft-slot', parts.piston, side * 193, y, 155, 2, 4, 21);
		box(root, 'tail-light', glass, x, 134, 198, 29, 4, 2);
		liftIntake(parts, root, x, 174, 141, 23);
		ports.push([x, -162], [x, 141]);
	}
	return ports;
};

// Paint the seat count on a roof panel with the same stenciled strokes at
// either scale. The digits face the ramp, readable in the departure shot.
const roofNumber = function (parts: Parts, root: Group, shuttle: boolean) {
	const paint = shuttle ? parts.dark : parts.steel.color.equals(parts.trim.color) ? parts.piston : parts.trim;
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

const createFerry = function (shuttle: boolean, livery?: { steel: string; accent: string }) {
	const parts = createShipParts(livery?.steel ?? '#758a99', livery?.accent ?? (shuttle ? '#ffb536' : '#e76522'));
	const { box, beam, cylinder, dark, trim, recess, piston } = parts;
	trim.color.set(livery ? livery.steel : '#eedfc4');
	const root = new Group();
	root.name = livery ? 'hostile-dropship-vehicle' : shuttle ? 'company-shuttle-vehicle' : 'company-dropship-vehicle';
	const half = halfWidth * (shuttle ? shuttleBeamScale : 1);
	const moveRamp = buildHold(parts, root, half);
	const ports = shuttle ? buildHammerhead(parts, root) : buildOx(parts, root);
	roofNumber(parts, root, shuttle);
	const radius = shuttle ? 26 : 34;
	const nozzle = parts.own(new CylinderGeometry(radius * .78, radius, 27, 8));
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
	parts.batch(root);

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

export const createDropship = function (livery?: { steel: string; accent: string }) {
	return createFerry(false, livery);
};

export const createCompanyTransport = function (kind: TransportKind | undefined) {
	if (kind === 'pod') return createDropPod();
	return createFerry(kind === 'shuttle');
};
