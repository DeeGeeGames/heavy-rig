import { expect, test } from 'bun:test';
import { AnimationClip, Mesh, Quaternion, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { prepareAuthoredMaul, authoredMuzzleError } from '../src/authored-mech';
import { createGait } from '../src/gait';
import type { AuthoredPoseContext } from '../src/authored-pose';
import { soleContacts } from './sole-contacts';

test('Maul keeps forward-bending knees and firing alignment while its upright torso sways through a run', async function () {
	// This regression evaluates geometry and transforms; browser QA covers images.
	const source = await new GLTFLoader().register(function () {
		return { name: 'HEADLESS_MAUL', loadTexture: async function () { return new Texture(); } };
	}).parseAsync(await Bun.file(new URL('../public/assets/mechs/maul/pixel.glb', import.meta.url)).arrayBuffer(), '');
	const animations = ['walk', 'run', 'backward'].map(function (name) {
		const clip = new AnimationClip(name, 1, []);
		clip.userData['nominalForwardSpeed'] = name === 'run' ? 0.5 : name === 'backward' ? -0.1 : 0.1;
		return clip;
	});
	const factory = prepareAuthoredMaul({ scene: source.scene, animations });
	const uninstall = factory.install();
	const model = factory.create();
	const torso = model.root.getObjectByName('rig_torso');
	const hull = model.root.getObjectByName('authored-hull-heading');
	if (!torso || !hull) throw new Error('Missing Maul torso or hull');
	let context: AuthoredPoseContext | undefined;
	let body = { x: 0, y: 0, angle: 0 };
	let time = 0; let previousHullYaw = 0;
	let runSwayLeft = Infinity; let runSwayRight = -Infinity;
	const vertical = new Vector3(0, 1, 0);
	const quaternion = new Quaternion();
	const legs = ['left', 'right'].map(function (side) {
		const hip = model.root.getObjectByName(`rig_leg_${side}_thigh`);
		const knee = model.root.getObjectByName(`rig_leg_${side}_shin`);
		const ankle = model.root.getObjectByName(`rig_leg_${side}_foot`);
		if (!hip || !knee || !ankle) throw new Error('Missing Maul leg joints');
		return { hip, knee, ankle, toe: soleContacts(ankle).toe, previous: new Vector3(), previousWorldToe: new Vector3() };
	});
	try {
		for (const speed of [30, 82, 0, -40]) for (let frame = 0; frame < 120; frame++) {
			const dt = 1 / 60;
			body = { x: body.x + Math.cos(body.angle) * speed * dt, y: body.y + Math.sin(body.angle) * speed * dt, angle: body.angle + dt * 0.2 };
			time += dt;
			const previousGait = context?.gait;
			context = factory.advancePose(context, body, time);
			const gait = createGait(body);
			const heading = body.angle + Math.sin(time) * 1.2;
			model.pose(gait, heading, { recoil: 0, hit: 0, heat: 0, time, authoredPose: context });
			const up = new Vector3(0, 1, 0).applyQuaternion(torso.getWorldQuaternion(quaternion));
			expect(up.distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-10);
			expect(authoredMuzzleError(model, factory.weaponRigs, gait, heading, undefined, context, 'maul')).toBeLessThan(1e-8);
			if (speed === 82 && context.gait?.running) {
				const lateral = hull.worldToLocal(torso.getWorldPosition(new Vector3())).z;
				runSwayLeft = Math.min(runSwayLeft, lateral); runSwayRight = Math.max(runSwayRight, lateral);
			}
			const forward = new Vector3(1, 0, 0).transformDirection(hull.matrixWorld);
			for (const [index, leg] of legs.entries()) {
				const hip = leg.hip.getWorldPosition(new Vector3());
				const knee = leg.knee.getWorldPosition(new Vector3());
				const ankle = leg.ankle.getWorldPosition(new Vector3());
				const axis = ankle.clone().sub(hip).normalize();
				const bend = knee.clone().sub(hip);
				bend.addScaledVector(axis, -bend.dot(axis));
				expect(bend.dot(forward)).toBeGreaterThan(0);
				if (frame > 20) {
					// A sector change carries the hip and knee around the hull's vertical axis.
					const carried = leg.previous.clone().applyAxisAngle(vertical, hull.rotation.y - previousHullYaw);
					expect(knee.distanceTo(leg.previous)).toBeLessThan(6 + carried.distanceTo(leg.previous));
				}
				leg.previous.copy(knee);
				const contact = context.gait?.feet[index]; const prior = previousGait?.feet[index];
				if (!contact) throw new Error('Missing Maul foot contact');
				// The model stays at the origin in this test. Restore its world translation.
				const toe = leg.ankle.localToWorld(leg.toe.clone());
				toe.x += body.x; toe.z += body.y;
				if (prior?.lift === 0 && contact.lift === 0 && prior.x === contact.x && prior.y === contact.y) {
					expect(toe.distanceTo(leg.previousWorldToe)).toBeLessThan(1e-6);
				}
				leg.previousWorldToe.copy(toe);
			}
			previousHullYaw = hull.rotation.y;
		}
		expect(runSwayLeft).toBeLessThan(-0.25);
		expect(runSwayRight).toBeGreaterThan(0.25);
	} finally {
		model.dispose(); uninstall(); factory.dispose();
		source.scene.traverse(function (node) {
			if (!(node instanceof Mesh)) return;
			node.geometry.dispose();
			for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
				for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
				material.dispose();
			}
		});
	}
});
