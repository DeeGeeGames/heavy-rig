import { CircleGeometry, Group, IcosahedronGeometry, InstancedMesh, Mesh, MeshBasicMaterial, Object3D, Sphere, Vector3 } from 'three';
import type { FieldTerrain } from './field-terrain';
import { createRoutePostModels } from './route-post-models';
import { miniatureContactShadow } from './painted-miniature';
import { getRoutePostProfile, type RoutePost } from './route-posts';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';

type Place = (object: Object3D, terrain: FieldTerrain | undefined, at: Point, lift?: number, yaw?: number) => void;

// The three riflemen share one contact. They spread within its footprint when
// pressed, then break formation and leave the position when defeated.
const rifleTeam = function (root: Group, post: RoutePost, parts: ReturnType<typeof createRoutePostModels>, flash: Mesh) {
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
			body.position.set(x, floor + Math.abs(step) * .1, z);
			body.rotation.y = -(post.hp <= 0 || post.scatter > .5 ? retreat : post.angle);
			body.scale.setScalar(Math.min(1, (.85 - flight) * 6));
			body.updateMatrix();
			team.setMatrixAt(i, body.matrix);
			for (const sign of [-1, 1]) {
				leg.position.set(0, 6.5, sign * 1.3);
				leg.rotation.z = sign * (.38 * step - .21 * (1 - stride));
				leg.updateMatrix();
				boots.setMatrixAt(i * 2 + Number(sign > 0), leg.matrix.premultiply(body.matrix));
			}
			if (side === 0) {
				flash.position.set(gun.reach, gun.height, 0).applyMatrix4(body.matrix);
				flash.rotation.y = body.rotation.y;
			}
		}
		team.instanceMatrix.needsUpdate = boots.instanceMatrix.needsUpdate = true;
	};
	return { pose, dispose: function () { team.dispose(); boots.dispose(); } };
};

export const createRoutePostViews = function (posts: readonly RoutePost[], place: Place) {
	const root = new Group(); root.name = 'roadside-defenses';
	const parts = createRoutePostModels(posts);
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
