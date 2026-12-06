import { expect, spyOn, test } from 'bun:test';
import { FileLoader, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { createMount, getWeapon, type FireInputs } from '../src/arsenal';
import { authoredMuzzleError, loadPlayableMechFamily, playableMechUrl } from '../src/authored-mech';
import { createGait } from '../src/gait';
import { canEquipWeapon, getHardpoints } from '../src/hardpoints';
import { createContactCadence } from '../src/mech-cadence';
import { createMech } from '../src/mech-3d';
import { getMechAssetBinding } from '../src/mech-asset-registry';
import { createRigHeadlights } from '../src/rig-headlights';
import { getPlayerWeaponRig } from '../src/weapon-rig';
import { CHASSIS_IDS, PLAYABLE_FRAMES } from '../src/frames';
import { createState, weaponsStep, type Controls, type Unit } from '../src/simulation';
import { holdTriggers } from './weapon-ticks';

const chassisMeshes = function (node: Object3D) {
	return node.children.flatMap(function collect(part): Mesh[] {
		if (part.name.startsWith('rig_mount_') || part.name.startsWith('fitting_')) return [];
		return part instanceof Mesh ? [part] : part.children.flatMap(collect);
	});
};

const socketReceiver = function (node: Object3D): boolean {
	return node.name.startsWith('connection_') && node.userData['aimWithCartridge'] === true;
};

const loadLocalMechs = function () {
	return spyOn(FileLoader.prototype, 'loadAsync').mockImplementation(async function (url: string) {
		return Bun.file(new URL(url.replace('./assets/', '../public/assets/'), import.meta.url)).arrayBuffer();
	});
};

test('playable B/C cartridges fit their approved body and use their physical firing exits', async function () {
	const load = loadLocalMechs();
	try {
		for (const chassis of CHASSIS_IDS) {
			const factories = await loadPlayableMechFamily(chassis, playableMechUrl(chassis));
			const remove = factories.map(function (factory) { return factory.install(); });
			const frames = PLAYABLE_FRAMES.filter(function (frame) { return frame.chassisId === chassis; }).map(function (frame) { return frame.id; });
			const models = frames.map(function (frame) { return createMech(undefined, false, frame); });
			try {
				expect(factories).toHaveLength(frames.length);
				const base = models[0];
				if (!base) throw new Error('Missing base');
				for (const [index, frame] of frames.entries()) {
					const model = models[index];
					const binding = getMechAssetBinding(frame);
					if (!model || !binding?.advancePose) throw new Error(`Missing authored model for ${frame}`);
					const body = { x: 170, y: 290, angle: 0.45 };
					const gait = createGait(body);
					const rig = getPlayerWeaponRig(frame);
					expect(rig.map(function (slot) { return slot.tubes.length; })).toEqual(getHardpoints(frame).map(function (mount) {
						if (frame === 'morrow') return 4; // Six-round refits cycle the four physical apertures.
						if (frame === 'harrow-b' && mount.id === 'dorsal-artillery') return 3;
						return mount.family === 'launcher' ? Math.max(...mount.weapons.map(function (id) { return getWeapon(id).projectiles; })) : 0;
					}));
					const context = binding.advancePose(undefined, body, 0);
					const heading = -0.6;
					model.pose(gait, heading, { recoil: 0, hit: 0, heat: 0, time: 0, authoredPose: context });
					expect(authoredMuzzleError(model, rig, gait, heading, undefined, context, frame)).toBeLessThan(1e-7);
					model.pose(gait, heading, { recoil: 0, hit: 0, heat: 0, time: 0, authoredPose: context, equippedSlots: [] });
					const fitted: string[] = [];
					const receivers: string[] = [];
					model.root.traverseVisible(function (part) {
						if (socketReceiver(part)) receivers.push(part.name);
						if (!(part instanceof Mesh)) return;
						let owner: Object3D | null = part;
						while (owner && !owner.name.startsWith('rig_mount_')) {
							if (socketReceiver(owner)) return;
							owner = owner.parent;
						}
						if (owner) fitted.push(owner.name);
					});
					expect(fitted).toEqual([]);
					if (chassis === 'blackstep') expect(receivers).toHaveLength(2);
					const shared = chassisMeshes(base.root);
					expect(shared.length).toBeGreaterThan(6);
					expect(chassisMeshes(model.root)).toHaveLength(shared.length);
					for (const [part, mesh] of chassisMeshes(model.root).entries()) {
						const reference = shared[part];
						if (!reference) throw new Error(`Missing reference chassis mesh ${part}`);
						expect(mesh.geometry).toBe(reference.geometry);
						expect(mesh.matrixWorld.toArray()).toEqual(reference.matrixWorld.toArray());
					}
				}
			} finally {
				for (const model of models) model.dispose();
				for (const uninstall of remove) uninstall();
				for (const factory of factories) factory.dispose();
			}
		}
	} finally { load.mockRestore(); }
});

test('every playable body fits its driving lamps and can sweep the searchlight independently', async function () {
	const load = loadLocalMechs();
	const gait = createGait({ x: 0, y: 0, angle: 0 });
	try {
		for (const chassis of CHASSIS_IDS) {
			const factories = await loadPlayableMechFamily(chassis, playableMechUrl(chassis));
			try {
				expect(factories).toHaveLength(3);
				for (const factory of factories) for (const model of [factory.create(), createMech(undefined, false, factory.frame)]) {
					model.pose(gait, 0);
					const armour = chassisMeshes(model.root);
					const lights = createRigHeadlights(model.root, factory.frame);
					try {
						const single = ['kestrel', 'longbow', 'rook', 'specter'].includes(chassis);
						expect(lights.emitters.map(function (emitter) { return emitter.kind; })).toEqual(single ? ['flood', 'search'] : ['flood', 'flood', 'search']);
						for (const emitter of lights.emitters) {
							const from = emitter.lens.getWorldPosition(new Vector3());
							const forward = new Vector3(1, 0, 0).transformDirection(emitter.lens.matrixWorld);
							expect(new Raycaster(from, forward, .5, 65).intersectObjects(armour, false)).toHaveLength(0);
							expect(new Raycaster(from, forward.negate(), 0, 12).intersectObjects(armour, false).length).toBeGreaterThan(0);
						}
						model.pose(gait, Math.PI / 3);
						model.root.updateMatrixWorld(true);
						for (const emitter of lights.emitters) {
							const axis = new Vector3(1, 0, 0).transformDirection(emitter.lens.matrixWorld);
							const heading = emitter.kind === 'search' ? Math.PI / 3 : 0;
							expect(Math.cos(Math.atan2(axis.z, axis.x) - heading)).toBeGreaterThan(.99);
							expect(axis.y).toBeLessThan(-.1);
						}
					} finally { lights.dispose(); model.dispose(); }
				}
			} finally { for (const factory of factories) factory.dispose(); }
		}
	} finally { load.mockRestore(); }
});

test('Blackstep bobs through walking, running and reverse without sliding its feet or offsetting muzzle effects', async function () {
	const load = spyOn(FileLoader.prototype, 'loadAsync').mockImplementation(async function (url: string) {
		return Bun.file(new URL(url.replace('./assets/', '../public/assets/'), import.meta.url)).arrayBuffer();
	});
	const factories = await loadPlayableMechFamily('blackstep', playableMechUrl('blackstep')).finally(function () { load.mockRestore(); });
	try {
		const factory = factories.find(function (candidate) { return candidate.frame === 'blackstep-b'; });
		if (!factory) throw new Error('Missing authored Blackstep B');
		const uninstall = factory.install();
		const model = factory.create();
		try {
			const cadence = createContactCadence();
			const torso = model.root.getObjectByName('rig_torso');
			if (!torso) throw new Error('Missing Blackstep torso');
			const feet = (['left', 'right'] as const).map(function (side) {
				const node = model.root.getObjectByName(`rig_leg_${side}_foot`);
				if (!node) throw new Error(`Missing Blackstep ${side} foot`);
				return node;
			});
			const positions = feet.map(function () { return new Vector3(); });
			const phases = new Set<string>();
			let body = { x: 260, y: 290, angle: .2 };
			let context = factory.advancePose(undefined, body, 0);
			model.pose(createGait(body), body.angle, { recoil: 0, hit: 0, heat: 0, time: 0, authoredPose: context });
			const upright = new Vector3();
			const standingHeight = torso.getWorldPosition(upright).y;
			const rise = { walk: 0, run: 0, reverse: 0 };
			let maxSlide = 0;
			let maxMuzzleError = 0;
			for (let tick = 1; tick <= 540; tick++) {
				const old = context.gait;
				const speed = tick <= 140 ? 36 : tick <= 280 ? 78 : tick <= 420 ? -31 : 0;
				const angle = body.angle + (speed === 0 ? 0 : .9 / 60);
				body = { x: body.x + Math.cos(angle) * speed / 60, y: body.y + Math.sin(angle) * speed / 60, angle };
				context = factory.advancePose(context, body, tick / 60);
				const gait = context.gait;
				if (!gait) throw new Error('Missing Blackstep contacts');
				cadence.advance(gait, context.time);
				const legGait = cadence.visualGait(gait);
				model.root.position.set(body.x, 0, body.y);
				const heading = angle - .9;
				model.pose(gait, heading, { recoil: 0, hit: 0, heat: 0, time: context.time, authoredPose: context, legGait });
				const phase = gait.running ? 'run' : speed < 0 ? 'reverse' : 'walk';
				if (speed !== 0) rise[phase] = Math.max(rise[phase], torso.getWorldPosition(upright).y - standingHeight);
				maxMuzzleError = Math.max(maxMuzzleError, authoredMuzzleError(model, factory.weaponRigs, gait, heading, undefined, context, factory.frame));
				for (const [index, foot] of feet.entries()) {
					const contact = gait.feet[index], prior = old?.feet[index], position = positions[index];
					if (!contact || !position) throw new Error('Incomplete Blackstep foot state');
					const current = foot.getWorldPosition(new Vector3());
					if (tick > 1 && prior && prior.lift === 0 && contact.lift === 0 && prior.x === contact.x && prior.y === contact.y && prior.angle === contact.angle) {
						if (legGait !== gait && speed !== 0) phases.add(phase);
						maxSlide = Math.max(maxSlide, position.distanceTo(current));
					}
					position.copy(current);
				}
			}
			expect(phases).toEqual(new Set(['walk', 'run', 'reverse']));
			expect(rise.walk).toBeGreaterThan(1.8);
			expect(rise.run).toBeGreaterThan(1.5);
			expect(rise.reverse).toBeGreaterThan(1.8);
			expect(torso.getWorldPosition(upright).y).toBeCloseTo(standingHeight, 4);
			expect(maxSlide).toBeLessThan(1e-5);
			expect(maxMuzzleError).toBeLessThan(1e-6);
		} finally { model.dispose(); uninstall(); }
	} finally { for (const factory of factories) factory.dispose(); }
});

test('every playable authored ARC socket holds its pivot and moves the physical muzzle with the retargeting beam', async function () {
	const load = spyOn(FileLoader.prototype, 'loadAsync').mockImplementation(async function (url: string) {
		return Bun.file(new URL(url.replace('./assets/', '../public/assets/'), import.meta.url)).arrayBuffer();
	});
	try {
		for (const chassis of CHASSIS_IDS) {
			const factories = await loadPlayableMechFamily(chassis, playableMechUrl(chassis));
			const remove = factories.map(function (factory) { return factory.install(); });
			try {
				for (const { frame } of factories) for (const slot of getHardpoints(frame).keys()) {
					if (!canEquipWeapon(frame, slot, 'laser')) continue;
					const state = createState({ frame, starter: 'laser' });
					state.loadout = [{ ...createMount('laser'), slot }];
					const body = state.player;
					body.angle = body.turret = -.67;
					const gait = createGait(body);
					const tank: Unit = { id: 1, kind: 'tank', x: body.x + Math.cos(body.turret) * 210, y: body.y + Math.sin(body.turret) * 210, hp: 500, maxHp: 500, angle: 0, cooldown: 999, heavy: true };
					const air: Unit = { ...tank, id: 2, kind: 'vtol', x: body.x + Math.cos(body.turret) * 310, y: body.y + Math.sin(body.turret) * 310 };
					state.enemies = [tank, air];
					const context = getMechAssetBinding(frame)?.advancePose?.(undefined, body, 0);
					if (!context) throw new Error(`Missing ${frame} authored pose`);
					state.authoredPose = context;
					const model = createMech(undefined, false, frame);
					model.root.position.set(body.x, 0, body.y);
					const fire: FireInputs = [slot === 0, slot === 1, slot === 2, slot === 3];
					const aimAt = function (target: Unit): Controls { return { drive: 0, turn: 0, stop: false, aim: target, targetId: target.id, fire, coolant: false }; };
					try {
						const gimbal = model.root.getObjectByName(`laser-gimbal-${slot}`);
						if (!gimbal) throw new Error(`Missing ${frame}/${slot} gimbal`);
						if (frame === 'blackstep-c') expect(gimbal.children.filter(socketReceiver)).toHaveLength(1);
						const poses = [];
						holdTriggers(state, aimAt(tank), 30);
						for (const [tick, target] of [tank, air, ...Array<Unit>(28).fill(air)].entries()) {
							weaponsStep(state, aimAt(target), 1 / 60);
							const beam = state.beams[0]; if (!beam?.aim || !beam.origin) throw new Error(`Missing ${frame}/${slot} beam`);
							model.pose(gait, body.turret, { recoil: 0, hit: 0, heat: 0, time: tick / 60, authoredPose: context, mountDirections: new Map([[slot, beam.aim.direction]]) });
							const origin = new Vector3(beam.origin.x - body.x, beam.origin.elevation, beam.origin.y - body.y);
							expect(model.muzzles[slot]?.distanceTo(origin)).toBeLessThan(1e-6);
							poses.push({ pivot: gimbal.getWorldPosition(new Vector3()), rotation: gimbal.quaternion.clone() });
							if (tick === 1) expect(air.hp).toBe(500);
						}
						const first = poses[0], next = poses[1], last = poses.at(-1);
						if (!first || !next || !last) throw new Error('Missing retarget poses');
						expect(first.pivot.distanceTo(last.pivot)).toBeLessThan(1e-6);
						expect(first.rotation.angleTo(next.rotation)).toBeGreaterThan(0.001);
						expect(first.rotation.angleTo(next.rotation)).toBeLessThan(first.rotation.angleTo(last.rotation));
						expect(tank.hp).toBeLessThan(500);
						expect(air.hp).toBeLessThan(500);
						if (frame === 'maul-c' && slot === 1) {
							// The close centerline requires more inboard traverse than
							// this gauntlet has before its ray crosses the chassis.
							for (const enemy of [tank, air]) {
								weaponsStep(state, { ...aimAt(enemy), fire: [false, false, false, false] }, 1 / 60);
								enemy.x = body.x + Math.cos(body.turret) * 45;
								enemy.y = body.y + Math.sin(body.turret) * 45;
								state.enemies = [enemy];
								holdTriggers(state, aimAt(enemy), 31);
								const beam = state.beams[0]; if (!beam?.aim || !beam.origin) throw new Error('Missing point-blank beam');
								const direction = beam.aim.direction;
								model.pose(gait, body.turret, { recoil: 0, hit: 0, heat: 0, time: 1, authoredPose: context, mountDirections: new Map([[slot, direction]]) });
								const axis = new Vector3(direction.x, direction.elevation, direction.y);
								const origin = new Vector3(beam.origin.x, beam.origin.elevation, beam.origin.y).addScaledVector(axis, 0.04);
								const hits = new Raycaster(origin, axis, 0, 80).intersectObject(model.root);
								expect(hits.filter(function ({ object }) {
									for (let node: Object3D | null = object; node; node = node.parent) if (node === gimbal) return false;
									return true;
								})).toHaveLength(0);
							}
						}
					} finally { model.dispose(); }
				}
			} finally {
				for (const uninstall of remove) uninstall();
				for (const factory of factories) factory.dispose();
			}
		}
	} finally { load.mockRestore(); }
});

test('a stale cartridge package leaves the base playable and both alternate fittings on their fallbacks', async function () {
	const load = spyOn(FileLoader.prototype, 'loadAsync').mockImplementation(async function (url: string) {
		const bytes = await Bun.file(new URL(url.replace('./assets/', '../public/assets/'), import.meta.url)).arrayBuffer();
		if (url.endsWith('pixel.glb')) {
			// A valid GLB with a different generator stamp stands in for a stale cached revision.
			const data = Buffer.from(bytes);
			const stamp = data.indexOf('Heavy Rig plate workshop');
			if (stamp < 0) throw new Error('Missing generator stamp');
			data[stamp] = 'h'.charCodeAt(0);
		}
		return bytes;
	});
	const warn = spyOn(console, 'warn').mockImplementation(function () {});
	try {
		const factories = await loadPlayableMechFamily('bastion', playableMechUrl('bastion'));
		try {
			expect(factories.map(function (factory) { return factory.frame; })).toEqual(['bastion']);
			expect(warn).toHaveBeenCalledWith('bastion cartridges belong to another chassis revision.');
		} finally { for (const factory of factories) factory.dispose(); }
	} finally { warn.mockRestore(); load.mockRestore(); }
});
