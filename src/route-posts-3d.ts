import { CircleGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, Sphere, Vector3 } from 'three';
import type { FieldTerrain } from './field-terrain';
import { createShipParts } from './launch-ship-parts';
import { finishMiniature, miniatureContactShadow } from './painted-miniature';
import { getRoutePostProfile, type RoutePost } from './route-posts';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';

type Place = (object: Object3D, terrain: FieldTerrain | undefined, at: Point, lift?: number, yaw?: number) => void;

// As on the transports, bake pigment into the vertices of each rigid assembly.
// Every checkpoint in the field shares the same castings and materials.
const castings = function () {
	const parts = createShipParts('#778157', '#db493a');
	const { box, beam, cylinder, group, steel, dark, recess, trim, accent, glass } = parts;
	glass.color.set('#ffdb8c'); glass.emissive.set('#ffac45');
	const template = new Group();
	const nest = group(template, 'barricades'), gun = group(template, 'belt-fed-gun');
	cylinder(nest, 'octagonal-footing', 23, 4, dark, 0, 0, 0);
	cylinder(nest, 'gun-pedestal', 10, 15, steel, 0, 9, 0);
	cylinder(nest, 'traverse-ring', 12, 3, recess, 0, 17, 0);
	for (let i = -2; i <= 2; i++) {
		const angle = i * Math.PI / 4;
		const x = Math.cos(angle) * 20, z = Math.sin(angle) * 20;
		box(nest, 'blast-shield', trim, x, 7, z, 6, 14, 15).rotation.y = -angle;
		box(nest, 'painted-lip', accent, x, 14, z, 6.4, 3, 15).rotation.y = -angle;
	}
	box(gun, 'receiver', dark, -3, 0, 0, 17, 9, 13);
	box(gun, 'gun-shield', steel, 3, 0, 0, 5, 13, 21).rotation.z = .16;
	cylinder(gun, 'barrel', 1.6, 18, recess, 13, 0, 0, 'x');
	cylinder(gun, 'cooling-jacket', 2.6, 8, trim, 10, 0, 0, 'x');
	cylinder(gun, 'ammo-drum', 5, 5, accent, -5, 0, 8, 'z');
	cylinder(gun, 'lamp-hood', 3.6, 6, dark, 4, 3, -7, 'x');
	cylinder(gun, 'spotlight', 2.8, 1, glass, 7, 3, -7, 'x');

	const truck = group(template, 'patrol-vehicle');
	box(truck, 'frame', dark, 0, 6, 0, 38, 5, 16);
	box(truck, 'flatbed', steel, -10, 9, 0, 18, 3, 20);
	box(truck, 'hood', steel, 13, 10, 0, 12, 5, 19);
	box(truck, 'grille', recess, 19, 9, 0, 1, 4, 11);
	box(truck, 'cab', dark, 4, 12, 0, 12, 7, 18).rotation.z = .18;
	box(truck, 'roof', steel, 3, 16, 0, 13, 2, 20);
	box(truck, 'identification-stripe', accent, 14, 12.6, 0, 5, .6, 19);
	for (const side of [-1, 1]) {
		box(truck, 'sideboard', steel, -10, 12, side * 9, 18, 5, 2);
		box(truck, 'headlight', glass, 19, 10, side * 7.5, 1, 3, 3);
		for (const x of [-12, 12]) {
			cylinder(truck, 'tire', 5, 5, recess, x, 5, side * 9, 'z');
			cylinder(truck, 'hub', 2.7, 1, steel, x, 5, side * 11.5, 'z');
		}
	}

	const parked = truck.clone();
	parked.name = 'cargo-truck'; template.add(parked);
	box(parked, 'canvas', trim, -10, 16, 0, 18, 13, 19);
	for (const x of [-16, -5]) box(parked, 'strap', dark, x, 16, 0, 1.8, 14, 20);

	const crates = group(template, 'supply-stack');
	box(crates, 'pallet', dark, 0, 2, 0, 34, 4, 26);
	for (const [x, y] of [[-8, 9], [8, 9], [2, 19]] as const) {
		box(crates, 'case', steel, x, y, 0, 15, 10, 23);
		for (const z of [-7, 7]) box(crates, 'tie-down', trim, x, y, z, 16, 11, 2);
	}
	const cistern = group(template, 'diesel-bowser');
	cylinder(cistern, 'tank', 13, 38, accent, 0, 16, 0, 'x');
	for (const x of [-13, 13]) {
		cylinder(cistern, 'band', 13.5, 4, trim, x, 16, 0, 'x');
		box(cistern, 'cradle', dark, x, 3, 0, 6, 7, 26);
	}
	cylinder(cistern, 'cap', 5, 4, dark, 0, 29, 0);

	const tower = group(template, 'guard-tower');
	for (const z of [-10, 10]) for (const x of [-10, 10]) {
		box(tower, 'leg', dark, x, 23, z, 3, 50, 3);
		beam(tower, 'brace', steel, [x, 5, z], [-x, 43, z], 2, 2);
	}
	box(tower, 'platform', dark, 0, 46, 0, 32, 5, 32);
	box(tower, 'blind', steel, 0, 52, 0, 26, 8, 26);
	box(tower, 'windows', glass, 0, 59, 0, 23, 6, 23);
	box(tower, 'canopy', dark, 0, 65, 0, 33, 4, 33);

	const aerial = group(template, 'field-antenna');
	box(aerial, 'transceiver', dark, 0, 7, 0, 21, 14, 18);
	cylinder(aerial, 'pole', 2, 29, trim, 0, 28, 0);
	for (const side of [-1, 1]) box(aerial, 'panel', steel, side * 5, 33, 0, 5, 16, 9);

	const radio = group(template, 'signal-mast');
	box(radio, 'equipment-hut', steel, 0, 8, 0, 28, 18, 25);
	box(radio, 'striped-roof', accent, 0, 17, 0, 30, 3, 27);
	for (const side of [-1, 1]) {
		box(radio, 'shutters', dark, 0, 8, side * 12.5, 16, 10, 1);
		for (const corner of [-1, 1]) {
			beam(radio, 'guy', trim, [corner * 13, 18, side * 12], [0, 40, 0], 1.6, 1.6);
		}
	}
	for (let i = 0; i < 6; i++) cylinder(radio, 'mast', i < 3 ? 4 : 2, 7, i % 2 ? accent : trim, 0, 21 + i * 7, 0);
	// An oversized pale dish and red mast stand apart from the short gun pits.
	const dish = parts.own(new CylinderGeometry(13, 4, 6, 12));
	parts.mesh(radio, 'dish', dish, trim, 6, 45, 0).rotation.z = -.92;
	beam(radio, 'feed-arm', dark, [6, 45, 0], [17, 53, 0], 2, 2);
	cylinder(radio, 'receiver', 3, 4, accent, 17, 53, 0, 'x');
	const beacon = group(template, 'transmit-lamp');
	cylinder(beacon, 'lamp', 4, 5, glass, 0, 0, 0);

	const fuel = group(template, 'fuel-pallet');
	box(fuel, 'platform', dark, 0, 1, 0, 38, 4, 38);
	for (const x of [-9, 9]) for (const z of [-9, 9]) {
		cylinder(fuel, 'fuel-drum', 8.5, 26, accent, x, 16, z);
		cylinder(fuel, 'warning-band', 8.7, 5, trim, x, 17, z);
		for (const y of [5, 28.2]) cylinder(fuel, 'hoop', 9, 2, dark, x, y, z);
		cylinder(fuel, 'filler-cap', 2.5, 2, trim, x + 3, 30, z);
	}

	const infantry = group(template, 'rifleman'), leg = group(template, 'boot');
	box(leg, 'fatigues', steel, 0, -3, 0, 2, 5.8, 2);
	box(leg, 'boot', recess, .5, -5.5, 0, 3, 2, 2.2);
	box(infantry, 'vest', dark, 0, 9, 0, 4, 6, 5);
	box(infantry, 'pack', steel, -2, 9, 0, 2, 5, 4);
	cylinder(infantry, 'visor', 2.2, 3, recess, .6, 13, 0);
	cylinder(infantry, 'helmet', 2.8, 2.6, trim, .2, 14.6, 0);
	for (const side of [-1, 1]) {
		box(infantry, 'sleeve', steel, 1.6, 10, side * 2.7, 5, 2, 2);
		box(infantry, 'shoulder', accent, 0, 10.7, side * 2.7, 2.8, 2.5, 2.6);
	}
	box(infantry, 'rifle', recess, 4.8, 10, 1, 7, 1.5, 1.5);

	const rubble = group(template, 'blackened-debris');
	cylinder(rubble, 'scorch', 20, 2, recess, 0, .3, 0);
	box(rubble, 'twisted-frame', dark, -4, 3, 3, 28, 4, 12).rotation.z = -.2;
	box(rubble, 'wreckage', recess, 6, 4, -6, 15, 6, 10).rotation.y = .52;
	cylinder(rubble, 'broken-pipe', 2, 17, dark, -3, 4, -8, 'x').rotation.z += .5;
	parts.batch(template);
	finishMiniature(template, 'armor');
	return { nest, gun, truck, radio, beacon, fuel, infantry, leg, rubble, parked, crates, cistern, tower, aerial, dispose: parts.dispose };
};

// The three riflemen share one contact. They spread within its footprint when
// pressed, then break formation and leave the position when defeated.
const rifleTeam = function (root: Group, post: RoutePost, parts: ReturnType<typeof castings>, flash: Mesh) {
	const batch = function (source: Group, count: number) {
		const shape = source.children[0];
		if (!(shape instanceof Mesh)) throw new Error('Missing rifle team casting');
		const bodies = new InstancedMesh(shape.geometry, shape.material, count);
		bodies.castShadow = bodies.receiveShadow = true;
		bodies.boundingSphere = new Sphere(new Vector3(0, 8, 0), 60);
		root.add(bodies);
		return bodies;
	};
	const team = batch(parts.infantry, 3), boots = batch(parts.leg, 6);
	const body = new Object3D(), leg = new Object3D();
	const { gun } = getRoutePostProfile('infantry');
	root.add(flash);
	const pose = function (time: number, terrain: FieldTerrain | undefined) {
		const flight = post.destroyedAt === undefined ? 0 : Math.max(0, time - post.destroyedAt);
		if (flight >= .85) { root.visible = false; return; }
		root.position.set(post.x, groundHeight(terrain, post), post.y);
		const stride = post.hp <= 0 ? 1 : Math.sin(post.scatter * Math.PI);
		for (let i = 0; i < 3; i++) {
			const side = i - 1;
			const retreat = post.facing + Math.PI + side * 1.24;
			const spread = (side ? 13 + post.scatter * 7 : Math.max(0, post.scatter - .5) * 22) + flight * 30;
			const x = Math.cos(retreat) * spread, z = Math.sin(retreat) * spread;
			const floor = groundHeight(terrain, { x: post.x + x, y: post.y + z }) - root.position.y;
			const step = Math.sin(time * 19 + i * 2) * stride;
			body.position.set(x, floor + Math.abs(step) * .7, z);
			body.rotation.y = -(post.hp <= 0 || post.scatter > .5 ? retreat : post.angle);
			body.scale.setScalar(Math.min(1, (.85 - flight) * 6));
			body.updateMatrix();
			team.setMatrixAt(i, body.matrix);
			for (const sign of [-1, 1]) {
				leg.position.set(0, 6.5, sign * 1.3);
				leg.rotation.z = sign * (.21 + step * .62);
				leg.updateMatrix();
				boots.setMatrixAt(i * 2 + Number(sign > 0), leg.matrix.premultiply(body.matrix));
			}
			if (side === 0) {
				flash.position.set(gun.reach, gun.height, 1).applyMatrix4(body.matrix);
				flash.rotation.y = body.rotation.y;
			}
		}
		team.instanceMatrix.needsUpdate = boots.instanceMatrix.needsUpdate = true;
	};
	return { pose, dispose: function () { team.dispose(); boots.dispose(); } };
};

export const createRoutePostViews = function (posts: readonly RoutePost[], place: Place) {
	const root = new Group(); root.name = 'roadside-defenses';
	const parts = castings();
	const flare = new IcosahedronGeometry(1), light = new MeshBasicMaterial({ color: '#ffe68c' });
	const disc = new CircleGeometry(1, 20).rotateX(-Math.PI / 2), shade = miniatureContactShadow();
	const views = posts.map(function (post) {
		const model = new Group(); model.name = `route-${post.kind}`; root.add(model);
		const { radius, gun, height } = getRoutePostProfile(post.kind);
		const flash = new Mesh(flare, light);
		const team = post.kind === 'infantry' ? rifleTeam(model, post, parts, flash) : undefined;
		const base = team ? undefined : parts[post.kind].clone();
		const debris = team ? undefined : parts.rubble.clone();
		const turret = post.kind === 'truck' || post.kind === 'nest' ? parts.gun.clone() : undefined;
		const beacon = post.kind === 'radio' ? parts.beacon.clone() : undefined;
		if (base && debris) {
			const shadow = new Mesh(disc, shade);
			shadow.scale.setScalar(radius * 1.6); shadow.position.y = .25;
			model.add(shadow, base, debris);
		}
		if (turret && gun) {
			const barrel = getRoutePostProfile('nest').gun.reach;
			turret.position.y = gun.height;
			turret.scale.setScalar(gun.reach / barrel);
			turret.add(flash); flash.position.x = barrel + 3;
			model.add(turret);
		}
		if (beacon) { beacon.position.y = height - 2; model.add(beacon); }
		const update = function (time: number, terrain: FieldTerrain | undefined, visible: (point: Point) => boolean) {
			model.visible = visible(post);
			if (!model.visible) return;
			const alive = post.hp > 0;
			flash.visible = alive && post.flash > 0;
			if (flash.visible) flash.scale.set(7, 3.4, 3.4).multiplyScalar((team ? .6 : 1) * Math.sqrt(post.flash / .12));
			if (team) { team.pose(time, terrain); return; }
			place(model, terrain, post, 0, -post.facing);
			if (base && debris) { base.visible = alive; debris.visible = !alive; }
			if (turret) {
				turret.visible = alive;
				turret.rotation.y = post.facing - post.angle;
			}
			if (beacon) {
				beacon.visible = alive && post.alarm < 1;
				beacon.scale.setScalar(post.alarm > 0 ? 1.35 + .65 * Math.sin(time * 22) : .85);
			}
		};
		return { update, dispose: team?.dispose };
	});
	return {
		root,
		update: function (time: number, terrain: FieldTerrain | undefined, visible: (point: Point) => boolean) {
			for (const view of views) view.update(time, terrain, visible);
		},
		dispose: function () {
			root.removeFromParent();
			for (const view of views) view.dispose?.();
			parts.dispose(); flare.dispose(); light.dispose(); disc.dispose(); shade.dispose();
		},
	};
};
