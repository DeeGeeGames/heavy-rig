import { CylinderGeometry, Group, LatheGeometry, Vector2 } from 'three';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';
import type { RoutePost } from './route-posts';

type Parts = ReturnType<typeof createShipParts>;
const sides = [-1, 1] as const;

// In the field a rifleman is only a few pixels across. Break up the silhouette
// with the helmet brim, rolled kit, bent elbows and a clear gap under the rifle.
// Keep the lens in the vertex paint so each team needs only two instance batches.
const buildRifleman = function (parts: Parts, body: Group, leg: Group) {
	const { beam, box, cylinder, hull, dark, recess, steel, accent, trim, piston: amber } = parts;
	beam(leg, 'thigh', steel, [0, .3, 0], [.5, -2.8, 0], 1.9, 1.9);
	beam(leg, 'gaiter', dark, [.6, -2.5, 0], [-.1, -5.7, 0], 1.6, 1.6);
	box(leg, 'knee-pad', dark, 1.1, -2.8, 0, .9, 1.6, 1.6).rotation.z = -.2;
	hull(leg, 'boot', recess, 'x', 0, [[-1, -5.7, .75, .9], [.7, -5.7, .8, 1], [1.85, -5.96, .29, .8]]);
	hull(body, 'webbing', dark, 'x', 0, [[-1.8, 8.1, 1.9, 1.7], [0, 9, 3.1, 2.4], [2, 9.6, 1.9, 1.8]]);
	box(body, 'belt', recess, 0, 6.8, 0, 3.2, .9, 4.2);
	box(body, 'chest-plate', steel, 1.6, 9.3, 0, 1.1, 3.4, 3.6).rotation.z = -.2;
	hull(body, 'pack', steel, 'x', 0, [[-3, 9, 1.5, 1.6], [-2, 9.2, 2.1, 1.9], [-.8, 9.6, 1.9, 1.8]]);
	cylinder(body, 'bedroll', .8, 4.2, dark, -1.6, 11.2, 0, 'z');
	for (const side of sides) {
		beam(body, 'pack-strap', dark, [-2.9, 7.5, side * 1.1], [-2.9, 10.6, side * 1.1], .3, .4);
		box(body, 'mag-pouch', steel, .2, 7.1, side * 2.1, 1.7, 1.8, .8);
		hull(body, 'pauldron', accent, 'x', side * 2.4, [[-.7, 10.7, .8, .8], [.3, 10.9, 1.2, 1.1], [1.6, 10.4, .9, .9]]);
	}

	hull(body, 'mask', recess, 'x', 0, [[-.8, 12.9, 1.3, 1.8], [1.6, 12.8, 1.6, 1.8], [2.8, 12.8, .9, 1.2]]);
	hull(body, 'visor', amber, 'x', 0, [[1.1, 13.4, .3, 1.9], [3, 13.2, .4, 1.3]]);
	hull(body, 'helmet', trim, 'x', 0, [[-1.6, 13.7, 1.1, 1.6], [-.5, 14.5, 1.5, 2.1], [1.7, 14.8, 1.1, 2], [3.1, 14, .3, 1.7]]);
	for (const side of sides) box(body, 'ear-guard', steel, 0, 13.1, side * 1.9, 1.8, 2, .7).rotation.z = .1;

	beam(body, 'firing-arm', steel, [.4, 10.5, 2.6], [1.3, 8.3, 3.2], 1.6, 1.5);
	beam(body, 'trigger-sleeve', steel, [1.2, 8.4, 3.2], [2.9, 9.5, .3], 1.4, 1.4);
	beam(body, 'support-arm', steel, [.7, 10.4, -2.5], [2.1, 8.5, -2.6], 1.6, 1.5);
	beam(body, 'support-sleeve', steel, [2, 8.6, -2.6], [5, 9.6, -.1], 1.4, 1.3);
	beam(body, 'stock', recess, [1.1, 10.4, 1.3], [2.8, 10, 0], 1.2, 1.1);
	box(body, 'receiver', dark, 4.2, 10, 0, 3.7, 1.4, 1.3);
	box(body, 'sight', recess, 3.9, 11, 0, 1.2, .7, .8);
	box(body, 'magazine', recess, 3.7, 9, 0, .8, 1.5, .9).rotation.z = -.1;
	box(body, 'trigger-glove', dark, 2.8, 9.6, .5, 1.2, 1.3, 1.3);
	box(body, 'support-glove', dark, 5.1, 9.6, -.5, 1.2, 1.3, 1.3);
	cylinder(body, 'barrel', .4, 2.3, recess, 6.85, 10, 0, 'x');
	cylinder(body, 'shroud', .6, .9, steel, 6.1, 10, 0, 'x');
};

// The truck uses this same gun at 16/22 scale. Keep the bearing beneath the
// receiver and leave a clear traverse over the cab and the blast wall.
const buildGun = function (parts: Parts, gun: Group) {
	const { box, cylinder, hull, steel, dark, recess, trim, accent, glass, piston: brass } = parts;
	cylinder(gun, 'turntable', 8.2, 2, dark, 0, -5.6, 0);
	hull(gun, 'receiver', dark, 'x', 0, [[-12, -.3, 2.1, 3.9], [-7, 0, 4.5, 5.7], [3, -.2, 4.8, 5.9], [7, 0, 3.2, 4]]);
	hull(gun, 'breech-cover', steel, 'x', 0, [[-11, 2.5, .8, 3.8], [-6, 3.8, 1.4, 4.4], [2, 3.7, 1.4, 4.4]]);
	for (const x of [-6.5, -4, -1.5]) box(gun, 'vent', recess, x, 5.1, 0, 1.1, .3, 5.3);
	for (const side of sides) {
		hull(gun, 'cheek', steel, 'x', side * 6.7, [[1.6, .7, 5.7, 3.3], [4, .7, 5.7, 3.5], [6.8, -1, 3.5, 2.7]]);
		box(gun, 'cheek-lip', trim, 2.8, 6.3, side * 6.7, 2.5, .8, 4.8);
	}
	cylinder(gun, 'feed-drum', 4.4, 4.9, accent, -5.5, .2, 7.4, 'z');
	cylinder(gun, 'drum-hub', 2.8, .5, dark, -5.5, .2, 9.9, 'z');
	cylinder(gun, 'spindle', 1.3, .7, brass, -5.5, .2, 10, 'z');
	box(gun, 'lamp-yoke', dark, .2, .9, -6.1, 4.9, 3.7, 4.1);
	cylinder(gun, 'lamp-hood', 3.3, 5.9, dark, 5.2, 1.2, -6.8, 'x');
	cylinder(gun, 'spotlight', 2.4, .7, glass, 8.1, 1.2, -6.8, 'x');
	cylinder(gun, 'mantlet', 3.7, 4.8, recess, 6.3, 0, 0, 'x');
	cylinder(gun, 'cooling-jacket', 2.7, 5.7, trim, 10.2, 0, 0, 'x');
	cylinder(gun, 'barrel', 1.5, 9.1, dark, 16.8, 0, 0, 'x');
	cylinder(gun, 'muzzle-brake', 2.2, 3.3, steel, 20.2, 0, 0, 'x');
	cylinder(gun, 'bore', 1.3, .3, recess, 21.85, 0, 0, 'x');
};

const buildNest = function (parts: Parts, nest: Group) {
	const { box, cylinder, hull, steel, dark, recess, trim, accent } = parts;
	cylinder(nest, 'octagonal-footing', 23, 3, dark, 0, 1, 0).rotation.y = Math.PI / 8;
	cylinder(nest, 'gun-pedestal', 10.4, 11.6, steel, 0, 8.1, 0);
	cylinder(nest, 'traverse-ring', 11.1, 2.8, recess, 0, 15.1, 0);
	for (let i = -2; i <= 2; i++) {
		const angle = i * Math.PI / 4;
		const x = Math.cos(angle), z = Math.sin(angle);
		const plate = hull(nest, 'blast-shield', trim, 'x', 0, [[-3.1, 7.1, 7, 6.7], [.6, 7.1, 7, 7.8], [3.1, 4.9, 4.9, 7.8]]);
		plate.position.set(x * 19.7, 0, z * 19.7);
		plate.rotation.y = -angle;
		box(nest, 'painted-lip', accent, x * 18.7, 13.3, z * 18.7, 4.3, 2.2, 12.7).rotation.y = -angle;
		box(nest, 'skirt', dark, x * 22, 1.2, z * 22, 2.6, 2.3, 13.6).rotation.y = -angle;
		box(nest, 'lift-slot', dark, x * 22.7, 7.2, z * 22.7, .5, 1.5, 7.8).rotation.y = -angle;
	}
	for (const side of sides) {
		box(nest, 'magazine-case', steel, -11, 5.2, side * 10.7, 8.9, 5.8, 6.2);
		box(nest, 'case-lid', dark, -11, 8.1, side * 10.7, 9.3, 1.1, 6.6);
	}
};

const buildTruck = function (parts: Parts, truck: Group, role: 'patrol' | 'cargo') {
	const { beam, box, cylinder, hull, steel, dark, recess, trim, accent, glass } = parts;
	const tire = parts.own(new CylinderGeometry(5, 5, 5.1, 12));
	hull(truck, 'chassis', dark, 'x', 0, [[-18.7, 6.5, 2.5, 8.8], [0, 6.3, 3.2, 9.6], [18.9, 6.9, 2.1, 8.8]]);
	box(truck, 'cargo-floor', steel, -11.6, 8.7, 0, 14.2, 2.7, 19.7);
	box(truck, 'cargo-liner', recess, -11.5, 10.1, 0, 12.8, .7, 16.6);
	box(truck, 'tailgate', steel, -18.4, 11.2, 0, 1.8, 5.5, 19.8);
	box(truck, 'tailgate-catch', dark, -19.3, 12, 0, .7, 1.6, 5.1);
	box(truck, 'step', dark, -19.2, 5.9, 0, 2.1, 1.9, 19.8);
	hull(truck, 'cab', steel, 'x', 0, [[-5.6, 9.5, 3.2, 8.9], [6.4, 9.6, 3.4, 9.2], [11.5, 8.3, 2.9, 8.6]]);
	hull(truck, 'windshield', recess, 'x', 0, [[-4.9, 12.7, 2.4, 8.6], [5.4, 12.9, 2.5, 8.7], [10.5, 11.6, 1, 8.4]]);
	hull(truck, 'roof', steel, 'x', 0, [[-5.8, 14.9, .5, 8.7], [-4.7, 15.2, .8, 9.4], [7.6, 15.1, .6, 8.8]]);
	beam(truck, 'windscreen-bar', steel, [6, 15.3, 0], [10.7, 12.1, 0], .8, .9);
	if (role === 'patrol') cylinder(truck, 'bearing', 6.2, 1.4, recess, 0, 15.7, 0);
	else {
		box(truck, 'canvas', trim, -11.8, 17.6, 0, 13.4, 9.8, 18.8);
		for (const x of [-16, -8]) box(truck, 'strap', dark, x, 17.8, 0, 1.5, 10.4, 19.5);
	}
	hull(truck, 'hood', steel, 'x', 0, [[9.1, 10.1, 2.7, 8.9], [15.3, 9.4, 2.7, 9.1], [19.1, 8.7, 2.4, 8.3]]);
	hull(truck, 'identification-stripe', accent, 'x', 0, [[11.1, 10.2, 2.5, 9.2], [14.4, 9.9, 2.5, 9.3]]);
	box(truck, 'grille', recess, 19, 8.9, 0, .9, 4.9, 11);
	for (const z of [-3.5, -1.2, 1.2, 3.5]) box(truck, 'grille-rib', dark, 19.5, 8.9, z, .6, 4.5, .9);
	box(truck, 'bumper', dark, 19.3, 5.7, 0, 2.4, 2.3, 20.6);
	box(truck, 'winch', trim, 20.3, 5.7, 0, 1.2, 1.5, 7.4);
	for (const side of sides) {
		const z = side * 9;
		box(truck, 'door', steel, .2, 8.6, z, 10.6, 5.4, 2);
		box(truck, 'handle', dark, -2.9, 10.2, side * 10, 2.6, .8, .6);
		beam(truck, 'pillar', steel, [6, 15.2, side * 7.8], [10.7, 11.8, side * 7.8], .9, 1.1);
		box(truck, 'rear-pillar', steel, -4.4, 13, side * 8.2, 1.4, 4.5, 1.8);
		box(truck, 'sideboard', steel, -11.6, 11.4, z, 13.3, 4.9, 2);
		box(truck, 'tool-locker', dark, -11.6, 11.8, side * 4, 8.1, 3.4, 6.2);
		box(truck, 'lock', trim, -11.6, 13.5, side * 4, 1.4, .6, 5.7);
		box(truck, 'tail-lamp', accent, -19.2, 9.5, side * 7.8, .9, 2.1, 3.4);
		box(truck, 'headlight', glass, 19, 9, side * 7.4, 1.3, 2.5, 2.9);
		for (const x of [-12, 12]) {
			parts.mesh(truck, 'tire', tire, recess, x, 5, z).rotation.x = Math.PI / 2;
			cylinder(truck, 'wheel', 3.1, 1, steel, x, 5, side * 11.5, 'z');
			cylinder(truck, 'hub', 1.6, 1.5, dark, x, 5, side * 11.5, 'z');
			const guard = hull(truck, 'fender', dark, 'x', z, [[-7, 8.6, .6, 2.2], [-4.3, 10.3, .7, 2.4], [4.3, 10.3, .7, 2.4], [7, 8.6, .6, 2.2]]);
			guard.position.x = x;
		}
	}
};

const buildRadio = function (parts: Parts, radio: Group, beacon: Group) {
	const { beam, box, cylinder, hull, steel, dark, recess, trim, accent, glass, piston: brass } = parts;
	box(radio, 'plinth', dark, 0, 1.4, 0, 30, 3.4, 26);
	hull(radio, 'equipment-hut', steel, 'x', 0, [[-14, 9, 6.6, 11.6], [-12, 9, 7, 12.8], [12, 9, 7, 12.8], [14, 9, 6.6, 11.6]]);
	hull(radio, 'striped-roof', accent, 'x', 0, [[-15, 15.9, 1, 13], [-12, 16.7, 2.2, 13.6], [12, 16.7, 2.2, 13.6], [15, 15.9, 1, 13]]);
	box(radio, 'hatch-frame', dark, 13.9, 9, 1.8, 1.2, 12.5, 10.2);
	box(radio, 'door', steel, 14.5, 8.5, 1.8, .7, 11.1, 8.1);
	box(radio, 'crash-bar', brass, 15, 8.5, 1.8, .6, 1.1, 6.3);
	box(radio, 'step', dark, 15.3, 1.3, 1.8, 4.3, 2.6, 11.1);
	for (const side of sides) {
		box(radio, 'intake', recess, 0, 9, side * 12.8, 15.4, 9.5, 1.2);
		for (const y of [6.5, 9.3, 12.1]) box(radio, 'louvre', dark, 0, y, side * 13.5, 14.2, 1.6, 1.4).rotation.x = side * .32;
		for (const corner of sides) {
			box(radio, 'tie', dark, corner * 11, 8, side * 12.4, 1.8, 14.8, 2.3);
			beam(radio, 'guy', trim, [corner * 11, 18, side * 10.6], [0, 40, 0], 1.1, 1.1);
			box(radio, 'anchor', dark, corner * 11, 18.7, side * 10.6, 3.7, 2.3, 3.7);
		}
	}
	cylinder(radio, 'hub', 7, 3, dark, 0, 20, 0);
	cylinder(radio, 'lower-tower', 3.8, 20, trim, 0, 31, 0);
	cylinder(radio, 'band', 4, 8, accent, 0, 30, 0);
	cylinder(radio, 'antenna', 2.2, 20, accent, 0, 50, 0);
	cylinder(radio, 'insulator', 2.8, 5, trim, 0, 54, 0);
	cylinder(radio, 'beacon-base', 3.7, 2.4, dark, 0, 59.4, 0);
	cylinder(beacon, 'lamp', 3.6, 4.6, glass, 0, 0, 0);

	// The feed and three stays share the dish axis. Model both skins so the
	// pale reflector reads from below and the rear has a solid attachment.
	cylinder(radio, 'elevation-pivot', 4.6, 8.8, dark, 3.5, 41, 0, 'z');
	const pivot = new Group();
	pivot.position.set(9.8, 45, 0);
	pivot.rotation.z = -.92;
	const bowl = parts.own(new LatheGeometry([
		new Vector2(3.2, -3.2), new Vector2(5, -3.1), new Vector2(10.3, -.6), new Vector2(13, 2.7),
		new Vector2(12.7, 3.6), new Vector2(9.7, .8), new Vector2(4.3, -1.5), new Vector2(3.2, -1.5),
	], 12));
	parts.mesh(pivot, 'dish', bowl, trim);
	cylinder(pivot, 'focal-hub', 4.2, 4.8, dark, 0, -3.6, 0);
	for (let arm = 0; arm < 3; arm++) {
		const angle = arm * 2 * Math.PI / 3;
		beam(pivot, 'feed-arm', dark, [Math.cos(angle) * 11.5, 2, Math.sin(angle) * 11.5], [0, 11.7, 0], .84, .84);
	}
	cylinder(pivot, 'receiver', 2.5, 3.8, accent, 0, 11, 0);
	cylinder(pivot, 'receiver-cap', 1.6, 1, dark, 0, 12.9, 0);
	// Fold the stationary dish into the hut's single rigid draw.
	pivot.updateMatrix();
	for (const piece of [...pivot.children]) {
		piece.applyMatrix4(pivot.matrix);
		radio.add(piece);
	}
};

const buildFuel = function (parts: Parts, fuel: Group) {
	const { box, cylinder, steel, dark, recess, trim, accent, piston: brass } = parts;
	for (const x of [-15, 0, 15]) box(fuel, 'skid', dark, x, 1.4, 0, 6, 3.2, 38);
	box(fuel, 'deck', steel, 0, 3.2, 0, 37.6, 1.4, 37.6);
	for (const side of sides) {
		box(fuel, 'rail', dark, 0, 4.1, side * 18.2, 38, 2.5, 1.6);
		box(fuel, 'rail', dark, side * 18.2, 4.1, 0, 1.6, 2.5, 34.8);
	}
	const drum = parts.own(new CylinderGeometry(8.4, 8.4, 22, 12, 1, true));
	const lid = parts.own(new CylinderGeometry(7.5, 8.4, 3.5, 12));
	const band = parts.own(new CylinderGeometry(8.8, 8.8, 1, 12));
	for (const x of [-9, 9]) for (const z of [-9, 9]) {
		parts.mesh(fuel, 'fuel-drum', drum, accent, x, 14.8, z);
		parts.mesh(fuel, 'lid', lid, accent, x, 27.1, z);
		parts.mesh(fuel, 'warning-band', band, trim, x, 16.4, z).scale.y = 4.8;
		for (const y of [6.5, 25.5]) parts.mesh(fuel, 'hoop', band, dark, x, y, z).scale.y = 1.9;
		cylinder(fuel, 'cap-seat', 3.3, 1, recess, x + 2, 29, z);
		cylinder(fuel, 'filler-cap', 2.5, 1.7, brass, x + 2, 30, z);
		box(fuel, 'valve-key', dark, x + 2, 31.1, z, 1.4, 1.1, 4.7);
	}
};

const buildCrates = function (parts: Parts, crates: Group) {
	const { box, dark, steel, trim } = parts;
	box(crates, 'pallet', dark, 0, 2, 0, 34, 4, 26);
	for (const [x, y] of [[-8, 9], [8, 9], [2, 19]] as const) {
		box(crates, 'case', steel, x, y, 0, 15, 10, 23);
		for (const z of [-7, 7]) box(crates, 'tie-down', trim, x, y, z, 16, 11, 2);
	}
};

const buildCistern = function (parts: Parts, cistern: Group) {
	const { box, cylinder, dark, accent, trim } = parts;
	cylinder(cistern, 'tank', 13, 38, accent, 0, 16, 0, 'x');
	for (const x of [-13, 13]) {
		cylinder(cistern, 'band', 13.5, 4, trim, x, 16, 0, 'x');
		box(cistern, 'cradle', dark, x, 3, 0, 6, 7, 26);
	}
	cylinder(cistern, 'cap', 5, 4, dark, 0, 29, 0);
};

const buildTower = function (parts: Parts, tower: Group) {
	const { box, beam, dark, steel, glass } = parts;
	for (const z of [-10, 10]) for (const x of [-10, 10]) {
		box(tower, 'leg', dark, x, 23, z, 3, 50, 3);
		beam(tower, 'brace', steel, [x, 5, z], [-x, 43, z], 2, 2);
	}
	box(tower, 'platform', dark, 0, 46, 0, 32, 5, 32);
	box(tower, 'blind', steel, 0, 52, 0, 26, 8, 26);
	box(tower, 'windows', glass, 0, 59, 0, 23, 6, 23);
	box(tower, 'canopy', dark, 0, 65, 0, 33, 4, 33);
};

const buildAerial = function (parts: Parts, aerial: Group) {
	const { box, cylinder, dark, steel, trim } = parts;
	box(aerial, 'transceiver', dark, 0, 7, 0, 21, 14, 18);
	cylinder(aerial, 'pole', 2, 29, trim, 0, 28, 0);
	for (const side of [-1, 1]) box(aerial, 'panel', steel, side * 5, 33, 0, 5, 16, 9);
};

const buildWreckage = function (parts: Parts, wreck: Group) {
	const { box, beam, cylinder, hull, steel, dark, recess, accent } = parts;
	const scorch = cylinder(wreck, 'scorch', 19, .42, recess, 0, -.05, 0);
	scorch.scale.z = 16;
	hull(wreck, 'blackened-crate', dark, 'x', -4, [[-13, 2, 1.7, 4], [-6, 4, 3.9, 6], [7, 2, 2, 4.5]]);
	const panel = box(wreck, 'spalled-panel', steel, -5, 4.1, 3.6, 15, 1.2, 10);
	panel.rotation.set(.68, -.25, -.3);
	const stripe = box(wreck, 'burnt-stencil', accent, -5, 4.1, 3.6, 3, .46, 9.8);
	stripe.rotation.copy(panel.rotation);
	stripe.translateX(2).translateY(.6);
	for (const x of [-5, -3, -1]) {
		const slot = box(wreck, 'vent', recess, -5, 4.1, 3.6, 1.1, .8, 6.8);
		slot.rotation.copy(panel.rotation);
		slot.translateX(x).translateY(.6);
	}
	cylinder(wreck, 'pipe', 2.3, 15, dark, 7, 3.4, -7, 'x').rotation.z += .43;
	cylinder(wreck, 'flange', 3, 2.1, steel, 12, 5.7, -7, 'x').rotation.z += .43;
	cylinder(wreck, 'bore', 1.6, 1.2, recess, 13.5, 6.4, -7, 'x').rotation.z += .43;
	for (const side of sides) {
		beam(wreck, 'bent-beam', recess, [-12, 7, side * 5], [7, 1.6, side * 7], 2.5, 2.3);
		beam(wreck, 'bent-beam', dark, [6, 1.6, side * 7], [14, 4.5, side * 6], 2.5, 2.3);
		box(wreck, 'debris', dark, side * 13, 1.5, side * 10, 6, 2.9, 3).rotation.set(.2, side * .71, -.34);
		hull(wreck, 'shrapnel', recess, 'x', side * 12, [[-8, 1, .8, 1], [-5, 1.6, 2.4, 2], [1, 1.1, .8, 2]]).rotation.y = .45 * side;
		beam(wreck, 'broken-tie', dark, [1, .4, side * 12], [5, 6.4, side * 4], 1.4, 2.3);
	}
};

// As on the transports, bake pigment into the vertices of each rigid assembly.
// Every checkpoint in the field shares the same castings and materials.
export const createRoutePostModels = function (posts: readonly RoutePost[]) {
	const parts = createShipParts('#778157', '#db493a');
	const { group, glass } = parts;
	parts.piston.color.set('#f1a658');
	glass.color.set('#ffdb8c'); glass.emissive.set('#ffac45');
	const template = new Group();
	const nest = group(template, 'barricades'), gun = group(template, 'belt-fed-gun');
	const truck = group(template, 'patrol-vehicle');
	const radio = group(template, 'signal-mast'), beacon = group(template, 'transmit-lamp');
	const fuel = group(template, 'fuel-pallet');
	const infantry = group(template, 'rifleman'), leg = group(template, 'boot');
	const parked = group(template, 'cargo-truck');
	const crates = group(template, 'supply-stack');
	const cistern = group(template, 'diesel-bowser');
	const tower = group(template, 'guard-tower');
	const aerial = group(template, 'field-antenna');
	const rubble = group(template, 'blackened-debris');
	const kinds = new Set(posts.map(function (post) { return post.kind; }));
	if (kinds.has('nest')) buildNest(parts, nest);
	if (kinds.has('nest') || kinds.has('truck')) buildGun(parts, gun);
	if (kinds.has('truck')) buildTruck(parts, truck, 'patrol');
	if (kinds.has('parked')) buildTruck(parts, parked, 'cargo');
	if (kinds.has('radio')) buildRadio(parts, radio, beacon);
	if (kinds.has('fuel')) buildFuel(parts, fuel);
	if (kinds.has('infantry')) buildRifleman(parts, infantry, leg);
	if (kinds.has('crates')) buildCrates(parts, crates);
	if (kinds.has('cistern')) buildCistern(parts, cistern);
	if (kinds.has('tower')) buildTower(parts, tower);
	if (kinds.has('aerial')) buildAerial(parts, aerial);
	if (posts.some(function (post) { return post.kind !== 'infantry'; })) buildWreckage(parts, rubble);
	parts.batch(template);
	finishMiniature(template, 'armor');
	return { nest, gun, truck, radio, beacon, fuel, infantry, leg, parked, crates, cistern, tower, aerial, rubble, dispose: parts.dispose };
};
