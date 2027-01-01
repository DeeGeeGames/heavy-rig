import { Group, LatheGeometry, Vector2 } from 'three';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';
import type { RaidWeakPoint } from './raid';
import { hangarRoofGeometry } from './site-scenery';

type Parts = ReturnType<typeof createShipParts>;
const sides = [-1, 1] as const;

// Keep the chassis on the road when the damaged body slumps on its springs.
const freight = function (kit: Parts, frame: Group, load: Group, burnt: boolean) {
	const { box, hull, cylinder, steel, dark, trim, glass, recess, piston } = kit;
	const enamel = burnt ? steel : trim, body = burnt ? dark : steel;
	hull(frame, 'underframe', dark, 'x', 0, [[-32, 8, 3.5, 11], [30, 8, 3.5, 12]]);
	box(frame, 'trailer-bed', recess, -9, 11.5, 0, 44, 3.5, 29);
	hull(load, 'sealed-container', body, 'x', 0, [[-29, 23, 11.8, 13.7], [10, 23, 11.8, 13.7]]);
	for (const x of [-26, -9, 7]) hull(load, 'load-band', enamel, 'x', 0, [[x - 1.3, 23, 12.7, 14.5], [x + 1.3, 23, 12.7, 14.5]]);
	for (const x of [-18, -1]) {
		box(load, 'roof-pan', dark, x, 34.8, 0, 11, .8, 13);
		box(load, 'hatch', body, x, 35.3, 0, 9, .7, 10);
	}
	box(load, 'tailgate', dark, -29.2, 22, 0, 1, 16, 20);
	for (const side of sides) {
		box(load, 'door', body, -29.9, 22, side * 4.9, .8, 14, 9);
		box(load, 'locking-rod', piston, -30.6, 22, side * 2.3, 1, 14, 1);
		box(load, 'sill', dark, -9, 16, side * 13.8, 38, 2, 1);
		for (const x of [-22, -8, 20]) {
			cylinder(frame, 'tyre', 6, 5.8, recess, x, 6, side * 12, 'z');
			cylinder(frame, 'hub', 3.8, 1.4, body, x, 6, side * 14.9, 'z');
			cylinder(frame, 'axle', 1.9, 1, dark, x, 6, side * 15.7, 'z');
		}
	}
	hull(load, 'cab', enamel, 'x', 0, [[12, 16, 6, 12], [25, 16, 6.5, 13], [32, 15.5, 5.5, 11.5]]);
	hull(load, 'windshield', recess, 'x', 0, [[14, 24, 5, 11.8], [25, 24, 5.5, 12.1], [31, 21, 1.5, 11]]);
	hull(load, 'visor', enamel, 'x', 0, [[12, 28, 2, 12.4], [23, 29, 2.8, 13], [29, 29, 1.3, 12]]);
	box(load, 'radiator', dark, 32, 15, 0, 1.5, 7.5, 13);
	for (const y of [13.2, 15.1, 17]) box(load, 'grille', recess, 32.8, y, 0, .8, 1.1, 11);
	box(frame, 'bumper', body, 31, 8, 0, 4, 4.5, 28);
	if (burnt) {
		box(frame, 'torn-door', steel, -18, 1, 24, 16, 2, 9).rotation.y = .34;
		box(frame, 'loose-plate', dark, 23, 1, -21, 16, 2, 11).rotation.y = -.41;
		box(frame, 'loose-sill', steel, 15, 1.5, -28, 15, 3, 3).rotation.y = -.55;
	}
	for (const side of sides) {
		box(load, 'door-post', body, 19, 24.4, 11.9 * side, 2, 8, 1.4);
		box(load, 'headlight', burnt ? recess : glass, 32, 15.5, 8.7 * side, 1.6, 3.3, 4);
		box(load, 'step', dark, 22, 12, side * 12.4, 18, 2, 3.5);
	}
};

const transmitter = function (kit: Parts, root: Group) {
	const { box, beam, mesh, cylinder, dark, steel, accent, trim } = kit;
	box(root, 'platform', dark, 0, 3.5, 0, 98, 7, 72);
	box(root, 'receiver', steel, -22, 20, 3, 46, 27, 47);
	box(root, 'roof', dark, -22, 34.5, 3, 51, 4, 52);
	box(root, 'service-hatch', trim, -23, 37, 4, 26, 2, 33);
	for (const side of sides) {
		box(root, 'shutter', dark, -23, 19, 3 + side * 23.5, 31, 21, 2);
		for (const y of [14, 20, 26]) box(root, 'fin', steel, -23, y, 3 + side * 25, 28, 3.5, 2);
		for (const z of [-11, 11]) box(root, 'tower', steel, 13 + side * 11, 59, z, 4, 105, 4);
		for (let i = 0; i < 3; i++) {
			const y = 9 + 29 * i, s = i === 1 ? -11 : 11;
			beam(root, 'cross-brace', trim, [13 - s, y, side * 11], [13 + s, y + 29, side * 11], 3, 3);
			beam(root, 'cross-brace', steel, [13 + side * 11, y, s], [13 + side * 11, y + 29, -s], 3, 3);
		}
	}
	for (const y of [9, 38, 67, 96]) box(root, 'collar', dark, 13, y, 0, 28, 4.5, 28);
	const aerial = kit.group(root, 'microwave-dish');
	aerial.position.set(32, 110, 0); aerial.rotation.z = -1.06;
	cylinder(aerial, 'pivot', 9, 18, dark, 0, -9.5, 0);
	const reflector = kit.own(new LatheGeometry([
		new Vector2(7, -2), new Vector2(16, .5), new Vector2(25, 7), new Vector2(24.5, 9),
		new Vector2(16, 3), new Vector2(8, 1), new Vector2(7, 1), new Vector2(7, -2),
	], 16));
	mesh(aerial, 'reflector', reflector, trim);
	cylinder(aerial, 'hub', 8, 4, steel, 0, 0, 0);
	for (let i = 0; i < 3; i++) {
		const angle = i * Math.PI * 2 / 3;
		beam(aerial, 'feed-strut', dark, [21 * Math.cos(angle), 6, 21 * Math.sin(angle)], [0, 23, 0], 1.6, 1.6);
	}
	cylinder(aerial, 'feed', 4.5, 6, accent, 0, 23, 0);
	cylinder(root, 'locator', 2.4, 27, dark, 3, 118, -10);
	cylinder(root, 'signal', 3.6, 6, accent, 3, 133, -10);
};

const facility = function (kit: Parts, root: Group, stacks: boolean) {
	const { box, hull, steel, dark, trim, accent, recess } = kit;
	box(root, 'foundation', dark, 0, 4, 0, 106, 8, 100);
	hull(root, 'blockhouse', steel, 'x', 0, [[-45, 39, 31, 40], [45, 39, 31, 40]]);
	box(root, 'observation-deck', recess, 0, 62, 0, 88, 17, 76);
	box(root, 'painted-fascia', accent, 0, 69, 0, 94, 5.5, 82);
	box(root, 'roof', dark, 0, 75, 0, 96, 7, 88);
	box(root, 'parapet', steel, 0, 79, 0, 87, 3, 80);
	for (const side of sides) {
		box(root, 'shutter-frame', dark, 0, 28, side * 39, 42, 40, 5);
		for (const y of [13, 21, 29, 37]) box(root, 'shutter', steel, 0, y, side * 42, 35, 6, 3);
		box(root, 'safety-lip', trim, 0, 45, side * 43, 40, 4, 7);
		for (const x of [-34, 34]) {
			hull(root, 'buttress', dark, 'z', x, [[side * 34, 34, 30, 5], [side * 46, 21, 13, 7]]);
			box(root, 'brace-band', steel, x, 29, side * 44, 13, 6, 6);
		}
		for (const z of [-24, 0, 24]) {
			box(root, 'air-handler', dark, side * 45, 29, z, 6, 41, 19);
			for (const y of [18, 26, 34, 42]) box(root, 'louver', steel, side * 48, y, z, 3, 5, 15);
		}
		const x = side * 26;
		box(root, 'cooler', dark, x, 87, 0, 20, 18, 58);
		for (const z of [-22, -14, -6, 2, 10, 18, 26]) box(root, 'cooling-fin', trim, x, 96, z, 18, 5, 4);
		if (stacks) {
			const length = side === 1 ? 31 : 41;
			box(root, 'stack', steel, x, 96 + length / 2, 0, 15, length, 21);
			box(root, 'chimney-band', accent, x, 89 + length, 0, 16, 5, 22);
			box(root, 'chimney-cap', dark, x, 96 + length, 0, 20, 5, 25);
			box(root, 'flue', recess, x, 99 + length, 0, 14, 2, 18);
		}
	}
};

const industrialSite = function (kit: Parts, root: Group, index: number) {
	const { box, mesh, cylinder, steel, trim, dark, accent, recess, piston } = kit;
	box(root, 'plinth', dark, 0, 5.5, 0, 82, 11, 65);
	if (index === 0) {
		for (const [x, height] of [[-23, 64], [23, 83]] as const) {
			cylinder(root, 'storage-tank', 18, height, steel, x, 11 + height / 2, 0);
			for (const y of [14, 32, 53]) cylinder(root, 'hoop', 18.8, 3, dark, x, y, 0);
			cylinder(root, 'band', 19, 6, accent, x, height, 0);
			cylinder(root, 'shoulder', 16, 5.5, trim, x, height + 11, 0);
			cylinder(root, 'hatch', 9, 4, dark, x, height + 15, 0);
			cylinder(root, 'riser', 2.6, height, piston, x, 11 + height / 2, 20);
			cylinder(root, 'elbow', 2.6, 13, piston, x, height + 10, 15, 'z');
			box(root, 'pipe-clamp', dark, x, 34, 19, 8, 5, 8);
		}
		box(root, 'valve-block', dark, 0, 48, 0, 21, 16, 12);
		cylinder(root, 'valve', 5, 9, accent, 0, 48, 8, 'z');
	} else if (index === 1) {
		box(root, 'freight-hall', steel, 0, 35.5, 0, 96, 49, 58);
		const roof = kit.own(hangarRoofGeometry());
		mesh(root, 'roof', roof, dark, 0, 72).scale.set(98, 26, 62);
		for (const x of [-46, -15, 15, 46]) mesh(root, 'roof-rib', roof, steel, x, 72).scale.set(4, 29, 65);
		for (const side of sides) {
			for (const x of [-30, 0, 30]) {
				box(root, 'loading-bay', recess, x, 27, side * 29, 24, 32, 3);
				for (const y of [17, 24, 31, 38]) box(root, 'slat', dark, x, y, side * 31, 20, 5, 3);
				box(root, 'canopy', accent, x, 44, side * 32, 25, 4, 10);
				box(root, 'skylight', dark, x, 53, side * 29, 21, 6, 2);
			}
			box(root, 'recess', dark, side * 48, 36, 0, 2, 27, 40);
			for (const y of [27, 36, 45]) box(root, 'louver', steel, side * 50, y, 0, 4, 5, 36);
		}
	} else if (index === 3) {
		for (const x of [-26, 0, 26]) {
			box(root, 'housing', steel, x, 27, 0, 21, 32, 60);
			box(root, 'lintel', accent, x, 46, 0, 22, 7, 61);
			for (const side of sides) {
				cylinder(root, 'pump', 8.8, 12, dark, x, 27, side * 28, 'z');
				cylinder(root, 'inlet', 5.7, 3, piston, x, 27, side * 34, 'z');
				cylinder(root, 'socket', 4, 2, recess, x, 27, side * 35, 'z');
				cylinder(root, 'riser', 4.8, 12, dark, x, 53, side * 19);
			}
			cylinder(root, 'return', 4, 39, trim, x, 57, 0, 'z');
		}
		for (const z of [-19, 19]) {
			cylinder(root, 'header', 6.7, 81, dark, 0, 60, z, 'x');
			for (const x of [-33, -18, 18, 33]) cylinder(root, 'flange', 8, 4.6, steel, x, 60, z, 'x');
		}
	} else {
		box(root, 'tower', steel, 0, 43, 0, 48, 65, 48);
		box(root, 'gallery', dark, 0, 84, 0, 52, 18, 52);
		box(root, 'fascia', accent, 0, 93, 0, 55, 5, 55);
		box(root, 'control-room', trim, 0, 105, 0, 27, 20, 27);
		box(root, 'glazing', recess, 0, 118, 0, 27.5, 7, 27.5);
		box(root, 'roof', dark, 0, 125, 0, 33, 7, 33);
		for (const side of sides) {
			box(root, 'core', dark, 0, 43, side * 24, 12, 64, 3);
			for (const x of [-13, 13]) {
				box(root, 'conduit', dark, x, 44, side * 25, 7, 65, 5);
				box(root, 'riser', piston, x, 43, side * 28, 4, 59, 3);
			}
			const x = side * 32;
			box(root, 'radiator', dark, x, 32, 0, 19, 43, 31);
			for (const y of [21, 30, 39, 48]) box(root, 'fin', steel, x, y, 0, 21, 4, 34);
			cylinder(root, 'stack', 5, 15, steel, x, 58, 0);
			for (const z of [-16, 0, 16]) box(root, 'window', recess, side * 26, 83, z, 2, 7, 12);
		}
	}
};

const collapse = function (kit: Parts, root: Group, dish: boolean) {
	const { box, beam, cylinder, steel, dark, recess } = kit;
	box(root, 'ruined-foundation', dark, 0, 3, 0, dish ? 98 : 101, 6, dish ? 72 : 91);
	for (const side of sides) {
		box(root, 'exposed-duct', recess, 0, 7, side * 23, 83, 3, 12);
		for (const x of [-38, -17, 21, 37]) {
			const h = 12 + 9 * Math.sin(x * side);
			beam(root, 'sheared-joist', steel, [x, 5, side * 29], [x + 5, h, side * 22], 3, 4);
		}
	}
	for (let i = 0; i < 9; i++) {
		const slab = box(root, 'fallen-plate', i % 3 ? dark : steel, Math.cos(i * 2.4) * 28, 10 + i % 4, Math.sin(i * 2.4) * 23, 22 + i * 2, 6 + i % 3, 18);
		slab.rotation.set(.32 * Math.sin(i), i * 1.8, .33 * Math.cos(i));
	}
	if (dish) {
		cylinder(root, 'crushed-dish', 22, 6, steel, 19, 17, 10).rotation.z = -.42;
		beam(root, 'mast', dark, [-31, 15, 19], [36, 15, -29], 8, 6);
	}
};

const captureGear = function (kit: Parts, crate: Group, beacon: Group) {
	const { box, cylinder, beam, hull, steel, trim, dark, recess, glass } = kit;
	box(crate, 'sled', dark, 0, 2, 0, 42, 4, 34);
	hull(crate, 'sealed-case', steel, 'x', 0, [[-20, 14, 10.6, 16], [20, 14, 10.6, 16]]);
	hull(crate, 'lid', trim, 'x', 0, [[-21, 24, 3, 17], [21, 24, 3, 17]]);
	for (const x of [-13, 13]) {
		box(crate, 'retainer', dark, x, 27, 0, 4, 2, 33);
		for (const side of sides) {
			box(crate, 'strap', dark, x, 15, side * 16, 4, 24, 2.8);
			box(crate, 'latch', trim, x, 20, side * 17, 5, 5, 2);
		}
	}
	box(crate, 'lock', recess, 0, 27, 0, 13, 2, 10);
	box(crate, 'seal', glass, 0, 28.2, 0, 8, 1, 3);
	cylinder(beacon, 'ballast', 15, 7, dark, 0, 3.5, 0);
	cylinder(beacon, 'mast', 4.2, 56, steel, 0, 34, 0);
	for (const side of sides) for (const z of [-10, 10]) beam(beacon, 'leg', dark, [side * 10, 5, z], [0, 30, 0], 3, 3);
	for (const y of [14, 33, 53]) cylinder(beacon, 'lock', 5.5, 4, trim, 0, y, 0);
	cylinder(beacon, 'receiver', 9, 7, dark, 0, 61, 0);
	cylinder(beacon, 'fresnel', 12, 11, glass, 0, 69, 0);
	cylinder(beacon, 'rim', 12.8, 1.2, trim, 0, 71.5, 0);
};

// Leave the conduit and mounting pads behind when the striped assembly blows.
const mount = function (kit: Parts, base: Group, fitting: Group, component: RaidWeakPoint['component']) {
	const { box, cylinder, dark, steel, trim, recess, accent } = kit;
	box(base, 'foundation', dark, 0, 1, 0, 42, 12, 35);
	for (const x of [-10, 10]) {
		box(base, 'footing', steel, x, 9.7, 0, 11, 8.6, 24);
		cylinder(base, 'line', 3.5, 67, steel, x, 10, 40, 'z');
		for (const z of [17, 45, 69]) cylinder(base, 'coupling', 4.5, 5, dark, x, 10, z, 'z');
	}
	box(base, 'support', dark, 0, 3, 45, 30, 8, 6);
	if (component === 'Munition stack') {
		for (const y of [15, 31]) {
			box(fitting, 'tray', dark, 0, y, 0, 40, 3, 28);
			for (const side of sides) {
				box(fitting, 'handle', dark, side * 19, y + 7.5, 0, 3, 5, 15);
				box(fitting, 'grip', trim, side * 20.5, y + 8, 0, 1, 2, 9);
			}
		}
	} else if (component === 'Power transformer') {
		box(fitting, 'top', dark, 0, 34, 0, 38, 3, 26);
		for (const x of [-12, 0, 12]) {
			cylinder(fitting, 'contact', 3.4, 13, dark, x, 41.5, 0);
			for (const y of [38, 43]) cylinder(fitting, 'insulator', 5, 3, trim, x, y, 0);
		}
		for (const side of sides) for (const z of [-8, 0, 8]) box(fitting, 'blade', steel, side * 18, 24, z, 4, 15, 3);
	} else {
		const junction = component === 'Pipe junction';
		for (const x of junction ? [0] : [-11, 11]) {
			const radius = junction ? 14 : 9;
			for (const y of [15, 44]) cylinder(fitting, 'valve-collar', radius + 1, 3, dark, x, y, 0);
			cylinder(fitting, 'cap', radius * .64, 2, steel, x, 46, 0);
			cylinder(fitting, 'stem', 3.5, 3, accent, x, 46.5, 0);
		}
		for (const side of sides) {
			cylinder(fitting, 'inlet', 6.5, 4, steel, 21 * side, 23, 0, 'x');
			cylinder(fitting, 'bore', 4.5, 2, recess, 23 * side, 23, 0, 'x');
		}
	}
};

// Build a single set of rigid castings for the mission. Identical capture
// points, convoy trucks and wrecks share geometry and materials.
export const createMissionModels = function () {
	const kit = createShipParts('#818f91', '#f19545');
	kit.trim.color.set('#d5d4ba');
	kit.glass.color.set('#b9f5ca'); kit.glass.emissive.set('#78edaf');
	const templates = new Group();
	const casting = function (name: string) { return kit.group(templates, name); };
	const building = function (dish: boolean, stacks: boolean, index?: number) {
		const standing = casting('facility-intact');
		if (index !== undefined) industrialSite(kit, standing, index);
		else if (dish) transmitter(kit, standing);
		else facility(kit, standing, stacks);
		return standing;
	};
	const ruins = function (dish: boolean) {
		const debris = casting('facility-rubble');
		collapse(kit, debris, dish);
		debris.visible = false;
		return debris;
	};
	const truck = function (burnt: boolean) {
		const frame = casting('freight-frame'), load = casting('freight-body');
		freight(kit, frame, load, burnt);
		return function (name: string) {
			const body = frame.clone(), cargo = load.clone();
			body.name = name; body.add(cargo);
			return { body, cargo };
		};
	};
	const fixture = function (component: RaidWeakPoint['component']) {
		const base = casting(component), equipment = casting('service-fitting');
		mount(kit, base, equipment, component);
		return { base, equipment };
	};
	const capture = function () {
		const crate = casting('recovery-cache'), beacon = casting('acquisition-beacon');
		captureGear(kit, crate, beacon);
		return { crate, beacon };
	};
	const finish = function () { kit.batch(templates); finishMiniature(templates, 'armor'); };
	return { building, ruins, truck, fixture, capture, finish, dispose: kit.dispose };
};
