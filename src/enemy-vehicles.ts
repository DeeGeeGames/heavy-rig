import { Box3, Color, Group, Matrix4, Mesh, Object3D, Quaternion, Vector2, Vector3, LatheGeometry, type Plane } from 'three';
import type { WalkerGait } from './gait';
import { createShipParts } from './launch-ship-parts';
import type { MechFeedback } from './mech-3d';
import { createMechResponseRig } from './mech-response';
import { articulateWeapons } from './weapon-articulation';
import { getEnemyWeaponRig } from './weapon-rig';
import { groundNormal } from './terrain-elevation';
import type { FieldTerrain } from './field-terrain';
import { VEHICLE_FIRE_SECONDS, type VehicleDefeat, type VehicleWreckPose } from './vehicle-destruction';
import { VEHICLE_ALTITUDE, VEHICLE_SCALE, type VehicleKind } from './vehicle-dimensions';
import { finishMiniature } from './painted-miniature';

export { isVehicleKind, type VehicleKind } from './vehicle-dimensions';

type VehicleParts = ReturnType<typeof createShipParts>;
const sides = [-1, 1] as const;

// Keep each rotor a single casting. The duct fans have much shorter tip
// markings than the open main rotor and must clear the inside of the shroud.
const blade = function (parts: VehicleParts, rotor: Group, length: number, width: number, angle: number, tip: number) {
	for (const side of sides) {
		const x = side * (length - tip);
		parts.hull(rotor, 'blade', parts.dark, 'x', 0, [
			[side * 2, 0, .85, width * .7], [side * length * .46, 0, .77, width * 1.13], [x, 0, .46, width],
		]).rotation.y = angle;
		parts.hull(rotor, 'blade-tip', parts.trim, 'x', 0, [[x, 0, .46, width], [side * length, 0, .35, width * .72]]).rotation.y = angle;
	}
};

const gunship = function (parts: VehicleParts, body: Group) {
	const { hull, cylinder, beam, group, steel, dark, trim, accent, glass, recess } = parts;
	hull(body, 'fuselage', dark, 'x', 0, [[-25, 0, 7, 8], [-10, 1, 13, 12], [12, -1, 10, 10], [28, -4, 4, 5]]);
	hull(body, 'transmission-deck', steel, 'x', 0, [[-24, 5, 5, 7], [-14, 8, 9, 11], [-3, 9, 8, 12], [5, 7, 5, 9]]);
	hull(body, 'windscreen-seal', recess, 'x', 0, [[-3, 10, 6, 10], [7, 9.5, 8, 10.8], [24, -.1, 5.4, 8]]);
	hull(body, 'windscreen', glass, 'x', 0, [[6, 10.6, 8, 11], [21.5, 1.9, 5.6, 8.5]]);
	hull(body, 'canopy-bridge', steel, 'x', 0, [[-5, 14, 4, 9], [3, 14, 4.8, 11.4], [7.4, 14, 4.6, 10.8]]);
	beam(body, 'windscreen-post', dark, [6.8, 18.3, 0], [24, 5.3, 0], 1.6, 1.9);
	hull(body, 'nose', steel, 'x', 0, [[10, -1, 6, 10.4], [23, -.6, 6, 8.7], [31, -3, 3, 5.7]]);
	hull(body, 'nose-array', recess, 'x', 0, [[26, -3, 3, 4], [31.7, -2.8, 2.2, 4.5]]);
	cylinder(body, 'nose-lens', 1.35, 1.1, glass, 31.6, -2.9, 1.65, 'x');
	hull(body, 'tail-boom', steel, 'x', 0, [[-70, 9, 3.3, 2.5], [-50, 5, 4, 3.5], [-19, 2, 7, 7]]);
	hull(body, 'tail-fin', accent, 'x', 0, [[-74, 26, 5, 1.3], [-68, 15, 15, 1.5], [-57, 7, 4, 2]]);
	hull(body, 'tailplane', dark, 'x', 0, [[-57, 7, .9, 15], [-53, 7, 1.6, 14], [-48, 7, 1, 5]]);
	hull(body, 'tail-band', trim, 'x', 0, [[-48, 5, 4.5, 4], [-44, 4.6, 4.9, 4.6]]);
	for (const side of sides) {
		hull(body, 'door', steel, 'x', side * 9.3, [[-19, -2, 5, 2.5], [-9, -1, 8.5, 4.5], [6, -.5, 7, 3.1], [15, -2, 4, 1.7]]);
		hull(body, 'lower-sill', accent, 'x', side * 10, [[-15, -5.5, 2.6, 4.1], [-3, -6, 3, 4.4], [10, -5, 1.8, 2.8]]);
		beam(body, 'canopy-stanchion', steel, [6.7, 17.5, side * 7.6], [6.5, 4, side * 11.5], 2.2, 3.2);
		const z = side * 11.8;
		cylinder(body, 'turbine', 5.8, 21, dark, -13, 11, z, 'x');
		hull(body, 'engine-cowling', steel, 'x', z, [[-22, 12, 5, 5.6], [-17, 12, 6.6, 7.1], [-6, 12, 5.8, 6.5]]);
		cylinder(body, 'intake-lip', 6.3, 2.8, accent, -4, 11, z, 'x');
		cylinder(body, 'intake', 4.6, 1, recess, -2.5, 11, z, 'x');
		cylinder(body, 'exhaust-collar', 4.7, 5, trim, -24, 11, z, 'x');
		cylinder(body, 'exhaust', 3.9, 1.7, recess, -26.2, 11, z, 'x');
		for (const sign of sides) {
			beam(body, 'splayed-skid-brace', dark, [sign * 8, -5, side * 7], [sign * 12, -23.5, side * 13], 3.4, 3);
			beam(body, 'oleo', trim, [sign * 9.6, -12.4, side * 9.4], [sign * 11, -19, side * 11.55], 3.9, 3.4);
		}
		hull(body, 'runner', dark, 'x', side * 13, [[-25, -24, 1.5, 1.7], [19, -24, 1.5, 1.7]]);
		hull(body, 'skid-tip', steel, 'x', side * 13, [[18, -24, 1.55, 1.65], [27, -20, 1.15, 1.55]]);
	}
	cylinder(body, 'main-rotor-mast', 3, 19, trim, -8, 23, 0);
	cylinder(body, 'mast-bearing', 7, 6, dark, -8, 19, 0);
	cylinder(body, 'swashplate', 6, 3, steel, -8, 25, 0);
	const main = group(body, 'main-rotor'); main.position.set(-8, 33, 0);
	blade(parts, main, 55, 2.4, 0, 6); blade(parts, main, 55, 2.4, Math.PI / 2, 6);
	cylinder(main, 'rotor-hub', 5.5, 4, dark, 0, 0, 0);
	cylinder(main, 'hub-cover', 4.5, 2.4, accent, 0, 2.4, 0);
	const tail = group(body, 'tail-rotor'); tail.position.set(-66, 18, -5);
	cylinder(body, 'tail-rotor-shaft', 2.8, 8.5, dark, -66, 18, -2, 'z');
	hull(tail, 'tail-blade-horizontal', dark, 'x', 0, [[-12, 0, 1.4, .7], [12, 0, 1.4, .7]]);
	hull(tail, 'tail-blade-vertical', trim, 'x', 0, [[-1.4, 0, 12, .6], [1.4, 0, 12, .6]]);
	return { main, tail };
};

const tiltWing = function (parts: VehicleParts, body: Group) {
	const { hull, cylinder, beam, steel, dark, trim, accent, glass, recess } = parts;
	hull(body, 'fuselage', dark, 'x', 0, [[-30, 2, 6, 9], [-12, 3.1, 8.7, 13], [16, 1, 6.3, 9], [31, -2.3, 2.8, 3]]);
	hull(body, 'dorsal-armor', steel, 'x', 0, [[-29, 7, 5, 9], [-17, 9, 7, 14], [-5, 9, 6, 11], [5, 8, 4, 8]]);
	hull(body, 'radiator', recess, 'x', 0, [[-27, 12, 1.7, 6], [-13, 15.7, 1.4, 6], [-8, 15, 1, 5]]);
	for (const x of [-24, -20, -16, -12]) {
		parts.box(body, 'louver', dark, x, 17 + (x + 12) * .21, 0, 1.5, 2, 10).rotation.z = .38;
	}
	hull(body, 'canopy-frame', recess, 'x', 0, [[-4, 9, 5, 9.7], [6, 8, 7.4, 10], [26, .8, 4, 5]]);
	hull(body, 'canopy', glass, 'x', 0, [[0, 11.2, 4.1, 8.1], [6, 10.5, 5.5, 9.2], [23, 3.9, 2.8, 5.2]]);
	hull(body, 'nose-cone', steel, 'x', 0, [[14, -.4, 4, 9.8], [25, 0, 5, 6.7], [34, -2.7, 2.2, 4]]);
	hull(body, 'nose-sensor', dark, 'x', 0, [[30, -.6, 2, 3], [34.5, -2.9, 1.4, 3]]);
	for (const side of sides) {
		hull(body, 'wing', steel, 'z', -6, [[side * 6, 2, 3.7, 17], [side * 19, 3, 2.7, 13], [side * 26.5, 2, 1.9, 6.2]]);
		hull(body, 'wing-shoulder', accent, 'x', side * 14.2, [[-22, 4, 1.2, 3], [-11, 6, 3.7, 4], [2, 5, 2, 3.5]]);
		hull(body, 'chine', steel, 'x', side * 8.7, [[-5, 3, 6, 3.4], [7, 3.7, 5, 4], [24, 1, 2, 1.5]]);
		beam(body, 'windscreen-rib', trim, [5, 15.8, side * 5], [24.3, 6.1, side * 3.2], 1.5, 1.4);
		hull(body, 'pod-pylon', dark, 'x', side * 19, [[-4.5, -1.5, 4, 3.7], [4, -1, 4.5, 3.7], [7, -2, 2.3, 3.4]]);
		cylinder(body, 'tilt-axis', 4.7, 7, dark, -7, 2, side * 24.8, 'z');
		cylinder(body, 'thrust-port', 4.1, 6.2, trim, -29, 2, side * 5.8, 'x');
		cylinder(body, 'exhaust', 3.5, 1.8, recess, -32, 2, side * 5.8, 'x');
		const fin = hull(body, 'tail-fin', accent, 'x', 0, [[-9, 10, 4, 1.4], [-5, 4, 9, 1.8], [8, -.5, 4, 2.3]]);
		fin.position.set(-26, 6, side * 10); fin.rotation.x = side * .55;
		const base = hull(body, 'tail-root', steel, 'x', 0, [[-7, 2, 3.5, 2.2], [0, 1, 5, 2.8], [9, -2, 2.8, 3.1]]);
		base.position.copy(fin.position); base.rotation.copy(fin.rotation);
	}
};

const liftFan = function (parts: VehicleParts, nacelle: Group) {
	// A hollow, bell-mouthed duct with a separate inset liner. Its stators
	// sit under the rotor disc, leaving the spinning tips clear.
	const { dark, steel, accent, recess, cylinder } = parts;
	const duct = function (name: string, material: typeof dark, section: readonly [number, number][]) {
		const profile = section.map(function ([radius, y]) { return new Vector2(radius, y); });
		parts.mesh(nacelle, name, parts.own(new LatheGeometry(profile, 16)), material);
	};
	duct('fan-duct', steel, [[14, -4.4], [17.4, -4.4], [18.8, 1], [18.2, 3.8], [16.6, 5], [14.5, 5], [13.7, 3]]);
	duct('liner', recess, [[13.7, 3], [13.1, 1], [13.1, -2], [14, -4.4]]);
	for (const x of [-10, 10]) parts.box(nacelle, 'stator', dark, x, -2.8, 0, 11, 1.5, 2.7);
	cylinder(nacelle, 'fan-hub', 5, 9, dark, 0, 0, 0);
	cylinder(nacelle, 'hub-cap', 4.3, 2, accent, 0, 4.6, 0);
	cylinder(nacelle, 'fan-nozzle', 4.8, 5, recess, 0, -6, 0);
	const fan = parts.group(nacelle, 'lift-fan');
	for (const angle of [0, Math.PI / 3, Math.PI * 2 / 3]) blade(parts, fan, 12.7, 1.65, angle, 2);
	return fan;
};

const trackedHull = function (parts: VehicleParts, body: Group, turret: Group) {
	const { hull, box, cylinder, steel, dark, accent, trim, recess, glass } = parts;
	hull(body, 'lower-hull', dark, 'x', 0, [[-34, 11, 7, 18], [22, 11, 8, 21], [38, 14, 4, 18]]);
	hull(body, 'sloped-armor', steel, 'x', 0, [[-33, 20, 7, 17], [14, 22, 7, 20], [39, 16, 3, 18]]);
	hull(body, 'front-glacis', accent, 'x', 0, [[20, 24.5, 2.6, 18], [33, 20.5, 2.5, 18], [40, 16.5, 2.5, 17]]);
	hull(body, 'driver-hood', steel, 'x', 0, [[14, 26, 3, 9], [25, 24, 4.5, 9], [34, 22, 1.5, 5]]);
	box(body, 'periscope', recess, 25, 28.3, 0, 3.2, 2.4, 9);
	box(body, 'periscope-rail', trim, 24.5, 29.8, 0, 4.5, 1.2, 11);

	const wheels: Group[] = [];
	for (const side of sides) {
		// The belt wraps the wheels. Keep the backing behind their outer rims
		// so the wheel hubs remain visible when they turn.
		const z = side * 25;
		hull(body, 'track-web', recess, 'x', side * 22.6, [[-39, 11, 6, 3.9], [-31, 10, 9, 4.7], [29, 10, 9, 4.7], [37, 11, 6, 3.9]]);
		box(body, 'lower-belt', recess, -1, 1.5, z, 62, 2.5, 12.4);
		box(body, 'upper-belt', recess, -1, 18, z, 69, 4, 12.5);
		for (const sign of sides) {
			box(body, 'track-return', recess, -1 + sign * 34.5, 9.4, z, 3, 18.5, 12.4).rotation.z = -sign * .42;
		}
		for (let index = 0; index < 11; index++) box(body, 'track-cleat', dark, -31 + index * 6, 1.55, z, 3.6, 3.1, 13.6);
		for (const x of [-29, -14.5, 0, 14.5, 29]) {
			const wheel = parts.group(body, 'road-wheel'); wheel.position.set(x, 10, side * 28); wheels.push(wheel);
			cylinder(wheel, 'wheel-rim', 7, 4.5, dark, 0, 0, 0, 'z');
			cylinder(wheel, 'wheel-hub', 4.7, 1.8, steel, 0, 0, side * 2.5, 'z');
			for (const sign of sides) box(wheel, 'wheel-spoke', dark, sign * 3, 0, side * 3.5, 2, 1.9, .7);
			cylinder(wheel, 'axle', 1.8, 1.1, trim, 0, 0, side * 3.5, 'z');
		}
		hull(body, 'skirt-rail', dark, 'x', z, [[-36, 21, 3, 7.3], [31, 21, 3, 7.5], [38, 17, 3, 7]]);
		for (const x of [-26, -9, 8, 25]) {
			hull(body, 'skirt', x === 25 ? accent : steel, 'x', z, [[x - 8, 21, 5, 8], [x + 4, 20, 6, 8], [x + 8, 21, 4, 7.8]]);
		}
		hull(body, 'lamp-hood', steel, 'x', z, [[30, 20, 4.4, 7], [38.5, 17, 3.4, 7]]);
		box(body, 'headlight-recess', recess, 38.8, 17, z, 1, 4, 9);
		box(body, 'headlight', glass, 39.3, 17, z, .8, 2.2, 6.5);
		box(body, 'engine-grille', recess, -26.5, 27, side * 8, 11, 2.4, 11);
		for (const x of [-30, -27, -24]) box(body, 'louver', dark, x, 28.5, side * 8, 1.5, 1.8, 10).rotation.z = -.26;
		cylinder(body, 'exhaust', 3.7, 6, dark, -33.5, 20, side * 11, 'x');
		cylinder(body, 'exhaust-port', 2.7, 1, recess, -36.4, 20, side * 11, 'x');
	}
	turret.position.set(0, 29, 0);
	cylinder(turret, 'turret-bearing', 17.5, 5, dark, 0, .7, 0);
	hull(turret, 'turret-core', dark, 'x', 0, [[-22, 8, 6.5, 13], [-3, 10, 9, 16], [20, 7, 5, 9]]);
	hull(turret, 'turret-roof', steel, 'x', 0, [[-18, 15, 3, 13], [0, 15, 5, 15], [15, 12, 3, 10]]);
	for (const side of sides) {
		hull(turret, 'cheek-plate', steel, 'x', side * 12, [[-8, 11, 7.5, 6.6], [4, 10, 8, 7], [19, 8, 6, 3.5]]);
		hull(turret, 'bustle', accent, 'x', side * 12.4, [[-24, 10, 5, 4], [-14, 10, 6, 6], [-10, 10, 6, 5.5]]);
	}
	hull(turret, 'mantlet', accent, 'x', 0, [[13, 7, 7, 9], [24, 7, 5.5, 7]]);
	cylinder(turret, 'barrel-guide', 4.7, 13, dark, 29, 7, 0, 'x');
	cylinder(turret, 'elevation-ring', 4.2, 4, steel, 35, 7, 0, 'x');
	cylinder(turret, 'hatch-ring', 6.5, 3, dark, -6, 19, 4);
	cylinder(turret, 'commander-hatch', 5.5, 2, trim, -6, 21, 4);
	hull(turret, 'rangefinder', dark, 'x', -7, [[-5, 20, 3, 3.7], [5, 19.5, 3.5, 4.5]]);
	box(turret, 'optic', glass, 5, 20, -7, .7, 2, 6);
	cylinder(turret, 'aerial-mount', 1.9, 5, dark, -15, 19, -8);
	cylinder(turret, 'radio-aerial', .6, 14, dark, -15, 27, -8);
	return wheels;
};

// Vehicles share the mech view contract and combat weapon geometry. Cosmetic
// motion follows combat time so pausing freezes moving parts.
export const createEnemyVehicle = function (kind: VehicleKind, { entryPlanes, wreck = false }: { entryPlanes?: Plane[] | undefined; wreck?: boolean } = {}) {
	const root = new Group(); root.name = wreck ? `${kind}-wreck-vehicle` : `${kind}-vehicle`;
	const anatomy = new Group(); anatomy.name = 'anatomy'; root.add(anatomy);
	const colors = { helicopter: '#8b7054', vtol: '#736578', tank: '#77745b' };
	const parts = createShipParts(colors[kind], '#c48b56');
	parts.trim.color.set('#c3b6a0');
	parts.glass.color.set('#ffae7e'); parts.glass.emissive.copy(parts.glass.color);
	if (entryPlanes) for (const material of [parts.solid, parts.glass]) {
		material.clippingPlanes = entryPlanes; material.clipShadows = true;
	}
	const { group, cylinder, steel, dark, trim, accent, recess } = parts;
	const hull = group(anatomy, 'hull');
	const turret = group(anatomy, 'turret');
	const muzzles: Object3D[] = []; const vents: Object3D[] = [];
	const rotors: { part: Group; axis: 'y' | 'z'; rate: number }[] = [];
	const nacelles: Group[] = []; const wheels: Group[] = [];
	const recoilSleeves: Group[] = [];
	const anchor = function (parent: Object3D, name: string, x: number, y: number, z: number) {
		const value = new Object3D(); value.name = name; value.position.set(x, y, z); parent.add(value); return value;
	};
	const barrel = function (slide: Group, breech: number, exit: number, y: number, radius: number) {
		const length = exit - breech - 3;
		cylinder(slide, 'cannon-barrel', radius, length, dark, breech + length / 2, y, 0, 'x');
		const sleeve = group(slide, 'recoil-sleeve'); recoilSleeves.push(sleeve);
		cylinder(sleeve, 'barrel-sleeve', radius * 1.5, length * .48, steel, breech + length * .26, y, 0, 'x');
		cylinder(slide, 'muzzle-brake', radius * 1.6, 5, trim, exit - 4, y, 0, 'x');
		parts.aperture(slide, 'cannon-aperture', exit - 1.4, y, 0, radius * .8, .7);
		muzzles.push(anchor(slide, 'weapon-muzzle', exit, y, 0));
	};
	if (kind === 'helicopter') {
		const { main, tail } = gunship(parts, hull);
		rotors.push({ part: main, axis: 'y', rate: 31 }, { part: tail, axis: 'z', rate: 43 });
		turret.position.set(15, -12, 0);
		cylinder(turret, 'chin-gun-bearing', 5.3, 11, dark, 0, 1, 0);
		const slide = group(turret, 'weapon-slide');
		parts.hull(slide, 'receiver', steel, 'x', 0, [[-5, -4, 3, 3], [1, -4, 4.8, 5.4], [9, -4, 3, 4]]);
		cylinder(slide, 'pivot', 2.6, 11, trim, 1, -4, 0, 'z');
		barrel(slide, 6, 29, -4, 1.5);
	} else if (kind === 'vtol') {
		tiltWing(parts, hull);
		for (const side of sides) {
			const nacelle = group(hull, 'tilt-nacelle'); nacelle.position.set(-7, 2, side * 43); nacelles.push(nacelle);
			rotors.push({ part: liftFan(parts, nacelle), axis: 'y', rate: side * 37 });
			vents.push(anchor(nacelle, 'engine-exhaust', 0, -9, 0));
			const pod = group(turret, side === -1 ? 'left-missile-pod' : 'right-missile-pod'); pod.position.set(3, -8, side * 19);
			parts.hull(pod, 'pod-shell', dark, 'x', 0, [[-11, 1.8, 3.3, 4], [4, 1.2, 4.5, 5.8], [14, 0, 5.8, 5.8]]);
			parts.hull(pod, 'pod-armor', steel, 'x', 0, [[-10, 1.8, 3.6, 4.6], [0, 1.9, 4.4, 6.4], [7, .6, 5.6, 6.3]]);
			parts.hull(pod, 'pod-band', accent, 'x', 0, [[8, .6, 5.7, 6.3], [11, .3, 6, 6.3]]);
			const muzzle = anchor(pod, 'weapon-muzzle', 15, 0, 0);
			for (const row of sides) for (const column of sides) {
				cylinder(pod, 'tube-liner', 2.5, 1.25, trim, 13.85, row * 2.8, column * 2.8, 'x');
				cylinder(pod, 'missile-tube', 1.9, .9, recess, 14.35, row * 2.8, column * 2.8, 'x');
				anchor(muzzle, 'rocket-tube', 0, row * 2.8, column * 2.8);
			}
			muzzles.push(muzzle);
		}
	} else {
		wheels.push(...trackedHull(parts, hull, turret));
		const slide = group(turret, 'weapon-slide');
		barrel(slide, 33, 57, 7, 2.3);
	}
	anatomy.position.y = VEHICLE_ALTITUDE[kind];
	anatomy.scale.setScalar(VEHICLE_SCALE[kind]);
	const assemblies = muzzles.map(function (muzzle) {
		const part = muzzle.parent; if (!(part instanceof Group)) throw new Error('Vehicle muzzle must belong to an articulated assembly');
		return { part, muzzle };
	});
	// Live gimbals are stabilized outside the anatomy. For a wreck, keep the
	// weapons mounted to the physical hull so they tumble with it.
	const poseWeapons = wreck ? undefined : articulateWeapons(root, assemblies, getEnemyWeaponRig(kind));
	const responseRig = createMechResponseRig(root, kind === 'tank' ? turret : anatomy, assemblies.map(function (assembly) { return assembly.part; }), true);
	parts.batch(root);
	finishMiniature(root, 'armor');
	const bounds: { part: Object3D; corners: Vector3[] }[] = [];
	root.traverse(function (object) {
		if (!(object instanceof Mesh)) return;
		object.geometry.computeBoundingBox();
		const local: Box3 | null = object.geometry.boundingBox;
		if (!local) return;
		// Bound the whole rotor sweep in its mount's coordinates. The label
		// follows the banking hull or tilting nacelle without chasing the blades.
		const rotor = rotors.find(function (entry) { return entry.part === object.parent; });
		const box = rotor ? local.clone() : local;
		const part = rotor?.part.parent ?? object;
		if (rotor) {
			const across = rotor.axis === 'y' ? 'z' : 'y';
			const positions = object.geometry.getAttribute('position');
			const point = new Vector3();
			let radius = 0;
			for (let i = 0; i < positions.count; i++) {
				point.fromBufferAttribute(positions, i);
				radius = Math.max(radius, Math.hypot(point.x, point[across]));
			}
			box.min.x = box.min[across] = -radius;
			box.max.x = box.max[across] = radius;
			box.translate(rotor.part.position);
		}
		const corners: Vector3[] = [];
		for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) {
			for (const z of [box.min.z, box.max.z]) corners.push(new Vector3(x, y, z));
		}
		bounds.push({ part, corners });
	});
	const muzzlePositions = muzzles.map(function () { return new Vector3(); });
	const rocketTubes = muzzles.map(function (muzzle) { return muzzle.children.filter(function (child) { return child.name === 'rocket-tube'; }); });
	const rocketPositions = rocketTubes.map(function (tubes) { return tubes.map(function () { return new Vector3(); }); });
	const exhaust = new Vector3(); const vertex = new Vector3(); const up = new Vector3(0, 1, 0);
	const suspension = new Quaternion();
	const inverseRoot = new Matrix4(); const relative = new Matrix4();
	const turretPosition = turret.position.clone(); let labelHeight = 0; let disposed = false;
	const scorch = new Color('#766a60'), glassColor = parts.glass.color.clone(), deadGlass = new Color('#302b2b');
	let previousPose: { time: number; x: number; y: number } | undefined; let wheelPhase = 0;
	return {
		root,
		get muzzles(): readonly Vector3[] { return muzzlePositions; },
		get rocketMuzzles(): readonly (readonly Vector3[])[] { return rocketPositions; },
		get exhaust(): Vector3 | undefined { return vents.length > 0 ? exhaust : undefined; },
		get labelHeight(): number { return labelHeight; },
		pose: function (gait: WalkerGait, heading: number, feedback?: MechFeedback) {
			responseRig.restore();
			const time = feedback?.time ?? 0;
			const flying = kind !== 'tank';
			anatomy.position.y = VEHICLE_ALTITUDE[kind] + (flying ? Math.sin(time * 2.4) * 2.8 : 0);
			hull.rotation.set(gait.body.flightBank ?? 0, -gait.body.angle, 0, 'YXZ');
			if (!flying) {
				const normal = groundNormal(feedback?.terrain, gait.body);
				hull.quaternion.premultiply(suspension.setFromUnitVectors(up, vertex.set(normal.x, normal.elevation, normal.y)));
			}
			turret.rotation.y = -heading;
			turret.position.copy(turretPosition);
			if (kind === 'helicopter') turret.position.applyQuaternion(hull.quaternion);
			poseWeapons?.(gait.body, heading, feedback?.target);
			for (const rotor of rotors) rotor.part.rotation[rotor.axis] = time * rotor.rate;
			for (const nacelle of nacelles) nacelle.rotation.z = -0.15 + Math.sin(time * 0.8) * 0.045;
			if (kind === 'tank' && previousPose && time > previousPose.time) {
				const dx = gait.body.x - previousPose.x; const dy = gait.body.y - previousPose.y;
				const direction = Math.sign(dx * Math.cos(gait.body.angle) + dy * Math.sin(gait.body.angle));
				wheelPhase -= Math.min(80, Math.hypot(dx, dy)) * direction / (7 * VEHICLE_SCALE[kind]);
			} else if (previousPose && time < previousPose.time) wheelPhase = 0;
			previousPose = { time, x: gait.body.x, y: gait.body.y };
			for (const wheel of wheels) wheel.rotation.z = wheelPhase;
			for (const sleeve of recoilSleeves) sleeve.position.x = -(feedback?.recoil ?? 0) * (kind === 'tank' ? 6 : 2);
			parts.solid.emissive.set('#ffae73'); parts.solid.emissiveIntensity = Math.max(feedback?.hit ?? 0, feedback?.response?.flash ?? 0) * 0.8;
			root.updateMatrixWorld(true); inverseRoot.copy(root.matrixWorld).invert();
			for (const [index, muzzle] of muzzles.entries()) muzzlePositions[index]?.setFromMatrixPosition(muzzle.matrixWorld).applyMatrix4(inverseRoot);
			for (const [slot, tubes] of rocketTubes.entries()) for (const [index, tube] of tubes.entries()) rocketPositions[slot]?.[index]?.setFromMatrixPosition(tube.matrixWorld).applyMatrix4(inverseRoot);
			exhaust.set(0, 0, 0);
			for (const vent of vents) exhaust.add(vertex.setFromMatrixPosition(vent.matrixWorld).applyMatrix4(inverseRoot));
			if (vents.length > 0) exhaust.divideScalar(vents.length);
			responseRig.apply(feedback?.response);
			labelHeight = 0;
			for (const bound of bounds) {
				relative.multiplyMatrices(inverseRoot, bound.part.matrixWorld);
				for (const corner of bound.corners) { vertex.copy(corner).applyMatrix4(relative); labelHeight = Math.max(labelHeight, vertex.y - (vertex.x + vertex.z) * 0.5); }
			}
		},
		// Wreck views are separate from active, aimable vehicles. Transform the
		// whole anatomy so attached guns and pods follow the crash with the hull.
		poseWreck: function (defeat: VehicleDefeat, pose: VehicleWreckPose, aim: number, terrain?: FieldTerrain) {
			root.position.set(pose.x, pose.elevation, pose.y);
			anatomy.position.y = 0;
			anatomy.rotation.set(pose.roll, -pose.heading, pose.pitch, 'YXZ');
			const normal = groundNormal(terrain, pose);
			anatomy.quaternion.premultiply(suspension.setFromUnitVectors(up, vertex.set(normal.x * pose.grounded, normal.elevation, normal.y * pose.grounded).normalize()));
			const traverse = aim - defeat.hullAngle;
			turret.rotation.y = kind === 'vtol' ? 0 : -Math.atan2(Math.sin(traverse), Math.cos(traverse)) + pose.damage * .22 * defeat.spin;
			turret.rotation.z = kind === 'tank' ? -pose.damage * .18 : 0;
			for (const rotor of rotors) {
				const coast = -Math.expm1(-3.6 * pose.age) / 3.6;
				rotor.part.rotation[rotor.axis] = (defeat.defeatedAt + coast) * rotor.rate;
				rotor.part.rotation.x = pose.damage * .45 * defeat.spin;
				if (kind === 'helicopter') rotor.part.scale.set(1 - .31 * pose.damage, 1, 1 - .22 * pose.damage);
			}
			for (const [index, nacelle] of nacelles.entries()) nacelle.rotation.z = -.15 - .8 * pose.damage * (index === 0 ? 1 : -.65);
			parts.solid.color.set('#ffffff').lerp(scorch, pose.damage);
			parts.solid.emissive.set('#7b3011');
			parts.solid.emissiveIntensity = pose.age < VEHICLE_FIRE_SECONDS ? pose.damage * (.09 + .06 * Math.sin(pose.age * 13)) : 0;
			parts.glass.color.copy(glassColor).lerp(deadGlass, pose.damage);
			parts.glass.emissiveIntensity = .7 * (1 - pose.damage);
		},
		dispose: function () { if (disposed) return; disposed = true; parts.dispose(); root.removeFromParent(); root.clear(); },
	};
};
