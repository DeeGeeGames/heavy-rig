import { expect, test } from 'bun:test';
import { Box3, Mesh, Object3D, Quaternion, Texture, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { authoredMuzzleError, prepareAuthoredKestrel } from '../src/authored-mech';
import { createGait } from '../src/gait';
import { FRAME_RIGS } from '../src/frame-rig';
import { getFrame } from '../src/frames';
import { coolingStep, createState, movementStep, type Controls } from '../src/simulation';
import { createMech } from '../src/mech-3d';
import { getPlayerMuzzle, getPlayerWeaponRig } from '../src/weapon-rig';
import type { FieldTerrain } from '../src/field-terrain';
import { groundHeight } from '../src/terrain-elevation';

test('Kestrel turns its pelvis and torso independently while preserving foot plants and firing origins', async function () {
	const loader = new GLTFLoader().register(function () { return { name: 'HEADLESS_KESTREL', loadTexture: async function () { return new Texture(); } }; });
	const asset = await loader.parseAsync(await Bun.file(new URL('../public/assets/mechs/kestrel/game-ready.glb', import.meta.url)).arrayBuffer(), '');
	const procedural = createMech(undefined, false, 'kestrel');
	procedural.pose(createGait({ x: 0, y: 0, angle: 0 }, getFrame('kestrel').size, FRAME_RIGS.kestrel), 0);
	const expectedHeight = new Box3().setFromObject(procedural.root).getSize(new Vector3()).y; procedural.dispose();
	const factory = prepareAuthoredKestrel(asset); expect(factory.height).toBeCloseTo(expectedHeight, 6); const remove = factory.install(); const model = createMech(undefined, false, 'kestrel');
	const named = function (name: string): Object3D { const node = model.root.getObjectByName(name); if (!node) throw new Error(`Missing ${name}`); return node; };
	const pelvis = named('rig_pelvis'); const torso = named('rig_torso'); const forward = new Vector3();
	const sides = ['left', 'right'];
	const feet = sides.map(function (side) { return named(`rig_leg_${side}_foot`); });
	const hips = sides.map(function (side) { return named(`rig_leg_${side}_thigh`); });
	const footVertices = feet.map(function (foot) {
		const vertices: { mesh: Mesh; point: Vector3 }[] = [];
		foot.traverse(function (node) {
			if (!(node instanceof Mesh)) return;
			const position = node.geometry.getAttribute('position');
			for (let index = 0; index < position.count; index++) vertices.push({ mesh: node, point: new Vector3().fromBufferAttribute(position, index) });
		});
		return vertices;
	});
	const neutralBody = { x: 0, y: 0, angle: 0 };
	model.pose(createGait(neutralBody), 0, { recoil: 0, hit: 0, heat: 0, time: 0 });
	const toes = feet.map(function (foot, index) {
		const vertices = footVertices[index]; if (!vertices) throw new Error('Missing Kestrel sole');
		// Find the forward support edge on the rendered shoe as it tips over.
		const toe = vertices.reduce(function (lowest, vertex) {
			const world = vertex.point.clone().applyMatrix4(vertex.mesh.matrixWorld);
			return world.y - world.x * 0.5 < lowest.y - lowest.x * 0.5 ? world : lowest;
		}, new Vector3(0, Infinity, 0));
		return { pivot: foot.worldToLocal(toe), restY: foot.getWorldPosition(new Vector3()).y, previous: new Vector3() };
	});
	const state = createState({ frame: 'kestrel' }); state.spawnIn = 3600;
	let maximumSlide = 0; let minimumGround = Infinity; let maximumMuzzleError = 0; let planted = 0; let heelRise = 0; let rearReach = 0; let ran = false; let tick = 0;
	try {
		expect(model.root.name).toBe('authored-kestrel-frame');
		expect(factory.weaponRigs).toHaveLength(2);
		expect(factory.weaponRigs.every(function (rig) { return rig.tubes.length === 0; })).toBe(true);
		const variant = createMech(undefined, false, 'kestrel-b'); expect(variant.root.name).toBe('kestrel-b-frame'); variant.dispose();
		for (const [drive, turn, stop, ticks] of [[1, 0, false, 180], [1, -1, false, 120], [1, 1, false, 120], [0, 0, true, 90], [-1, 1, false, 180], [0, 0, true, 90]] as const) {
			const controls: Controls = { drive, turn, stop, aim: { x: 1500, y: 300 }, fire: [false, false, false, false], coolant: false };
			for (let frame = 0; frame < ticks; frame++) {
				const before = state.authoredPose; tick++;
				coolingStep(state, controls, 1 / 60); movementStep(state, controls, 1 / 60);
				const context = state.authoredPose; const gait = context?.gait; if (!context || !gait) throw new Error('Missing Kestrel fixed-step pose');
				ran ||= gait.running !== undefined;
				const heading = state.player.angle + Math.sin(tick / 25);
				model.root.position.set(state.player.x, 0, state.player.y);
				model.pose(createGait(state.player), heading, { recoil: 0, hit: 0, heat: 0, time: state.time, authoredPose: context, equippedSlots: [0] });
				for (const [node, angle] of [[pelvis, state.player.angle], [torso, heading]] as const) {
					node.getWorldDirection(forward);
					expect(Math.cos(Math.atan2(forward.z, forward.x) - angle)).toBeCloseTo(1, 12);
				}
				maximumMuzzleError = Math.max(maximumMuzzleError, authoredMuzzleError(model, factory.weaponRigs, createGait(state.player), heading, undefined, context, 'kestrel'));
				for (const [index, foot] of feet.entries()) {
					const old = before?.gait?.feet[index]; const contact = gait.feet[index]; const toe = toes[index];
					const hip = hips[index];
					if (!toe || !contact || !hip) throw new Error('Incomplete Kestrel foot state');
					const current = foot.localToWorld(toe.pivot.clone());
					if (old && old.lift === 0 && contact.lift === 0 && old.x === contact.x && old.y === contact.y && old.angle === contact.angle) {
						maximumSlide = Math.max(maximumSlide, Math.hypot(current.x - toe.previous.x, current.z - toe.previous.z)); planted++;
						if (gait.running && current.y < 0.3) {
							const rise = foot.getWorldPosition(new Vector3()).y - toe.restY;
							heelRise = Math.max(heelRise, rise);
							if (rise > 7 && drive === 1 && turn === 0) {
								const trailing = hip.getWorldPosition(new Vector3()).sub(current);
								rearReach = Math.max(rearReach, trailing.x * Math.cos(gait.body.angle) + trailing.z * Math.sin(gait.body.angle));
							}
						}
					}
					toe.previous.copy(current);
				}
				if (tick % 5 === 0) for (const vertices of footVertices) for (const vertex of vertices) minimumGround = Math.min(minimumGround, vertex.point.clone().applyMatrix4(vertex.mesh.matrixWorld).y);
			}
		}
		expect(named('rig_mount_left-gun').visible).toBe(true);
		expect(named('rig_mount_right-gun').visible).toBe(false);
		const context = state.authoredPose; if (!context) throw new Error('Missing Kestrel pose');
		const heading = state.player.angle + Math.sin(tick / 25); const frozen = feet.map(function (foot) { return foot.matrixWorld.toArray(); });
		expect(factory.advancePose(context, state.player, context.time)).toBe(context);
		model.pose(createGait(state.player), heading, { recoil: 0, hit: 0, heat: 0, time: context.time, authoredPose: context, equippedSlots: [] });
		expect(feet.map(function (foot) { return foot.matrixWorld.toArray(); })).toEqual(frozen);
		expect(named('rig_mount_left-gun').visible).toBe(false);
		expect(named('rig_mount_right-gun').visible).toBe(false);
		const rightOrigin = getPlayerMuzzle('kestrel', 1, state.player, heading, undefined, undefined, context);
		expect([rightOrigin.x, rightOrigin.y, rightOrigin.elevation].every(Number.isFinite)).toBe(true);
		expect(planted).toBeGreaterThan(200);
		expect(ran).toBe(true);
		expect(heelRise).toBeGreaterThan(7);
		expect(rearReach).toBeGreaterThan(4);
		expect(maximumSlide).toBeLessThan(1e-5);
		expect(minimumGround).toBeGreaterThan(-1e-5);
		expect(maximumMuzzleError).toBeLessThan(1e-7);
	} finally {
		model.dispose(); remove(); factory.dispose();
		asset.scene.traverse(function (node) { if (!(node instanceof Mesh)) return; node.geometry.dispose(); for (const material of Array.isArray(node.material) ? node.material : [node.material]) { for (const value of Object.values(material)) if (value instanceof Texture) value.dispose(); material.dispose(); } });
	}
	expect(getPlayerWeaponRig('kestrel')).not.toBe(factory.weaponRigs);
});

test.each(['game-ready', 'pixel'])('Kestrel %s pairs a straight trailing leg with a forward-reaching foot in flight', async function (modelName) {
	const loader = new GLTFLoader().register(function () { return { name: 'HEADLESS_KESTREL_BOUND', loadTexture: async function () { return new Texture(); } }; });
	const asset = await loader.parseAsync(await Bun.file(new URL(`../public/assets/mechs/kestrel/${modelName}.glb`, import.meta.url)).arrayBuffer(), '');
	const factory = prepareAuthoredKestrel(asset); const model = factory.create();
	try {
		const torso = model.root.getObjectByName('rig_torso'); if (!torso) throw new Error('Missing Kestrel torso');
		const verticesOf = function (joint: Object3D) {
			const vertices: { mesh: Mesh; point: Vector3 }[] = [];
			joint.traverse(function (node) {
				if (!(node instanceof Mesh)) return;
				const position = node.geometry.getAttribute('position');
				for (let index = 0; index < position.count; index++) vertices.push({ mesh: node, point: new Vector3().fromBufferAttribute(position, index) });
			});
			return vertices;
		};
		const legs = ['left', 'right'].map(function (side) {
			const thigh = model.root.getObjectByName(`rig_leg_${side}_thigh`); const shin = model.root.getObjectByName(`rig_leg_${side}_shin`);
			const foot = model.root.getObjectByName(`rig_leg_${side}_foot`);
			if (!thigh || !shin || !foot) throw new Error('Missing Kestrel leg');
			const knee = shin.getWorldPosition(new Vector3());
			const bindHinge = knee.clone().sub(thigh.getWorldPosition(new Vector3())).cross(foot.getWorldPosition(new Vector3()).sub(knee)).normalize();
			const thighHinge = bindHinge.clone().applyQuaternion(thigh.getWorldQuaternion(new Quaternion()).invert());
			const shinHinge = bindHinge.clone().applyQuaternion(shin.getWorldQuaternion(new Quaternion()).invert());
			const vertices = verticesOf(foot);
			const toe = vertices.reduce(function (furthest, vertex) {
				const world = vertex.point.clone().applyMatrix4(vertex.mesh.matrixWorld);
				return world.x - world.y * 0.4 > furthest.x - furthest.y * 0.4 ? world : furthest;
			}, new Vector3(0, Infinity, 0));
			if (!Number.isFinite(toe.y)) throw new Error('Missing Kestrel forefoot geometry');
			return { thigh, shin, foot, thighHinge, shinHinge, vertices, toe: foot.worldToLocal(toe) };
		});
		const hingeYaw = function (axis: Vector3) { return Math.atan2(Math.abs(axis.x), axis.z); };
		// Exercise nominal and light-load pace. Measure the rendered sole and torso,
		// since valid numeric contacts alone can still produce a grounded fast walk.
		for (const speed of [90, 145]) {
			let body = { x: 0, y: 0, angle: 0 }; let context = factory.advancePose(undefined, body, 0);
			let airborne = 0; let longestFlight = 0; let flightFrames = 0; let supportFrames = 0;
			let flightTorso = 0; let supportTorso = 0; let low = Infinity; let high = -Infinity;
			let previousTorso: number | undefined; let largestVerticalStep = 0;
			let largestHingeYaw = 0; let leastToeOffExtension = Infinity; let takeoffs = 0;
			const pairedFlightFrames = [0, 0];
			const touchdowns: [number | undefined, number | undefined] = [undefined, undefined]; const strides: number[] = [];
			for (let tick = 1; tick <= 300; tick++) {
				const before = context.gait; body = { ...body, x: body.x + speed / 60 };
				context = factory.advancePose(context, body, tick / 60);
				const gait = context.gait; if (!gait) throw new Error('Missing bounding pose');
				model.root.position.set(body.x, 0, body.y);
				model.pose(createGait(body), 0, { recoil: 0, hit: 0, heat: 0, time: tick / 60, authoredPose: context });
				if (tick <= 60) continue;
				const height = torso.getWorldPosition(new Vector3()).y; low = Math.min(low, height); high = Math.max(high, height);
				if (previousTorso !== undefined) largestVerticalStep = Math.max(largestVerticalStep, Math.abs(height - previousTorso));
				previousTorso = height;
				const flying = legs.every(function ({ vertices }) { return vertices.every(function (vertex) { return vertex.point.clone().applyMatrix4(vertex.mesh.matrixWorld).y > 0.5; }); });
				if (flying) { airborne++; flightFrames++; flightTorso += height; longestFlight = Math.max(longestFlight, airborne); }
				else { airborne = 0; supportFrames++; supportTorso += height; }
				for (const [index, { thigh, shin, foot: shoe, thighHinge, shinHinge, toe }] of legs.entries()) {
					const foot = gait.feet[index]; const prior = touchdowns[index];
					if (!foot) throw new Error('Missing Kestrel support contact');
					const hip = thigh.getWorldPosition(new Vector3());
					const knee = shin.getWorldPosition(new Vector3());
					const upper = knee.clone().sub(hip);
					const lower = shoe.getWorldPosition(new Vector3()).sub(knee);
					const hinge = upper.clone().cross(lower);
					largestHingeYaw = Math.max(largestHingeYaw, hingeYaw(hinge),
						hingeYaw(thighHinge.clone().applyQuaternion(thigh.getWorldQuaternion(new Quaternion()))),
						hingeYaw(shinHinge.clone().applyQuaternion(shin.getWorldQuaternion(new Quaternion()))));
					if (before?.feet[index]?.lift === 0 && foot.lift > 0) {
						leastToeOffExtension = Math.min(leastToeOffExtension, Math.PI - upper.angleTo(lower));
						takeoffs++;
					}
					if (flying) {
						const hipToToe = shoe.localToWorld(toe.clone()).sub(hip);
						const lead = legs[index === 0 ? 1 : 0]; if (!lead) throw new Error('Missing Kestrel lead leg');
						const leadReach = lead.foot.localToWorld(lead.toe.clone()).x - lead.thigh.getWorldPosition(new Vector3()).x;
						// In profile, both the hock and ankle must be near the hip-to-toe
						// line while the other foot reaches in the opposite direction.
						const hipToAnkle = upper.clone().add(lower);
						const offLine = Math.max(Math.abs(upper.x * hipToToe.y - upper.y * hipToToe.x),
							Math.abs(hipToAnkle.x * hipToToe.y - hipToAnkle.y * hipToToe.x)) / (hipToToe.x ** 2 + hipToToe.y ** 2);
						if (hipToToe.x < -36 && leadReach > 22 && offLine < 0.12) pairedFlightFrames[index] = (pairedFlightFrames[index] ?? 0) + 1;
					}
					if ((before?.feet[index]?.lift ?? 0) <= 0 || foot.lift !== 0) continue;
					if (prior !== undefined) strides.push(foot.x - prior);
					touchdowns[index] = foot.x;
				}
			}
			// Clear flight lasts several rendered frames, and the body crest follows it.
			expect(largestHingeYaw).toBeLessThan(Math.PI / 18);
			expect(takeoffs).toBeGreaterThan(5);
			expect(leastToeOffExtension).toBeGreaterThan(105 * Math.PI / 180);
			expect(Math.min(...pairedFlightFrames)).toBeGreaterThan(4);
			expect(longestFlight / 60).toBeGreaterThan(0.1);
			expect(supportFrames).toBeGreaterThan(30);
			expect(flightFrames).toBeGreaterThan(30);
			expect(flightTorso / flightFrames - supportTorso / supportFrames).toBeGreaterThan(2);
			expect(high - low).toBeGreaterThan(4);
			expect(largestVerticalStep).toBeLessThan(3);
			expect(strides.length).toBeGreaterThan(5);
			expect(strides.reduce(function (sum, stride) { return sum + stride; }, 0) / strides.length).toBeGreaterThan(60);
		}
		// A long forward reach can bury the shin guard in a steep cross-slope
		// even when the shoe stays above it. Check the actual leg meshes.
		const terrain: FieldTerrain = { roads: [], obstacles: [], elevation: { xs: [0, 1500], ys: [0, 1500],
			heights: new Float32Array([0, 600, -600, 0]), minHeight: -600, maxHeight: 600 } };
		const guardsAndSoles = legs.flatMap(function ({ shin }) { return verticesOf(shin); });
		let body = { x: 750, y: 750, angle: 0.25 }; let context = factory.advancePose(undefined, body, 0, terrain);
		let lowest = Infinity;
		for (let tick = 1; tick <= 120; tick++) {
			const angle = body.angle + (tick > 95 ? 0.025 : 0);
			body = { x: body.x + Math.cos(angle) * 125 / 60, y: body.y + Math.sin(angle) * 125 / 60, angle };
			context = factory.advancePose(context, body, tick / 60, terrain);
			model.root.position.set(body.x, groundHeight(terrain, body), body.y);
			model.pose(createGait(body), angle, { recoil: 0, hit: 0, heat: 0, time: tick / 60, authoredPose: context, terrain });
			for (const { mesh, point } of guardsAndSoles) {
				const world = point.clone().applyMatrix4(mesh.matrixWorld);
				lowest = Math.min(lowest, world.y - groundHeight(terrain, { x: world.x, y: world.z }));
			}
		}
		expect(lowest).toBeGreaterThan(-0.01);
	} finally {
		model.dispose(); factory.dispose();
		asset.scene.traverse(function (node) { if (!(node instanceof Mesh)) return; node.geometry.dispose(); for (const material of Array.isArray(node.material) ? node.material : [node.material]) { for (const value of Object.values(material)) if (value instanceof Texture) value.dispose(); material.dispose(); } });
	}
});
