import { Group, Vector3 } from 'three';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';

type Parts = ReturnType<typeof createShipParts>;
const sides = [-1, 1] as const;

// The ship is built around the takeoff mark. +Z runs down the slipway from
// engineering to the open bows. Nothing spans the gap beyond the deck lip.
const buildSlipway = function (parts: Parts, bay: Group) {
	const { box, hull, steel, dark, recess, accent, trim, glass } = parts;
	box(bay, 'deck-raft', dark, 0, -51, -845, 865, 96, 2410);
	box(bay, 'deck-bed', recess, 0, -7, -845, 816, 12, 2410);
	for (let i = 0; i < 15; i++) {
		const z = 279 - 160 * i;
		for (const x of [-300, -100, 100, 300]) box(bay, 'deck-plate', dark, x, -2, z, 198, 4, 158);
	}
	for (const side of sides) {
		for (let i = 0; i < 15; i++) {
			const z = 279 - 160 * i;
			box(bay, 'rail', accent, side * 409, 12, z, 23, 25, 157);
			box(bay, 'guide', dark, side * 363, .2, z, 23, .6, 160);
			box(bay, 'track', trim, side * 363, .6, z, 3, .5, 160);
			for (const dz of [-41, 39]) {
				box(bay, 'lamp-socket', recess, side * 363, 1, z + dz, 15, 1.5, 23);
				box(bay, 'deck-beacon', glass, side * 363, 2, z + dz, 6, 1, 14);
			}
		}
		for (let i = 0; i < 8; i++) {
			const z = 219 - i * 282;
			box(bay, 'keel-runner', steel, side * 810, -371, z, 301, 19, 266);
			box(bay, 'keel-vent', recess, side * 810, -382, z, 213, 7, 119);
			box(bay, 'under-deck', steel, side * 231, -101, z, 370, 12, 248);
			box(bay, 'stringer', dark, side * 248, -110, z, 22, 18, 282);
		}
		for (const z of [-575, -392, -209, 178, 292]) {
			for (const dz of [-11, 11]) box(bay, 'launch-chevron', accent, side * 25, .34, z + dz, 56, .9, 8).rotation.y = side * .46;
		}
		for (const x of [53, 161, 269, 377]) {
			box(bay, 'deck-fascia', steel, side * x, -46, 360, 94, 76, 8);
			box(bay, 'lip-light', glass, side * x, -24, 365, 58, 8, 3);
			box(bay, 'lip-slot', recess, side * x, -59, 365, 70, 14, 4);
			hull(bay, 'lip-support', dark, 'z', side * x, [[256, -105, 26, 45], [351, -93, 11, 34]]);
			for (const dx of [-19, 19]) box(bay, 'deck-damper', steel, side * (x + dx), -58, 367, 14, 13, 4);
		}
	}
	hull(bay, 'aft-crossbeam', dark, 'z', 0, [[-2640, 8, 229, 888], [-2490, 26, 294, 983], [-2050, 36, 266, 848]]);
	hull(bay, 'engineering', steel, 'x', -2330, [[-920, 224, 72, 288], [-512, 261, 92, 304],
		[512, 261, 92, 304], [920, 224, 72, 288]]);
	// The heat sinks bridge the two engine frames, above the slipway.
	for (const side of sides) {
		hull(bay, 'coolant-trunk', dark, 'z', side * 494, [[-2594, 302, 36, 87], [-2481, 338, 61, 95], [-2077, 336, 32, 74]]);
		for (const dx of [-34, 34]) {
			parts.cylinder(bay, 'coolant-line', 28, 306, steel, side * (485 + dx), 392, -2338, 'z');
		}
		for (const z of [-2453, -2223]) box(bay, 'line-band', accent, side * 485, 403, z, 135, 43, 23);
		box(bay, 'aft-wall', steel, side * 232, 18, -2642, 390, 235, 22);
		box(bay, 'aft-recess', recess, side * 232, 18, -2655, 335, 151, 15);
		for (const y of [-29, 16, 61]) box(bay, 'aft-fin', dark, side * 232, y, -2669, 312, 22, 28);
	}
	box(bay, 'hangar-door', recess, 0, 91, -2047, 697, 179, 9);
	for (let i = 0; i < 6; i++) {
		const x = (i - 2.5) * 110;
		box(bay, 'shutter', dark, x, 84, -2040, 106, 154, 9);
		box(bay, 'berth-light', glass, x, 209, -2024, 75, 13, 15);
		box(bay, 'dorsal-panel', dark, x, 354, -2360, 95, 5, 298);
		for (let j = 0; j < 6; j++) box(bay, 'cooling-fin', steel, x, 363, -2480 + j * 48, 81, 15, 35);
	}
};

// Each side has a recessed garage at deck level and a continuous service
// gallery above it. The orange coaming leads the eye all the way to the bow.
const buildGallery = function (parts: Parts, bay: Group, side: number) {
	const { hull, box, steel, dark, trim, recess, accent, glass, piston } = parts;
	const x = side * 800;
	hull(bay, 'keel', dark, 'z', x, [[-2690, -159, 159, 327], [-2320, -184, 184, 400],
		[480, -184, 184, 400], [887, -137, 137, 376]]);
	box(bay, 'garage-floor', steel, side * 655, -16.8, -970, 509, 42, 1050);
	box(bay, 'service-core', dark, side * 993, 91, -929, 304, 202, 3350);
	box(bay, 'aft-shoulder', dark, side * 653, 77, -2048, 502, 158, 1191);
	box(bay, 'forward-shoulder', dark, side * 653, 77, 25, 502, 158, 1026);
	box(bay, 'hangar-head', dark, side * 672, 201, -972, 542, 112, 1045);
	hull(bay, 'upper-belt', steel, 'z', x, [[-2660, 181, 87, 347], [-2270, 241, 104, 378],
		[512, 241, 104, 378], [679, 206, 107, 368]]);
	for (let i = 0; i < 10; i++) {
		const z = 397 - 292 * i;
		hull(bay, 'dorsal-plate', steel, 'z', x, [[z - 144, 326, 21, 289], [z + 144, 326, 21, 289]]);
		// Paired armor strips and recessed cable channels frame the broad
		// flat roof. Leave the strip beneath each bridge uninterrupted.
		const outside = x + 205 * side;
		box(bay, 'deck-seam', dark, x + 93 * side, 348, z, 13, 4, 286);
		box(bay, 'utility-rail', dark, x - 226 * side, 348, z, 84, 8, 292);
		box(bay, 'trunk', steel, x - 226 * side, 360, z, 37, 23, 292);
		box(bay, 'splice', i % 4 === 0 ? accent : dark, x - 226 * side, 364, z, 54, 30, 48);
		hull(bay, 'dorsal-shield', i % 3 === 1 ? dark : steel, 'z', outside, [[z - 140, 321, 31, 107],
			[z - 86, 352, 44, 121], [z + 95, 352, 44, 121], [z + 140, 333, 30, 94]]);
		if (i % 3 === 1) {
			for (const dz of [-67, 0, 67]) box(bay, 'shield-fin', steel, outside, 396, z + dz, 123, 32, 34).rotation.x = -.22;
		}
		hull(bay, 'chine', steel, 'z', side * 1163, [[z - 133, -180, 42, 35],
			[z - 92, -183, 77, 44], [z + 122, -166, 56, 44]]);
		box(bay, 'chine-inset', dark, side * 1206, -174, z, 9, 29, 141);
		box(bay, 'outer-armor', steel, side * 1161, 7, z, 53, 261, 282);
		box(bay, 'keel-armor', dark, side * 1191, -93, z, 20, 135, 279);
		box(bay, 'inner-belt', accent, side * 420, 189, z, 42, 44, 286);
		box(bay, 'gallery-window', recess, side * 421, 249, z, 45, 31, 252);
		for (const dz of [-88, -39, 46, 84]) {
			box(bay, 'passage-light', i % 3 === 1 ? piston : glass, side * 398, 250, z + dz, 4, 10, 31);
		}
		if (i === 2 || i === 6 || i === 8) {
			box(bay, 'maintenance-bay', recess, side * 1190, 40, z, 15, 147, 251);
			box(bay, 'gantry-lip', accent, side * 1198, -32, z, 22, 16, 249);
			hull(bay, 'gantry-hood', dark, 'z', side * 1161, [[z - 117, 150, 33, 38], [z + 117, 150, 33, 38]]);
			for (const dz of [-82, 0, 82]) {
				box(bay, 'cargo', dark, side * 1199, 12, z + dz, 14, 71, 69);
				box(bay, 'gantry-lamp', glass, side * 1199, 92, z + dz, 5, 8, 49);
			}
		} else {
			box(bay, 'armor-flange', steel, side * 1195, 62, z, 17, 177, 204);
			box(bay, 'inspection-port', dark, side * 1205, 87, z, 6, 29, 141);
			for (const dz of [-42, 18]) box(bay, 'window', glass, side * 1209, 87, z + dz, 3, 9, 33);
		}
		if (i % 3 === 0) {
			box(bay, 'heat-exchanger', recess, x, 348, z, 214, 8, 149);
			for (let j = -2; j <= 2; j++) box(bay, 'louver', dark, x, 355, z + 27 * j, 201, 12, 16);
		} else {
			box(bay, 'access-plate', i === 1 ? accent : dark, x - side * 103, 348, z, 62, 5, 129);
			box(bay, 'hatch', steel, x - side * 103, 352, z - 6, 56, 5, 103);
		}
	}
	for (const z of [-1900, -1680, -355, -124, 107, 338]) {
		box(bay, 'recess', recess, side * 403, 74, z, 8, 136, 198);
		for (const offset of [-45, 45]) {
			box(bay, 'shutter', dark, side * 400, 72, z + offset, 4, 96, 86);
			for (const y of [49, 91]) box(bay, 'shutter-seal', recess, side * 398, y, z + offset, 3, 3, 86);
			box(bay, 'work-light', glass, side * 398, 133, z + offset, 5, 7, 58);
		}
		hull(bay, 'post', steel, 'x', z - 107, [[side * 397, 84, 82, 11], [side * 420, 84, 84, 22]]);
		box(bay, 'sill', steel, side * 397, 9, z, 12, 15, 172);
		for (const offset of [-68, 68]) box(bay, 'stop', accent, side * 392, 12, z + offset, 6, 16, 17);
		box(bay, 'brace', trim, side * 403, 65, z - 107, 9, 77, 16);
		box(bay, 'warning', accent, side * 398, 40, z - 107, 4, 27, 15);
	}
	for (let i = 0; i < 6; i++) {
		const z = -1370 + 160 * i;
		box(bay, 'rack-lamp', glass, side * 601, 142, z, 216, 8, 16);
		box(bay, 'rack-stop', accent, side * 796, 7, z, 15, 14, 103);
	}
};

const buildBow = function (parts: Parts, bay: Group, side: number) {
	const { box, hull, trim, dark, recess, accent, piston, steel } = parts;
	const x = side * 800;
	hull(bay, 'chin', dark, 'z', x, [[542, -103, 185, 390], [839, -116, 181, 389],
		[1250, -80, 130, 287], [1431, -39, 74, 206]]);
	hull(bay, 'bow-collar', accent, 'z', x, [[545, 91, 254, 400], [698, 91, 246, 400]]);
	hull(bay, 'ceramic-prow', trim, 'z', x, [[698, 85, 252, 400], [907, 77, 247, 376],
		[1327, 83, 160, 260], [1440, 80, 107, 194]]);
	// Three raised castings taper into the brow. The paired ducts just
	// behind them are visible from the outbound flight path.
	hull(bay, 'foredeck-well', dark, 'z', x, [[849, 314, 21, 133], [1190, 267, 33, 109], [1376, 210, 22, 86]]);
	hull(bay, 'foredeck-keel', steel, 'z', x, [[872, 327, 25, 95], [1176, 285, 32, 86], [1354, 220, 21, 59]]);
	box(bay, 'deck-sash', accent, x, 335, 1043, 41, 10, 259).rotation.x = .115;
	hull(bay, 'jaw', steel, 'z', x, [[1120, -57, 66, 241], [1298, -41, 62, 219], [1439, -21, 45, 159]]);
	hull(bay, 'landing-recess', recess, 'x', 1435, [[x - 127, -15, 13, 8], [x - 111, -15, 27, 9],
		[x + 111, -15, 27, 9], [x + 127, -15, 13, 8]]);
	for (const dx of [-73, -36, 0, 36, 73]) box(bay, 'jaw-fin', steel, x + dx, -15, 1446, 17, 38, 5);
	// A continuous dark band turns both corners of the blunt nose.
	hull(bay, 'observation-deck', recess, 'z', x, [[1305, 132, 34, 271], [1443, 133, 30, 198]]);
	for (const sign of sides) {
		box(bay, 'bridge-glass', piston, x + sign * 72, 134, 1445, 131, 23, 5);
		box(bay, 'corner-glass', piston, x + sign * 231, 134, 1384, 7, 19, 119).rotation.y = -sign * .49;
		box(bay, 'prow-marker', dark, x + sign * 85, 41, 1440, 49, 16, 6);
		box(bay, 'prow-lamp', parts.glass, x + sign * 85, 41, 1445, 23, 6, 5);
		box(bay, 'wing-visor', dark, x + sign * 385, 80, 821, 14, 45, 134).rotation.y = -sign * .114;
		box(bay, 'wing-glass', piston, x + sign * 393, 80, 821, 6, 16, 102).rotation.y = -sign * .114;
		hull(bay, 'cheek', steel, 'z', x + sign * 275, [[826, 101, 72, 103], [980, 97, 79, 97],
			[1177, 81, 56, 53]]);
		box(bay, 'cheek-grille', recess, x + sign * 349, 106, 1071, 18, 80, 124).rotation.y = -sign * .25;
		for (const dz of [-38, 0, 38]) {
			box(bay, 'grille-vane', dark, x + sign * (360 - dz * .25), 106, 1071 + dz, 14, 55, 21).rotation.y = -sign * .25;
		}
		hull(bay, 'visor-cowl', trim, 'z', x + sign * 160, [[889, 286, 26, 68], [967, 289, 46, 79],
			[1278, 229, 38, 45], [1379, 186, 28, 27]]);
		hull(bay, 'visor-rail', dark, 'z', x + sign * 160, [[1037, 318, 8, 17], [1226, 280, 12, 21], [1337, 237, 9, 17]]);
	}
	box(bay, 'bridge-mullion', dark, x, 133, 1446, 13, 58, 5);
	box(bay, 'foredeck-recess', dark, x, 333, 764, 171, 9, 92).rotation.x = .06;
	for (const z of [738, 762, 786]) box(bay, 'foredeck-fin', trim, x, 341 - .06 * (z - 738), z, 152, 7, 14);
};

const buildBridge = function (parts: Parts, bay: Group, side: number) {
	const { box, hull, cylinder, trim, dark, recess, piston, glass } = parts;
	const x = side * 820, z = side === -1 ? -1090 : -1990;
	const tower = parts.group(bay, 'bridge');
	tower.position.set(x, 335, z);
	if (side === 1) tower.scale.setScalar(.74);
	hull(tower, 'tower', dark, 'z', 0, [[-216, 61, 74, 164], [121, 64, 86, 170], [180, 56, 55, 140]]);
	hull(tower, 'bridge-skirt', trim, 'z', 0, [[-185, 105, 53, 186], [147, 109, 56, 192], [240, 108, 31, 146]]);
	hull(tower, 'bridge-visor', recess, 'z', 0, [[-158, 167, 30, 182], [162, 167, 30, 198], [237, 167, 26, 149]]);
	hull(tower, 'bridge-roof', trim, 'z', 0, [[-191, 211, 40, 184], [136, 204, 30, 206], [248, 197, 15, 152]]);
	for (let i = -2; i <= 2; i++) {
		box(tower, 'forward-window', piston, i * 49, 166, 238, 43, 22, 6);
		for (const sign of sides) box(tower, 'side-window', piston, sign * (192 + i * 2.6), 166, 54 * i, 5, 19, 39);
	}
	hull(tower, 'operations', trim, 'z', 0, [[-164, 238, 32, 107], [3, 245, 43, 115], [84, 244, 30, 88]]);
	for (const sign of sides) {
		hull(tower, 'bridge-support', parts.steel, 'z', sign * 138, [[-275, 38, 39, 52], [-150, 64, 68, 73], [130, 57, 55, 63]]);
		box(tower, 'roof-recess', dark, sign * 142, 238, -44, 54, 9, 141).rotation.x = .05;
		for (const dz of [-93, -52, -11]) box(tower, 'roof-fin', parts.steel, sign * 142, 245, dz, 42, 13, 18);
	}
	for (const [dx, h] of [[-57, 155], [33, 98], [80, 55]] as const) {
		cylinder(tower, 'mast-collar', 20, 47, dark, dx, 288, -83);
		cylinder(tower, 'aerial', 5, h, dark, dx, 300 + h / 2, -83);
		cylinder(tower, 'navigation-light', 6, 7, glass, dx, 300 + h, -83);
	}
};

export const createWayfarer = function () {
	const parts = createShipParts('#738595', '#e86a25');
	const { steel, trim, accent, dark, recess, glass, piston, cylinder } = parts;
	trim.color.set('#ebdcc3'); dark.color.set('#3c4956');
	glass.color.set('#ffc067'); glass.emissive.set('#ff982e'); glass.emissiveIntensity = 2.2;
	// High-value cyan glazing and amber practicals stay distinct at travel scale.
	piston.color.setRGB(.21, 2.15, 3.1);
	const root = new Group(); root.name = 'wayfarer-vehicle';
	const bay = parts.group(root, 'slipway');
	// Travel and its four exhaust trails use +X forward and a centred origin.
	bay.rotation.y = Math.PI / 2; bay.position.x = 760;
	const drivePorts: Vector3[] = [];
	buildSlipway(parts, bay);
	for (const side of sides) {
		buildGallery(parts, bay, side);
		buildBow(parts, bay, side);
		buildBridge(parts, bay, side);
		const x = side * 800;
		for (const y of [-143, 159]) {
			cylinder(bay, 'drive-bed', 171, 284, steel, x, y, -2580, 'z');
			cylinder(bay, 'drive-stripe', 169, 66, accent, x, y, -2718, 'z');
			cylinder(bay, 'drive-cowl', 161, 115, trim, x, y, -2795, 'z');
			cylinder(bay, 'drive-bell', 141, 113, dark, x, y, -2901, 'z');
			cylinder(bay, 'bell-clamp', 151, 21, steel, x, y, -2903, 'z');
			cylinder(bay, 'drive-throat', 116, 7, recess, x, y, -2956, 'z');
			cylinder(bay, 'drive-core', 83, 4, piston, x, y, -2960, 'z');
			drivePorts.push(bay.localToWorld(new Vector3(x, y, -2962)));
		}
	}
	parts.batch(root);
	finishMiniature(root, 'structure');
	return { root, bay, drivePorts, dispose: function () { root.clear(); parts.dispose(); } };
};
