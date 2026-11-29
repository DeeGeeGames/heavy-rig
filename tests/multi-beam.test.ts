import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { Mesh, Scene, Vector3, type Object3D } from 'three';
import { getWeapon } from '../src/arsenal';
import { loadedMounts } from '../src/combat-resources';
import { createCombatRuntime } from '../src/combat-runtime';
import { createCampaign, getContracts } from '../src/campaign';
import { createMissionState, createState, weaponsStep, type Controls } from '../src/simulation';
import { createWorldObjects } from '../src/world-3d';
import { createCuttingLasers } from '../src/cutting-laser';
import { holdTriggers } from './weapon-ticks';

const idle: Controls = { drive: 0, turn: 0, stop: false, aim: { x: 1100, y: 780 }, fire: [false, false, false, false], coolant: false };
const fire: Controls = { ...idle, targetId: 1, fire: [false, false, true, true] };
const scenario = function () {
	const state = createState({ frame: 'warden-b' }); state.spawnIn = 3600; state.player.turret = 0;
	state.loadout = loadedMounts([null, null, 'laser', 'laser']);
	state.enemies.push({ id: state.nextId++, x: 1100, y: 780, angle: 0, hp: 1000, maxHp: 1000, cooldown: 3600, heavy: false, kind: 'scout' });
	return state;
};

test('simultaneous lasers retain sparse mount slots and apply damage and heat once per firing mount', function () {
	const state = scenario(); const target = state.enemies[0]; if (!target) throw new Error('Missing target');
	const laser = getWeapon('laser');
	holdTriggers(state, fire, 29);
	expect(state.laserIgnitions.map(function (charge) { return charge.slot; })).toEqual([2, 3]);
	expect(state.beam).toBeUndefined(); expect(target.hp).toBe(1000); expect(state.player.heat).toBe(0);
	weaponsStep(state, fire, 1 / 60);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([2, 3]);
	expect(target.hp).toBe(1000); expect(state.player.heat).toBe(0);
	weaponsStep(state, fire, 1 / 60);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([2, 3]);
	expect(state.beam).toBe(state.beams[0]);
	expect(target.hp).toBeCloseTo(1000 - laser.damage * 2 / 60, 8);
	expect(state.player.heat).toBeCloseTo(laser.heat * 2 / 60, 8);
	expect(state.loadout.map(function (mount) { return mount.rounds; })).toEqual([0, 0]);
	weaponsStep(state, { ...idle, fire: [false, false, false, true] }, 1 / 60);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([3]);
	weaponsStep(state, idle, 1 / 60);
	expect(state.beams).toEqual([]); expect(state.beam).toBeUndefined(); expect(state.laserIgnitions).toEqual([]);
});

test('releasing a partial ARC charge restarts only that mount and charges heat and damage for the live fraction of a step', function () {
	const state = scenario(); const target = state.enemies[0]; if (!target) throw new Error('Missing target');
	const laser = getWeapon('laser'); const dt = 1 / 60;
	holdTriggers(state, fire, 28);
	weaponsStep(state, { ...fire, fire: [false, false, false, true] }, dt);
	expect(state.laserIgnitions.map(function (charge) { return charge.slot; })).toEqual([3]);
	expect(state.beams).toHaveLength(0); expect(target.hp).toBe(1000);

	weaponsStep(state, fire, dt * 1.5);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([3]);
	expect(target.hp).toBeCloseTo(1000 - laser.damage * dt / 2, 8);
	expect(state.player.heat).toBeCloseTo(laser.heat * dt / 2, 8);
	holdTriggers(state, fire, 28);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([3]);
	const hp = target.hp, heat = state.player.heat;
	weaponsStep(state, fire, dt);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([2, 3]);
	expect(target.hp).toBeCloseTo(hp - laser.damage * dt * 1.5, 8);
	expect(state.player.heat).toBeCloseTo(heat + laser.heat * dt * 1.5, 8);
});

test('a laser reaching the shared heat lock prevents later mounts from dealing damage or retaining a beam', function () {
	const state = scenario(); state.player.heat = 99.8;
	const target = state.enemies[0]; if (!target) throw new Error('Missing target');
	holdTriggers(state, fire, 30);
	weaponsStep(state, fire, 1 / 60);
	expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([2]);
	expect(target.hp).toBeCloseTo(1000 - getWeapon('laser').damage / 60, 8);
	expect(state.player.overheated).toBe(true); expect(state.stats.overheats).toBe(1);
	const hp = target.hp;
	weaponsStep(state, fire, 1 / 60);
	expect(state.beams).toEqual([]); expect(state.laserIgnitions).toEqual([]); expect(target.hp).toBe(hp); expect(state.stats.overheats).toBe(1);
});

test('ECS beam feedback stays authoritative through pause, resource replacement, and mission replacement', async function () {
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	try {
		await world.initialize();
		const state = combat.attach(scenario()); combat.setControls(function () { return fire; }); combat.setEnabled(true);
		for (let tick = 0; tick < 12; tick++) world.update(1 / 60);
		expect(state.laserIgnitions.map(function (charge) { return charge.slot; })).toEqual([2, 3]);
		expect(state.beams).toHaveLength(0);
		const snapshot = JSON.stringify(state); combat.setEnabled(false);
		for (let tick = 0; tick < 60; tick++) world.update(1 / 60);
		expect(JSON.stringify(state)).toBe(snapshot);
		combat.setEnabled(true);
		for (let tick = 0; tick < 17; tick++) world.update(1 / 60);
		expect(state.beams).toHaveLength(0);
		world.update(1 / 60);
		expect(state.beams.map(function (beam) { return beam.slot; })).toEqual([2, 3]);
		expect(state.beams).toBe(world.getResource('combatFeedback').beams);
		world.addResource('combatFeedback', { ...world.getResource('combatFeedback'), beams: [{ slot: 3, x: 1200, y: 700 }] });
		expect(state.beam).toBe(state.beams[0]); expect(state.beam?.x).toBe(1200);
		state.beam = undefined; expect(world.getResource('combatFeedback').beams).toEqual([]);
		const next = combat.attach(scenario());
		expect(next.beams).toEqual([]); expect(next.beam).toBeUndefined(); expect(next.laserIgnitions).toEqual([]);
		combat.setEnabled(true); world.update(1 / 60);
		expect(next.beams).toHaveLength(0); expect(next.laserIgnitions).toHaveLength(2);
	} finally { await world.dispose(); }
});

const beamEnds = function (value: Object3D | undefined): readonly [Vector3, Vector3] {
	const halo = value?.children[0]; if (!(halo instanceof Mesh)) throw new Error('Missing beam mesh');
	return [new Vector3(0, -0.5, 0).applyMatrix4(halo.matrixWorld), new Vector3(0, 0.5, 0).applyMatrix4(halo.matrixWorld)];
};

test('the muzzle orb unfolds into a contact-free partial shaft, cancels on release, and hands off to the live beam', function () {
	const state = scenario(), lasers = createCuttingLasers();
	const view = lasers.root.getObjectByName('laser-2');
	const orb = view?.getObjectByName('laser-muzzle-orb'), impact = view?.getObjectByName('laser-contact');
	if (!view || !orb || !impact) throw new Error('Missing ARC view');
	const advance = function (input: Controls, ticks: number) {
		holdTriggers(state, input, ticks);
		state.time += ticks / 60;
		lasers.update(state, []); lasers.root.updateMatrixWorld(true);
	};
	try {
		advance(fire, 24);
		expect(orb.visible).toBe(true); expect(view.children[0]?.visible).toBe(false); expect(impact.visible).toBe(false);
		advance(fire, 5);
		const [origin, partial] = beamEnds(view);
		const charge = state.laserIgnitions.find(function (entry) { return entry.slot === 2; });
		if (!charge) throw new Error('Missing charging mount');
		const contact = new Vector3(charge.x, charge.elevation, charge.y);
		expect(view.children[0]?.visible).toBe(true);
		expect(partial.distanceTo(origin)).toBeGreaterThan(0);
		expect(partial.distanceTo(origin)).toBeLessThan(contact.distanceTo(origin)); expect(impact.visible).toBe(false);
		advance(idle, 1);
		expect(view.visible).toBe(false);
		advance(fire, 30);
		expect(orb.visible).toBe(true); expect(impact.visible).toBe(true);
		expect(beamEnds(view)[1].distanceTo(contact)).toBeLessThan(1e-6);
		advance(fire, 7);
		expect(orb.visible).toBe(false); expect(view.children[0]?.visible).toBe(true);
	} finally { lasers.dispose(); }
});

test('beam rendering follows each exact muzzle slot and clears every beam on restart', function () {
	const scene = new Scene(); const world = createWorldObjects(scene); const state = createState();
	const muzzles = [new Vector3(900, 40, 780), new Vector3(910, 60, 790), new Vector3(920, 80, 800), new Vector3(930, 100, 810)];
	state.beams = [{ slot: 1, x: 1200, y: 700, elevation: 112 }, { slot: 3, x: 1250, y: 710 }];
	try {
		world.update(state, { muzzles, exhaust: undefined }); scene.updateMatrixWorld(true);
		expect(scene.getObjectByName('laser')?.visible).toBe(false);
		expect(scene.getObjectByName('laser-2')?.visible).toBe(false);
		for (const endpoint of state.beams) {
			const beam = scene.getObjectByName(`laser-${endpoint.slot}`); const muzzle = muzzles[endpoint.slot];
			if (!muzzle) throw new Error('Missing muzzle');
			expect(beam?.visible).toBe(true);
			const [origin, impact] = beamEnds(beam);
			expect(origin.distanceTo(muzzle)).toBeLessThan(1e-6);
			expect(impact.distanceTo(new Vector3(endpoint.x, endpoint.elevation ?? 42, endpoint.y))).toBeLessThan(1e-6);
		}
		world.update(createState());
		for (const name of ['laser', 'laser-1', 'laser-2', 'laser-3']) expect(scene.getObjectByName(name)?.visible).toBe(false);
	} finally { world.dispose(); world.dispose(); }
	expect(scene.children).toHaveLength(0);
});

test('a squadmate firing the same laser slot as the player retains its own beam origin', function () {
	const contract = getContracts(createCampaign(12))[0];
	if (!contract) throw new Error('Missing contract');
	const state = createMissionState(contract, { squadmates: [{ pilotId: 'flint', callsign: 'Flint', specialty: 'marksman', frameId: 'warden-b', loadout: [null, null, 'laser', null], reserves: [0, 0, 0, 0], integrity: 100 }] });
	const scene = new Scene(); const world = createWorldObjects(scene);
	state.beams = [
		{ slot: 2, x: 1150, y: 500, elevation: 40, origin: { x: 940, y: 470, elevation: 62 }, squadmateId: 'flint' },
		{ slot: 2, x: 1100, y: 500, elevation: 42, origin: { x: 930, y: 600, elevation: 54 } },
	];
	try {
		world.update(state); scene.updateMatrixWorld(true);
		const playerBeam = scene.getObjectByName('laser-2'); const mateBeam = scene.getObjectByName('squad-laser-flint-2');
		expect(playerBeam?.visible).toBe(true); expect(mateBeam?.visible).toBe(true);
		expect(beamEnds(playerBeam)[0].distanceTo(new Vector3(930, 54, 600))).toBeLessThan(1e-6);
		expect(beamEnds(mateBeam)[0].distanceTo(new Vector3(940, 62, 470))).toBeLessThan(1e-6);
		world.update(createState());
		expect(scene.getObjectByName('squad-laser-flint-2')).toBeUndefined();
		expect(playerBeam?.visible).toBe(false);
	} finally { world.dispose(); }
});

test('a cut cools at the struck surface when the emitter sweeps into open air or releases', function () {
	const scene = new Scene(); const world = createWorldObjects(scene); const state = createState();
	const hit = { slot: 0, owner: 7, origin: { x: 40, y: 60, elevation: 45 }, x: 1340, y: 60, elevation: 45, contact: true };
	try {
		state.beams = [hit]; world.update(state);
		const beam = scene.getObjectByName('hostile-laser-7-0');
		const contact = beam?.getObjectByName('laser-contact');
		if (!beam || !contact) throw new Error('Missing hostile cutting laser');
		expect(contact.visible).toBe(true);
		state.time += 0.1;
		state.beams = [{ ...hit, x: 900, y: 580, contact: false }];
		world.update(state);
		expect(contact.position.toArray()).toEqual([1340, 45, 60]);
		state.time += 0.1; state.beams = []; world.update(state);
		expect(beam.children[0]?.visible).toBe(false);
		expect(contact.visible).toBe(true);
		state.time += 0.5; world.update(state);
		expect(scene.getObjectByName(beam.name)).toBeUndefined();
		state.beams = [{ ...hit, x: 800, contact: false }]; world.update(state);
		expect(scene.getObjectByName(beam.name)?.getObjectByName('laser-contact')?.visible).toBe(false);
	} finally { world.dispose(); }
});
