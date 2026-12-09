import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createCombatRuntime } from '../src/combat-runtime';
import { stockPackage } from '../src/hardpoints';
import { missionPickup, type Contract } from '../src/campaign-types';
import { terrainPathClear } from '../src/field-terrain';
import { generateMissionMap } from '../src/missions';
import { createMissionState, distance, outcomeStep, step, type Controls } from '../src/simulation';

const escort: Contract = {
	id: 'situation-sim', seed: 317, planetId: 'galeward', kind: 'escort', tier: 1, fieldLayout: 'spread-sites',
	employer: 'freeholds', opponent: 'combine', title: 'Run the freight column', briefing: '', reward: 1800, favor: 8, hostility: 6, requiredReputation: 0,
};
const idle: Controls = { drive: 0, turn: 0, stop: false, fire: [false, false, false, false], coolant: false, aim: { x: 0, y: 0 } };

test('each surveyed convoy lane has room for the full vehicle through every biome', function () {
	for (const planetId of ['meridian', 'cinder', 'borealis', 'brackwater', 'elderholt', 'galeward', 'iolith'] as const) {
		for (const seed of [13, 317, 3441, 12592]) {
			const map = generateMissionMap({ ...escort, planetId, seed }), road = map.convoyRoute, terrain = map.terrain;
			if (!road?.length || !terrain) throw new Error('Missing convoy road');
			expect(road.at(-1)).toEqual(map.objective);
			expect(road[0]).toEqual(map.sites[0]);
			expect(road.every(function (point, index) {
				const previous = road[index - 1];
				return !previous || terrainPathClear(terrain, previous, point, 35);
			})).toBe(true);
		}
	}
});

test('dispatch releases an independent column; one disabled hauler still leaves a normal extraction open', function () {
	const state = createMissionState(escort), mission = state.mission;
	const convoy = mission?.convoy, dispatch = mission?.map.convoyRoute?.[0];
	if (!mission || !convoy || !dispatch) throw new Error('Missing convoy');
	const [lead, second, third] = convoy.haulers;
	if (!lead || !second || !third) throw new Error('Expected three haulers');
	outcomeStep(state, 30);
	expect(convoy.released).toBe(false);
	Object.assign(state.player, dispatch);
	outcomeStep(state, 1 / 60);
	expect(convoy.released).toBe(true);
	Object.assign(state.player, mission.map.drop);
	const before = { x: lead.x, y: lead.y };
	third.hp = 0;
	outcomeStep(state, 5);
	expect(distance(lead, before)).toBeGreaterThan(200);
	outcomeStep(state, 230);
	expect([lead.delivered, second.delivered, third.delivered]).toEqual([true, true, false]);
	expect(mission.stage).toBe('extract');
	expect(state.outcome).toBe('playing');
	Object.assign(state.player, missionPickup(mission));
	outcomeStep(state, 3);
	expect(state.outcome).toBe('won');
});

test('garrisons engage the freight column and can fail a living pilot who abandons it', function () {
	const state = createMissionState(escort), mission = state.mission, convoy = mission?.convoy;
	const dispatch = mission?.map.convoyRoute?.[0];
	if (!mission || !convoy || !dispatch) throw new Error('Missing convoy');
	Object.assign(state.player, dispatch);
	outcomeStep(state, 1 / 60);
	Object.assign(state.player, mission.map.drop);
	for (let i = 0; i < 12_000 && state.outcome === 'playing'; i++) step(state, idle, 1 / 60);
	expect(state.outcome).toBe('lost');
	expect(state.player.hp).toBe(100);
	expect(convoy.haulers.filter(function (hauler) { return hauler.hp <= 0; })).toHaveLength(2);
	expect(mission.stage).toBe('active');
});

test('a wingmate ordered to guard the freight column stays with moving haulers when the pilot leaves', async function () {
	const dt = 1 / 60, combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(dt).build();
	try {
		await world.initialize();
		const initial = createMissionState(escort, { squadmates: [{ pilotId: 'kite', callsign: 'Kite', specialty: 'skirmisher',
			frameId: 'kestrel', ...stockPackage('kestrel'), integrity: 100 }] });
		const state = combat.attach(initial), mission = state.mission;
		const dispatch = mission?.map.convoyRoute?.[0], truck = mission?.convoy?.haulers[0], mate = state.squadmates[0];
		if (!mission || !dispatch || !truck || !mate) throw new Error('Missing escort squad');
		Object.assign(state.player, dispatch);
		Object.assign(mate, dispatch);
		combat.setControls(function () { return idle; });
		expect(combat.applySquadOrders(state, [{ pilotId: mate.pilotId, order: { kind: 'guard-convoy' } }])).toBe(true);
		combat.setEnabled(true);
		world.update(dt);
		Object.assign(state.player, mission.map.drop);
		for (let i = 0; i < 30 * 60; i++) world.update(dt);
		expect(mission.convoy?.released).toBe(true);
		expect(distance(mate, state.player)).toBeGreaterThan(1500);
		expect(distance(mate, truck)).toBeLessThan(350);
		expect(mate.shotsFired).toBeGreaterThan(0);
	} finally { world.dispose(); }
});
