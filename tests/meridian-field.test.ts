import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createCombatRuntime } from '../src/combat-runtime';
import { createMeridianProgress, getChainStatus, MERIDIAN_DEED, MERIDIAN_FREIGHT, MERIDIAN_RESCUE, MERIDIAN_TITLE } from '../src/contract-chains';
import { hasTerrainRoute, terrainPathClear, terrainPointClear } from '../src/field-terrain';
import { meridianRadio } from '../src/meridian-field';
import { missionHostileCount, missionSpawn } from '../src/missions';
import { createMissionState, deathsStep, outcomeStep, spawningStep } from '../src/simulation';

const deploy = function (id: string) {
	const completed = id === MERIDIAN_RESCUE ? [] : id === MERIDIAN_FREIGHT ? [MERIDIAN_RESCUE] : [MERIDIAN_RESCUE, MERIDIAN_FREIGHT];
	const offer = getChainStatus({ ...createMeridianProgress(), completed })?.offers.find(function (step) { return step.contract.id === id; });
	if (!offer) throw new Error(`Missing chapter contract ${id}`);
	const state = createMissionState(offer.contract);
	const mission = state.mission;
	if (!mission?.meridian) throw new Error('Missing Meridian sortie');
	return { state, mission };
};

test('authored yards leave a driveable path to pickup and keep every deployed rig and the freight road clear of buildings', function () {
	for (const id of [MERIDIAN_RESCUE, MERIDIAN_FREIGHT, MERIDIAN_DEED, MERIDIAN_TITLE]) {
		const { mission: { map, contract } } = deploy(id);
		const terrain = map.terrain;
		if (!terrain) throw new Error('Missing yard terrain');
		expect(hasTerrainRoute(terrain, map.drop, map.objective, 45)).toBe(true);
		expect(hasTerrainRoute(terrain, map.objective, map.extraction, 45)).toBe(true);
		for (let index = 0; index < missionHostileCount(contract); index++) {
			const at = missionSpawn(contract, map, index);
			if (at.kind !== 'helicopter') expect(terrainPointClear(terrain, at, 45)).toBe(true);
		}
		if (contract.kind === 'escort') {
			const route = map.convoyRoute;
			if (!route) throw new Error('Missing dispatch road');
			expect(route.every(function (at, index) {
				const before = route[index - 1];
				return !before || terrainPathClear(terrain, before, at, 45);
			})).toBe(true);
		}
	}
});

test('Flint’s beacon cannot be charged before killing her pursuer, and extraction opens with the patrol still alive', function () {
	const { state, mission } = deploy(MERIDIAN_RESCUE);
	const hunter = state.enemies.find(function (enemy) { return enemy.id === mission.targetId; });
	if (!hunter) throw new Error('Missing pursuer');
	Object.assign(state.player, mission.map.objective);
	outcomeStep(state, 6);
	expect(mission.captureSites?.[0]?.holdTime).toBe(0);
	hunter.hp = 0;
	deathsStep(state);
	outcomeStep(state, 4);
	expect(mission.stage).toBe('active');
	outcomeStep(state, 1);
	expect(mission.stage).toBe('extract');
	expect(state.enemies.length).toBeGreaterThan(0);
	Object.assign(state.player, mission.map.extraction);
	outcomeStep(state, 3);
	expect(state.outcome).toBe('won');
});

test('filing starts on arrival and needs a live uplink for thirty seconds, with no B-17 kill requirement', function () {
	for (const loseUplink of [false, true]) {
		const { state, mission } = deploy(MERIDIAN_DEED);
		outcomeStep(state, 31);
		expect(mission.progress).toBe(0);
		Object.assign(state.player, mission.map.objective);
		spawningStep(state, 1 / 60);
		outcomeStep(state, 29);
		spawningStep(state, 1 / 60);
		expect(mission.stage).toBe('active');
		expect(state.enemies.find(function (enemy) { return enemy.id === mission.meridian?.b17Id; })?.catalog?.frameId).toBe('blackstep');
		if (loseUplink) state.relay = 0;
		outcomeStep(state, 1);
		if (loseUplink) {
			expect(state.outcome).toBe('lost');
			continue;
		}
		expect(mission.stage).toBe('extract');
		Object.assign(state.player, mission.map.extraction);
		outcomeStep(state, 3);
		expect(state.outcome).toBe('won');
		expect(mission.meridian?.b17Destroyed).toBeUndefined();
	}
});

test('a registry strike draws out B-17 once, exposes its reactor shutdown and records salvage only on its actual defeat', async function () {
	const { state: initial } = deploy(MERIDIAN_TITLE);
	const dt = 1 / 60, combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(dt).build();
	try {
		await world.initialize();
		const state = combat.attach(initial), mission = state.mission;
		if (!mission?.structure || !mission.meridian) throw new Error('Missing registry');
		combat.setEnabled(true);
		world.update(dt);
		expect(mission.meridian.b17Id).toBeUndefined();
		for (const enemy of state.enemies) enemy.hp = 0;
		mission.structure.hp = 0;
		world.update(dt);
		expect(mission.stage).toBe('extract');
		const boss = state.enemies.find(function (enemy) { return enemy.id === mission.meridian?.b17Id; });
		if (!boss) throw new Error('Missing B-17');
		expect(mission.meridian.b17Destroyed).toBeUndefined();
		Object.assign(state.player, { x: 3530, y: 1700 });
		for (let i = 0; i < 10 / dt && !boss.reactor?.overheated; i++) world.update(dt);
		expect(boss.reactor?.overheated).toBe(true);
		world.update(dt);
		expect(meridianRadio(state)).toContain('shutdown');
		boss.hp = 0;
		world.update(dt);
		world.update(dt);
		expect(mission.meridian.b17Destroyed).toBe(true);
		expect(state.enemies).toHaveLength(0);
		expect(state.wrecks.some(function (wreck) { return wreck.rig?.frame === 'blackstep'; })).toBe(true);
	} finally { await world.dispose(); }
});
