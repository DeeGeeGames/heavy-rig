import { expect, spyOn, test } from 'bun:test';
import { Box3, FileLoader, Mesh, Raycaster, Vector3, type Object3D } from 'three';
import { createMount, getWeapon, type FireInputs } from '../src/arsenal';
import { authoredMuzzleError, loadPlayableMechFamily, playableMechUrl } from '../src/authored-mech';
import { boardingLayouts, DROPSHIP_DECK } from '../src/launch-berths';
import { launchFootprint } from '../src/launch-footprint';
import { createGait } from '../src/gait';
import { auxiliaryHardpoints, baseMountCount, canEquipWeapon, getHardpoints, stockPackage } from '../src/hardpoints';
import { createMech } from '../src/mech-3d';
import { getMechAssetBinding } from '../src/mech-asset-registry';
import { createRigHeadlights } from '../src/rig-headlights';
import { getPlayerWeaponRig } from '../src/weapon-rig';
import { CHASSIS_IDS, getFrame, pivotRate, PLAYABLE_FRAMES, type ChassisId } from '../src/frames';
import { frameWeight, loadedMounts } from '../src/combat-resources';
import type { FieldTerrain } from '../src/field-terrain';
import type { Contract, MissionMap } from '../src/campaign-types';
import { groundHeight } from '../src/terrain-elevation';
import { coolingStep, createMissionState, createState, movementStep, weaponsStep, type Controls, type Unit } from '../src/simulation';
import { SPRINT_SPEED_MULTIPLIER } from '../src/sprint';
import { soleContacts, soleVertices, supportVertex } from './sole-contacts';
import { createPlateCache } from '../src/stack-plates';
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

test('shared Warden plates keep their markings regardless of spawn order and retire with the asset', async function () {
	const load = loadLocalMechs();
	const family = await loadPlayableMechFamily('warden', playableMechUrl('warden')).finally(function () { load.mockRestore(); });
	const first = createPlateCache(), second = createPlateCache();
	const models = family.map(function (factory) { return factory.create(); });
	let disposed = 0, shared = 0;
	try {
		const [base, variant] = models;
		if (!base || !variant) throw new Error('Missing Warden variants');
		const original = first.parts(base.root);
		for (const swapped of second.parts(variant.root)) {
			const match = original.find(function (part) { return part.geometry === swapped.geometry; });
			if (!match) continue;
			const a = first.get(match), b = second.get(swapped);
			if (!a || !b) throw new Error('Shared armor missing from sprite stack');
			expect(a.getAttribute('pigment').array).toEqual(b.getAttribute('pigment').array);
			if (second.get(match) !== b) throw new Error('Variant rebuilt the shared plate');
			b.addEventListener('dispose', function () { disposed++; });
			shared++;
		}
		expect(shared).toBeGreaterThan(0);
		for (const model of models) model.dispose();
		expect(disposed).toBe(0);
		for (const factory of family) factory.dispose();
		expect(disposed).toBe(shared);
	} finally {
		for (const model of models) model.dispose();
		for (const factory of family) factory.dispose();
		first.dispose(); second.dispose();
	}
});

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
					// Refit one auxiliary at a time. Its logical slot must still select
					// the correct physical gun, with every exit on the front face.
					const extras = auxiliaryHardpoints(frame);
					for (const [offset, mount] of extras.entries()) {
						const slot = baseMountCount(frame) + offset;
						model.pose(gait, 0, { recoil: 0, hit: 0, heat: 0, time: 0, authoredPose: context, equippedSlots: [slot] });
						const socket = model.root.getObjectByName(`rig_mount_${mount.id}`);
						const muzzle = model.muzzles[slot];
						if (!socket || !muzzle) throw new Error(`Missing ${frame} ${mount.id}`);
						for (const other of extras) expect(model.root.getObjectByName(`rig_mount_${other.id}`)?.visible).toBe(other === mount);
						const bounds = new Box3().setFromObject(socket, true);
						const tubes = model.rocketMuzzles[slot] ?? [];
						for (const exit of tubes.length ? tubes : [muzzle]) {
							expect(exit.x).toBeCloseTo(bounds.max.x, 2);
							expect(bounds.distanceToPoint(exit)).toBeLessThan(.01);
						}
					}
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

test('every equipped chassis clears its neighbours and the sealed Ox ramp', async function () {
	const [layout] = boardingLayouts([-2, -1, 1, 2].map(function (x) { return { x, z: 0 }; }), 'dropship');
	if (!layout) throw new Error('Missing full dropship layout');
	const load = loadLocalMechs();
	let front = 0, back = 0, width = 0;
	try {
		for (const chassis of CHASSIS_IDS) {
			const factories = await loadPlayableMechFamily(chassis, playableMechUrl(chassis));
			for (const factory of factories) {
				const uninstall = factory.install();
				try {
					const kit = stockPackage(factory.frame);
					const shape = launchFootprint(factory.frame, loadedMounts(kit.loadout, kit.reserves));
					front = Math.max(front, shape.halfLength + shape.forward);
					back = Math.max(back, shape.halfLength - shape.forward);
					width = Math.max(width, shape.halfWidth + Math.abs(shape.side));
				} finally { uninstall(); factory.dispose(); }
			}
		}
	} finally { load.mockRestore(); }
	for (const berth of layout) {
		expect(Math.abs(berth.x) + width).toBeLessThan(DROPSHIP_DECK.halfWidth);
		expect(berth.z + front).toBeLessThan(DROPSHIP_DECK.hinge);
		for (const other of layout) {
			if (berth.x === other.x && berth.z < other.z) expect(berth.z + front).toBeLessThan(other.z - back);
			if (berth.x < other.x) expect(berth.x + width).toBeLessThan(other.x - width);
		}
	}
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
			const torso = model.root.getObjectByName('rig_torso');
			if (!torso) throw new Error('Missing Blackstep torso');
			const feet = (['left', 'right'] as const).map(function (side) {
				const node = model.root.getObjectByName(`rig_leg_${side}_foot`);
				if (!node) throw new Error(`Missing Blackstep ${side} foot`);
				return node;
			});
			const positions = feet.map(function () { return new Vector3(); });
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
				model.root.position.set(body.x, 0, body.y);
				const heading = angle - .9;
				model.pose(gait, heading, { recoil: 0, hit: 0, heat: 0, time: context.time, authoredPose: context });
				const phase = gait.running ? 'run' : speed < 0 ? 'reverse' : 'walk';
				if (speed !== 0) rise[phase] = Math.max(rise[phase], torso.getWorldPosition(upright).y - standingHeight);
				maxMuzzleError = Math.max(maxMuzzleError, authoredMuzzleError(model, factory.weaponRigs, gait, heading, undefined, context, factory.frame));
				for (const [index, foot] of feet.entries()) {
					const contact = gait.feet[index], prior = old?.feet[index], position = positions[index];
					if (!contact || !position) throw new Error('Incomplete Blackstep foot state');
					const current = foot.getWorldPosition(new Vector3());
					if (tick > 1 && prior && prior.lift === 0 && contact.lift === 0 && prior.x === contact.x && prior.y === contact.y && prior.angle === contact.angle) {
						maxSlide = Math.max(maxSlide, position.distanceTo(current));
					}
					position.copy(current);
				}
			}
			expect(rise.walk).toBeGreaterThan(1.8);
			expect(rise.run).toBeGreaterThan(1.5);
			expect(rise.reverse).toBeGreaterThan(1.8);
			expect(torso.getWorldPosition(upright).y).toBeCloseTo(standingHeight, 4);
			expect(maxSlide).toBeLessThan(1e-5);
			expect(maxMuzzleError).toBeLessThan(1e-6);
		} finally { model.dispose(); uninstall(); }
	} finally { for (const factory of factories) factory.dispose(); }
});

const loadChassis = async function (chassis: ChassisId) {
	const load = loadLocalMechs();
	const [factory] = await loadPlayableMechFamily(chassis, playableMechUrl(chassis), null).finally(function () { load.mockRestore(); });
	if (!factory) throw new Error('Missing playable rig');
	return factory;
};

test.each(CHASSIS_IDS)('%s transfers weight to a stationary forefoot before each walking step', async function (chassis) {
	const factory = await loadChassis(chassis);
	const model = factory.create();
	try {
		const torso = model.root.getObjectByName('rig_torso');
		if (!torso) throw new Error('Missing torso');
		const heights: number[] = [];
		const feet = (['left', 'right'] as const).map(function (side) {
			const shoe = model.root.getObjectByName(`rig_leg_${side}_foot`);
			const toe = shoe?.getObjectByName('toe-hinge');
			if (!shoe || !toe) throw new Error('Missing articulated foot');
			return { shoe, toe, contact: soleContacts(toe).toe, planted: new Vector3(), loaded: 0 };
		});
		let pose = factory.advancePose(undefined, { x: 0, y: 0, angle: 0 }, 0);
		const direction = new Vector3();
		for (let tick = 1; tick <= 240; tick++) {
			const x = Math.min(tick, 180) * .5;
			pose = factory.advancePose(pose, { x, y: 0, angle: 0 }, tick / 60);
			const gait = pose.gait;
			if (!gait) throw new Error('Missing walking pose');
			model.root.position.x = x;
			model.pose(gait, 0, { time: pose.time, authoredPose: pose, recoil: 0, heat: 0, hit: 0 });
			if (tick > 60 && tick <= 180) {
				const center = torso.getWorldPosition(direction);
				heights.push(center.y);
				const swing = gait.swing;
				if (swing && Math.abs(swing.elapsed / swing.duration - .5) < .05) {
					expect(swing.index === 0 ? center.z : -center.z).toBeGreaterThan(.5);
				}
			}
			for (const [index, foot] of feet.entries()) {
				const contact = foot.contact();
				if (gait.feet[index]?.lift === 0 && tick > 60 && tick <= 180) {
					// A rigid boot rolling onto its tip could pass a single-point
					// contact check. Require the front plate to stay level too.
					if (foot.shoe.getWorldDirection(direction).y < -.1 && Math.abs(foot.toe.getWorldDirection(direction).y) < .001) {
						expect(Math.abs(contact.y)).toBeLessThan(.001);
						expect(contact.distanceTo(foot.planted)).toBeLessThan(.001);
						foot.loaded++;
					}
				}
				foot.planted.copy(contact);
			}
		}
		expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(factory.height * .015);
		for (const foot of feet) {
			expect(foot.loaded).toBeGreaterThan(5);
			expect(foot.toe.getWorldDirection(direction).y).toBeCloseTo(0, 6);
			expect(foot.shoe.getWorldDirection(direction).y).toBeCloseTo(0, 6);
		}
	} finally { model.dispose(); factory.dispose(); }
});

test('Blackstep carries its weight from side to side at sustained cruising speed', async function () {
	const factory = await loadChassis('blackstep');
	const model = factory.create();
	try {
		const torso = model.root.getObjectByName('rig_torso');
		if (!torso) throw new Error('Missing Blackstep torso');
		const speed = getFrame('blackstep').speed * .65;
		let pose = factory.advancePose(undefined, { x: 0, y: 0, angle: 0 }, 0);
		const heights: number[] = [], shifts: number[] = [];
		for (let tick = 1; tick <= 240; tick++) {
			pose = factory.advancePose(pose, { x: tick * speed / 60, y: 0, angle: 0 }, tick / 60);
			if (tick <= 120) continue; // Exclude the initial rise out of the standing pose.
			if (!pose.gait) throw new Error('Missing cruising pose');
			model.pose(pose.gait, .7, { time: pose.time, authoredPose: pose, recoil: 0, heat: 0, hit: 0 });
			const center = torso.getWorldPosition(new Vector3());
			heights.push(center.y); shifts.push(center.z);
		}
		expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(3);
		expect(Math.min(...shifts)).toBeLessThan(-2);
		expect(Math.max(...shifts)).toBeGreaterThan(2);
	} finally { model.dispose(); factory.dispose(); }
});

test('Kestrel picks up the inside foot on a tight curve even when that ankle barely changes position', async function () {
	const factory = await loadChassis('kestrel');
	try {
		const speed = 30, turn = pivotRate(getFrame('kestrel'), speed);
		let body = { x: 0, y: 0, angle: 0 };
		let pose = factory.advancePose(undefined, body, 0);
		const landings: number[] = [];
		for (let tick = 1; tick <= 180; tick++) {
			const angle = body.angle + turn / 60;
			body = { x: body.x + speed * Math.cos(angle) / 60, y: body.y + speed * Math.sin(angle) / 60, angle };
			const before = pose.gait;
			pose = factory.advancePose(pose, body, tick / 60);
			if (!before || !pose.gait) throw new Error('Missing turning pose');
			for (const side of [0, 1] as const) {
				const foot = pose.gait.feet[side], prior = before.feet[side];
				if (foot.lift > 0) continue;
				if (prior.lift === 0) expect(foot).toEqual(prior);
				else landings.push(side);
			}
		}
		expect(landings.length).toBeGreaterThan(4);
		expect(landings.every(function (side, index) { return side !== landings[index - 1]; })).toBe(true);
	} finally { factory.dispose(); }
});

test.each(['kestrel', 'specter'] as const)('%s keeps its balance through reversals and its running cadence through sweeping turns', async function (chassis) {
	const factory = await loadChassis(chassis);
	const remove = factory.install(), model = factory.create();
	try {
		const torso = model.root.getObjectByName('rig_torso');
		if (!torso) throw new Error('Missing torso');
		for (const maneuver of ['pivot', 'reverse', 'curve']) {
			const state = createState({ frame: chassis }), p = state.player;
			Object.assign(p, { x: 650, y: 450, angle: 0, turret: 0 });
			let height: number | undefined;
			let landings = 0;
			for (let tick = 0; tick < 300; tick++) {
				const bearing = maneuver === 'curve' ? tick / (chassis === 'kestrel' ? 90 : 100) : 0;
				const aim = { x: p.x + Math.cos(bearing) * 200, y: p.y + Math.sin(bearing) * 200 };
				const steering = maneuver === 'pivot' ? { turn: tick % 200 > 100 ? 1 : -1 }
					: { turn: 0, sprint: true, throttleTarget: 1, arcadeMouseAim: aim, heading: maneuver === 'reverse' && tick >= 80 ? Math.PI : bearing };
				const controls: Controls = { ...steering, drive: 0, stop: false, aim, fire: [false, false, false, false], coolant: false };
				const before = state.authoredPose?.gait;
				coolingStep(state, controls, 1 / 60);
				movementStep(state, controls, 1 / 60);
				const pose = state.authoredPose, gait = pose?.gait;
				if (!gait) throw new Error('Missing maneuver pose');
				model.pose(gait, p.turret, { time: state.time, hit: 0, heat: 0, recoil: 0, authoredPose: pose });
				const current = torso.getWorldPosition(new Vector3()).y;
				// An overextended leg used to drop the chest by a third of the rig's height.
				if (height !== undefined) expect(Math.abs(current - height)).toBeLessThan(factory.height * .04);
				height = current;
				if (before && tick >= 180) for (const side of [0, 1] as const) {
					if (before.feet[side].lift > 0 && gait.feet[side].lift === 0) landings++;
				}
			}
			// At speed the hull leads the travel direction by about 18 degrees.
			// A premature sidestep here doubled the footfall rate.
			if (maneuver === 'curve') {
				expect(landings).toBeGreaterThan(5);
				expect(landings).toBeLessThan(11);
			}
		}
	} finally { model.dispose(); remove(); factory.dispose(); }
});

test('Maul plants its long treads across both the foot and the crest of a bank', async function () {
	const factory = await loadChassis('maul');
	const model = factory.create();
	try {
		const terrain: FieldTerrain = { roads: [], obstacles: [], elevation: { xs: [0, 450, 510, 1000], ys: [0, 1000],
			heights: new Float32Array([0, 0, 18, 18, 0, 0, 18, 18]), minHeight: 0, maxHeight: 18 } };
		const soles = (model.feet ?? []).map(soleVertices);
		expect(soles).toHaveLength(2);
		const point = new Vector3();
		let pose = factory.advancePose(undefined, { x: 400, y: 500, angle: 0 }, 0, terrain);
		for (let tick = 1; tick <= 300; tick++) {
			const body = { x: 400 + tick / 2, y: 500, angle: 0 };
			pose = factory.advancePose(pose, body, tick / 60, terrain);
			if (!pose.gait) throw new Error('Missing Maul bank pose');
			model.root.position.set(body.x, groundHeight(terrain, body), body.y);
			model.pose(pose.gait, 0, { time: pose.time, authoredPose: pose, terrain, recoil: 0, heat: 0, hit: 0 });
			for (const [side, vertices] of soles.entries()) {
				let gap = Infinity;
				for (const { mesh, point: vertex } of vertices) {
					point.copy(vertex).applyMatrix4(mesh.matrixWorld);
					gap = Math.min(gap, point.y - groundHeight(terrain, { x: point.x, y: point.z }));
				}
				expect(gap).toBeGreaterThan(-.01);
				if (pose.gait.feet[side]?.lift === 0) expect(gap).toBeLessThan(.01);
			}
		}
	} finally { model.dispose(); factory.dispose(); }
});

test.each(['morrow', 'harrow', 'blackstep'] as const)('%s variants run off the planted toe, with a rear sweep and forward recovery', async function (chassis) {
	const load = loadLocalMechs();
	const factories = await loadPlayableMechFamily(chassis, playableMechUrl(chassis)).finally(function () { load.mockRestore(); });
	try {
		expect(factories).toHaveLength(PLAYABLE_FRAMES.filter(function (frame) { return frame.chassisId === chassis; }).length);
		for (const factory of factories) {
			const model = factory.create();
			try {
				const legs = (['left', 'right'] as const).map(function (side) {
					const hip = model.root.getObjectByName(`rig_leg_${side}_thigh`);
					const shin = model.root.getObjectByName(`rig_leg_${side}_shin`);
					const shoe = model.root.getObjectByName(`rig_leg_${side}_foot`);
					if (!hip || !shin || !shoe) throw new Error(`Missing ${factory.frame} leg`);
					const sole = soleVertices(shoe);
					const toe = supportVertex(sole, .18);
					return { hip, shin, shoe, sole, toe };
				});
				const point = new Vector3();
				const heel = function (leg: typeof legs[number]) { return leg.shoe.getWorldPosition(point).y; };
				const standingAnkles = legs.map(heel);
				const previousToes = legs.map(function () { return new Vector3(); });
				const kit = stockPackage(factory.frame);
				const speed = frameWeight(factory.frame, loadedMounts(kit.loadout, kit.reserves)).speed;
				let body = { x: 0, y: 0, angle: 0 }; let context = factory.advancePose(undefined, body, 0);
				let rise = 0; let slide = 0; let low = Infinity; let trailingAndLeading = 0; let forwardReach = 0;
				for (let tick = 1; tick <= 300; tick++) {
					const before = context.gait;
					if (tick <= 220) body = { ...body, x: body.x + speed / 60 };
					context = factory.advancePose(context, body, tick / 60);
					const gait = context.gait; if (!gait) throw new Error('Missing heavy run contacts');
					model.root.position.set(body.x, 0, body.y);
					model.pose(gait, 0, { recoil: 0, hit: 0, heat: 0, time: tick / 60, authoredPose: context });
					const toes = legs.map(function (leg) {
						const at = leg.toe();
						return { at, reach: at.x - leg.hip.getWorldPosition(point).x };
					});
					for (const [index, leg] of legs.entries()) {
						const toe = toes[index]; const priorToe = previousToes[index]; const standing = standingAnkles[index];
						const beforeFoot = before?.feet[index]; const foot = gait.feet[index]; const opposite = toes[index === 0 ? 1 : 0];
						if (!toe || !priorToe || !foot || standing === undefined || !opposite) throw new Error('Incomplete heavy run pose');
						if (tick > 60) {
							for (const vertex of leg.sole) low = Math.min(low, point.copy(vertex.point).applyMatrix4(vertex.mesh.matrixWorld).y);
							if (tick <= 220 && foot.lift > .5) {
								forwardReach = Math.max(forwardReach, toe.reach);
								if (toe.reach < -factory.height * .18 && opposite.reach > factory.height * .12) trailingAndLeading++;
							}
							if (foot.lift === 0 && beforeFoot?.lift === 0 && foot.x === beforeFoot.x && foot.y === beforeFoot.y && foot.angle === beforeFoot.angle) {
								rise = Math.max(rise, heel(leg) - standing);
								slide = Math.max(slide, Math.hypot(toe.at.x - priorToe.x, toe.at.z - priorToe.z));
							}
						}
						priorToe.copy(toe.at);
					}
				}
				expect(rise).toBeGreaterThan(2);
				expect(slide).toBeLessThan(.02);
				expect(low).toBeGreaterThan(-1e-5);
				expect(trailingAndLeading).toBeGreaterThan(5);
				expect(forwardReach / factory.height).toBeGreaterThan(.38);
				expect(context.gait?.running).toBeUndefined();
				expect(context.gait?.feet.every(function (foot) { return foot.lift === 0; })).toBe(true);
				if (factory.frame !== 'harrow') continue;
				// Harrow's short shins can hit the uphill bank if it tries the
				// long recovery here. Verify the support-biased stride clears it.
				const terrain: FieldTerrain = { roads: [], obstacles: [], elevation: { xs: [0, 5000], ys: [0, 5000],
					heights: new Float32Array([0, 1500, -1500, 0]), minHeight: -1500, maxHeight: 1500 } };
				const guards = legs.flatMap(function ({ shin }) { return soleVertices(shin); });
				body = { x: 2500, y: 2500, angle: .05 }; context = factory.advancePose(undefined, body, 0, terrain);
				let clearance = Infinity;
				for (let tick = 1; tick <= 180; tick++) {
					const angle = body.angle + (tick >= 85 ? .82 / 60 : 0);
					body = { x: body.x + Math.cos(angle) * speed / 60, y: body.y + Math.sin(angle) * speed / 60, angle };
					context = factory.advancePose(context, body, tick / 60, terrain);
					const gait = context.gait; if (!gait) throw new Error('Missing slope contacts');
					model.root.position.set(body.x, groundHeight(terrain, body), body.y);
					model.pose(gait, angle, { recoil: 0, hit: 0, heat: 0, time: tick / 60, authoredPose: context, terrain });
					for (const vertex of guards) {
						const world = point.copy(vertex.point).applyMatrix4(vertex.mesh.matrixWorld);
						clearance = Math.min(clearance, world.y - groundHeight(terrain, { x: world.x, y: world.z }));
					}
				}
				expect(clearance).toBeGreaterThan(-.01);
			} finally { model.dispose(); }
		}
	} finally { for (const factory of factories) factory.dispose(); }
});

test.each(['maul', 'warden'] as const)('%s variants roll off the planted toe into a balanced stride as ground speed rises', async function (chassis) {
	const load = loadLocalMechs();
	const factories = await loadPlayableMechFamily(chassis, playableMechUrl(chassis)).finally(function () { load.mockRestore(); });
	try {
		expect(factories).toHaveLength(3);
		for (const factory of factories) {
			const model = factory.create();
			try {
				const legs = (['left', 'right'] as const).map(function (side) {
					const hip = model.root.getObjectByName(`rig_leg_${side}_thigh`);
					const shoe = model.root.getObjectByName(`rig_leg_${side}_foot`);
					if (!hip || !shoe) throw new Error(`Missing ${factory.frame} leg`);
					return { hip, shoe, ...soleContacts(shoe) };
				});
				const kit = stockPackage(factory.frame);
				const cruiseSpeed = frameWeight(factory.frame, loadedMounts(kit.loadout, kit.reserves)).speed;
				let body = { x: 0, y: 0, angle: 0 }; let context = factory.advancePose(undefined, body, 0); let tick = 0;
				const point = new Vector3(); let minimumClearance = Infinity; let maximumRestingGap = 0;
				const measure = function (speed: number) {
					const peaks = legs.map(function () {
						return { heelRise: 0, plantedAnkleReach: -Infinity, airborneToeReach: -Infinity, rearAnkleReach: -Infinity, leadAtRearPeak: -Infinity };
					});
					// Give both feet time to finish their previous contacts before
					// comparing steady strides, including at slow walking speed.
					for (let frame = 0; frame < 240; frame++) {
						tick++;
						body = { ...body, x: body.x + speed / 60 };
						context = factory.advancePose(context, body, tick / 60);
						const gait = context.gait;
						if (!gait) throw new Error('Missing authored gait');
						model.pose(gait, 0, { time: context.time, authoredPose: context, recoil: 0, hit: 0, heat: 0 });
						for (const [index, leg] of legs.entries()) {
							for (const vertex of leg.vertices) minimumClearance = Math.min(minimumClearance, point.copy(vertex.point).applyMatrix4(vertex.mesh.matrixWorld).y);
							if (frame < 120) continue;
							const peak = peaks[index]; const contact = gait.feet[index]; const opposite = legs[1 - index];
							if (!peak || !contact || !opposite) throw new Error('Missing leg sample');
							const hipX = leg.hip.getWorldPosition(point).x;
							const rearReach = hipX - leg.shoe.getWorldPosition(point).x;
							if (rearReach > peak.rearAnkleReach) {
								// Travel is along +X. Both ankles must reach in the same pose.
								const otherHipX = opposite.hip.getWorldPosition(point).x;
								peak.rearAnkleReach = rearReach;
								peak.leadAtRearPeak = opposite.shoe.getWorldPosition(point).x - otherHipX;
							}
							const toe = leg.toe();
							const heelY = leg.heel().y;
							if (speed === 0) maximumRestingGap = Math.max(maximumRestingGap, heelY, toe.y);
							if (contact.lift === 0) {
								expect(toe.y).toBeCloseTo(0, 5);
								peak.heelRise = Math.max(peak.heelRise, heelY - toe.y);
								peak.plantedAnkleReach = Math.max(peak.plantedAnkleReach, rearReach);
							} else {
								peak.airborneToeReach = Math.max(peak.airborneToeReach, hipX - toe.x);
							}
						}
					}
					return peaks;
				};
				const crawl = measure(8); const slowWalk = measure(20); const walk = measure(30); const briskWalk = measure(chassis === 'maul' ? 41 : 49);
				const run = measure(cruiseSpeed); const sprint = measure(cruiseSpeed * SPRINT_SPEED_MULTIPLIER);
				measure(0);
				for (const [index, walking] of walk.entries()) {
					const creeping = crawl[index]; const slow = slowWalk[index]; const brisk = briskWalk[index]; const running = run[index]; const sprinting = sprint[index];
					if (!creeping || !slow || !brisk || !running || !sprinting) throw new Error('Missing speed sample');
					for (const stride of [creeping, slow, walking, brisk, running, sprinting]) {
						expect(stride.rearAnkleReach).toBeGreaterThan(0);
						expect(stride.leadAtRearPeak).toBeGreaterThan(0);
						expect(Math.abs(stride.leadAtRearPeak - stride.rearAnkleReach)).toBeLessThanOrEqual(Math.max(2, stride.rearAnkleReach * .15));
					}
					expect(walking.heelRise).toBeGreaterThan(1);
					expect(running.heelRise).toBeGreaterThan(walking.heelRise + 1);
					expect(sprinting.heelRise).toBeGreaterThan(running.heelRise + 1);
					expect(running.plantedAnkleReach).toBeGreaterThan(0);
					expect(sprinting.airborneToeReach).toBeGreaterThan(Math.max(0, running.airborneToeReach) + 1);
				}
				expect(minimumClearance).toBeGreaterThan(-1e-5);
				expect(maximumRestingGap).toBeLessThan(1e-5);
			} finally { model.dispose(); }
		}
	} finally { for (const factory of factories) factory.dispose(); }
});

test.each(['maul', 'warden'] as const)('%s keeps its boots apart and within reach during a nearly sideways Arcade strafe', async function (chassis) {
	const factory = await loadChassis(chassis);
	const remove = factory.install(), model = factory.create();
	try {
		const left = model.root.getObjectByName('rig_leg_left_foot'), right = model.root.getObjectByName('rig_leg_right_foot');
		if (!left || !right) throw new Error('Missing boots');
		const a = new Box3(), b = new Box3();
		const state = createState({ frame: chassis });
		const player = state.player;
		Object.assign(player, { x: 650, y: 100, angle: 0, turret: 0 });
		let maxLateralReach = 0;
		for (let tick = 1; tick <= 480; tick++) {
			// Keep the cursor over the rig so it holds the full sideways strafe.
			const aim = { x: player.x + 10, y: player.y };
			state.time = tick / 60;
			movementStep(state, { drive: 1, turn: 0, stop: false, aim, arcadeMouseAim: aim, heading: 89 * Math.PI / 180, throttleTarget: 1, fire: [false, false, false, false], coolant: false }, 1 / 60);
			const pose = state.authoredPose, gait = pose?.gait;
			if (!gait) throw new Error('Missing strafe gait');
			model.pose(gait, player.turret, { time: state.time, hit: 0, heat: 0, recoil: 0, authoredPose: pose });
			expect(a.setFromObject(left, true).max.z).toBeLessThan(b.setFromObject(right, true).min.z);
			for (const foot of gait.feet) maxLateralReach = Math.max(maxLateralReach, Math.abs(foot.y - player.y));
		}
		expect(player.y).toBeGreaterThan(300);
		expect(player.angle).toBeCloseTo(0);
		expect(maxLateralReach).toBeLessThan(factory.height / 2);
	} finally { model.dispose(); remove(); factory.dispose(); }
});

test('Kestrel takes even, low steps at a crawl and keeps its forward reach as it starts running', async function () {
	const load = loadLocalMechs();
	const [factory] = await loadPlayableMechFamily('kestrel', playableMechUrl('kestrel'), null).finally(function () { load.mockRestore(); });
	if (!factory) throw new Error('Missing playable Kestrel');
	const model = factory.create();
	try {
		const hip = model.root.getObjectByName('rig_leg_right_thigh');
		const foot = model.feet?.[1];
		if (!hip || !foot) throw new Error('Missing Kestrel leg');
		const point = new Vector3();
		let context = factory.advancePose(undefined, { x: 0, y: 0, angle: 0 }, 0);
		const sample = function (speed: number, warmup = 0) {
			const intervals: number[] = [];
			let lastLanding = 0, reach = 0, lift = 0;
			for (let tick = 1; tick <= 240; tick++) {
				const previous = context.gait;
				context = factory.advancePose(context, { x: context.body.x + speed / 60, y: 0, angle: 0 }, context.time + 1 / 60);
				const gait = context.gait;
				if (!gait) throw new Error('Missing Kestrel gait');
				if (tick <= warmup) continue;
				model.pose(gait, 0, { time: context.time, authoredPose: context, recoil: 0, hit: 0, heat: 0 });
				reach = Math.max(reach, foot.getWorldPosition(point).x - hip.getWorldPosition(point).x);
				lift = Math.max(lift, gait.feet[1].lift);
				for (const side of [0, 1] as const) {
					if (!previous || previous.feet[side].lift <= 0 || gait.feet[side].lift !== 0) continue;
					if (lastLanding) intervals.push(tick - lastLanding);
					lastLanding = tick;
				}
			}
			return { intervals, reach, lift, running: Boolean(context.gait?.running) };
		};
		// Include the launch at a crawl. Compare settled reach on either
		// side of the change to a run after both feet have had time to land.
		const crawl = sample(8), walk = sample(39, 100), jog = sample(41, 100);
		expect(crawl.intervals.length).toBeGreaterThanOrEqual(4);
		expect(Math.max(...crawl.intervals) - Math.min(...crawl.intervals)).toBeLessThanOrEqual(2);
		expect(crawl.lift).toBeLessThan(walk.lift * .7);
		expect(walk.running).toBe(false);
		expect(jog.running).toBe(true);
		expect(walk.reach).toBeGreaterThan(8);
		expect(jog.reach).toBeGreaterThan(walk.reach * .8);
	} finally { model.dispose(); factory.dispose(); }
});

test('Kestrel replants clear of an uphill bank during diagonal strafing and the sprint handoff', async function () {
	const load = loadLocalMechs();
	const [factory] = await loadPlayableMechFamily('kestrel', playableMechUrl('kestrel'), null).finally(function () { load.mockRestore(); });
	if (!factory) throw new Error('Missing playable Kestrel');
	const remove = factory.install(); const model = factory.create();
	const vertices: { mesh: Mesh; point: Vector3 }[] = [];
	for (const side of ['left', 'right']) {
		const thigh = model.root.getObjectByName('rig_leg_' + side + '_thigh');
		if (!thigh) throw new Error('Missing Kestrel leg');
		thigh.traverse(function (mesh) {
			if (!(mesh instanceof Mesh)) return;
			const position = mesh.geometry.getAttribute('position');
			for (let i = 0; i < position.count; i++) vertices.push({ mesh, point: new Vector3().fromBufferAttribute(position, i) });
		});
	}
	const contract: Contract = { id: 'kestrel-bank', seed: 1, planetId: 'meridian', kind: 'demolition', tier: 2, employer: 'freeholds',
		opponent: 'combine', title: 'Kestrel bank', briefing: '', reward: 100, favor: 1, hostility: 1, requiredReputation: 0 };
	const dt = 1 / 60, uphill = Math.PI / 2;
	const sample = new Vector3();
	try {
		for (const offset of [0, Math.PI / 4, Math.PI / 15]) {
			const bankStart = offset ? 925 : 0;
			const height = (2200 - bankStart) * .42;
			const elevation = { xs: [0, 3600], ys: bankStart ? [0, bankStart, 2200] : [0, 2200],
				heights: new Float32Array(bankStart ? [0, 0, 0, 0, height, height] : [0, 0, height, height]), minHeight: 0, maxHeight: height };
			const terrain: FieldTerrain = { roads: [], obstacles: [], elevation };
			const map: MissionMap = { seed: 0, biome: 'badlands', width: 3600, height: 2200, drop: { x: 800, y: 650 },
				objective: { x: 800, y: 1700 }, extraction: { x: 600, y: 650 }, sites: [], landmarks: [], terrain };
			// Hold the starting leg angle under the cursor for the bank entries.
			// On the uniform slope, sweep toward the edge of the firing arc to
			// turn the legs out of a full forward bound at sprint speed.
			const state = createMissionState(contract, { frame: 'kestrel', map });
			state.enemies.length = 0;
			const p = state.player;
			p.angle = p.turret = uphill - offset;
			let maximumIntrusion = 0, runTicks = 0;
			for (let tick = 1; tick <= 320; tick++) {
				const bearing = offset ? uphill - offset : uphill + Math.max(0, Math.min(1, (tick - 110) / 90)) * 110 * Math.PI / 180;
				const range = offset ? 10 : 500;
				const aim = { x: p.x + range * Math.cos(bearing), y: p.y + range * Math.sin(bearing) };
				const controls: Controls = { drive: 0, turn: 0, stop: false, heading: uphill, throttleTarget: 1, aim, arcadeMouseAim: aim,
					sprint: true, fire: [false, false, false, false], coolant: false };
				coolingStep(state, controls, dt);
				movementStep(state, controls, dt);
				const context = state.authoredPose; const gait = context?.gait;
				if (!gait) throw new Error('Missing authored Kestrel gait');
				if (gait.running) runTicks++;
				model.root.position.set(p.x, groundHeight(terrain, p), p.y);
				model.pose(gait, p.turret, { recoil: 0, hit: 0, heat: 0, time: state.time, authoredPose: context, terrain });
				for (const { mesh, point } of vertices) {
					sample.copy(point).applyMatrix4(mesh.matrixWorld);
					maximumIntrusion = Math.max(maximumIntrusion, groundHeight(terrain, { x: sample.x, y: sample.z }) - sample.y);
				}
			}
			expect(p.y - map.drop.y).toBeGreaterThan(400);
			if (!bankStart) expect(runTicks).toBeGreaterThan(40);
			expect(state.authoredPose?.gait?.running).toBeUndefined();
			expect(maximumIntrusion).toBeLessThan(.75);
		}
	} finally { model.dispose(); remove(); factory.dispose(); }
});

test('steering late in a Maul walking step keeps its planned fore-aft placement', async function () {
	const load = loadLocalMechs();
	const [factory] = await loadPlayableMechFamily('maul', playableMechUrl('maul'), null).finally(function () { load.mockRestore(); });
	if (!factory) throw new Error('Missing playable Maul');
	try {
		const dt = 1 / 60; const distance = 41 * dt; // A brisk walk just below the run transition.
		const turn = getFrame('maul').turnRate * dt;
		let pose = factory.advancePose(undefined, { x: 0, y: 0, angle: 0 }, 0);
		let samples = 0;
		for (let tick = 1; tick <= 240; tick++) {
			const advance = function (angle: number) {
				const body = { x: pose.body.x + distance * Math.cos(angle), y: pose.body.y + distance * Math.sin(angle), angle };
				return factory.advancePose(pose, body, tick * dt);
			};
			const straight = advance(0); const swing = pose.gait?.swing;
			if (tick > 60 && swing && swing.elapsed > swing.duration * .92) {
				const forward = straight.gait?.feet[swing.index].x;
				const left = advance(turn).gait?.feet[swing.index].x;
				const right = advance(-turn).gait?.feet[swing.index].x;
				if (forward === undefined || left === undefined || right === undefined) throw new Error('Missing walking foot');
				// Mirrored turns steer the landing in opposite directions. Neither
				// direction should add a common forward shove just before contact.
				expect(Math.abs((left + right) / 2 - forward)).toBeLessThan(0.5);
				// Opposite snaps cancel in the average. Neither turn should
				// redirect a nearly planted boot by a large part of its stride.
				expect(Math.max(Math.abs(left - forward), Math.abs(right - forward))).toBeLessThan(4 * distance);
				samples++;
			}
			pose = straight;
		}
		expect(samples).toBeGreaterThan(3);
	} finally { factory.dispose(); }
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
