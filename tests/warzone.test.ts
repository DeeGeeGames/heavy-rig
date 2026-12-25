import { expect, test } from 'bun:test';
import { pointInSquadSight } from '../src/battlefield-fog';
import { acceptContract, commitOperations, createCampaign, fieldLeadFee, getContracts, MAX_CREDITS, parseSavedCompany, settleContract, stageOperation } from '../src/campaign';
import type { MissionMap } from '../src/campaign-types';
import { deploymentFee } from '../src/deployment-fees';
import { missionObjective } from '../src/missions';
import { situationContract } from '../src/situation-sim';
import { artilleryStep, createMissionState, deathsStep, enemiesStep, outcomeStep, spawningStep, type PresetEnemyKind, type Unit } from '../src/simulation';
import { warzoneBonus } from '../src/warzone';

const flat: MissionMap = { seed: 4, biome: 'steppe', width: 3200, height: 2600,
	drop: { x: 400, y: 300 }, objective: { x: 1800, y: 1600 }, extraction: { x: 600, y: 2000 }, sites: [], landmarks: [] };
const combat = function () {
	const contract = situationContract({ kind: 'clearance', warzone: true, tier: 1, planetId: 'galeward', frame: 'kestrel', wing: [] }, flat.seed);
	return createMissionState(contract, { map: flat });
};
const target = function (id: number, kind: PresetEnemyKind): Unit {
	return { id, kind, x: 1200, y: 1000, angle: 0, hp: 1, maxHp: 100, cooldown: 1, heavy: false };
};

test('a fortified Warzone keeps dispatching mobile units when fixed guns engage and spent patrols withdraw', function () {
	const contract = situationContract({ kind: 'clearance', warzone: true, tier: 10, planetId: 'galeward', frame: 'kestrel', wing: [] }, 0);
	const state = createMissionState(contract);
	enemiesStep(state, 1 / 60);
	const guns = state.enemies.filter(function (enemy) { return enemy.kind === 'artillery' && enemy.engaged; });
	expect(guns.length).toBeGreaterThanOrEqual(6);
	const spent = { ...target(state.nextId++, 'tank'), x: state.player.x + 3000, y: state.player.y, loadout: [], engaged: true };
	state.enemies.push(spent);
	state.spawnIn = 0;
	spawningStep(state, 1 / 60);
	expect(state.warnings.length).toBeGreaterThan(0);
	expect(guns.every(function (gun) { return state.enemies.includes(gun); })).toBe(true);
	expect(state.enemies).not.toContain(spent);
	expect(state.kills).toBe(0);
	expect(state.mission?.progress).toBe(0);
});

test('only squad kills past the quota earn bounties, including a multi-kill across the threshold and fighting during evacuation', function () {
	const state = combat();
	const mission = state.mission;
	if (!mission?.warzone) throw new Error('Missing Warzone');
	mission.progress = mission.required - 1;
	const impact = { x: 1200, y: 1000, duration: 1, life: .1, radius: 100, damage: 100 };
	state.enemies = [target(80, 'tank')];
	state.strikes = [{ ...impact, id: 90, emplacement: { firedAt: 0, origin: { ...impact, elevation: 0 }, direction: { x: 0, y: 0, elevation: 1 } } }];
	artilleryStep(state, .2);
	deathsStep(state);
	outcomeStep(state, .1);
	expect(state.kills).toBe(1);
	expect(mission.stage).toBe('active');
	expect(mission.progress).toBe(mission.required - 1);

	state.enemies = [target(81, 'tank'), target(82, 'tank'), target(83, 'striker'), { ...target(84, 'tank'), x: 2500 }];
	state.strikes = [{ ...impact, id: 91, friendly: true, squadmateId: 'flint' }];
	artilleryStep(state, .2);
	deathsStep(state);
	outcomeStep(state, 1 / 60);
	expect(mission.stage).toBe('extract');
	expect(mission.warzone.extraKills).toEqual({ tank: 1, striker: 1 });
	expect(missionObjective(state)).toContain('Evac open');

	state.spawnIn = 0;
	spawningStep(state, 1 / 60);
	expect(state.warnings.map(function (warning) { return warning.kind; })).toEqual(['tank', 'helicopter']);
	spawningStep(state, 5);
	const arrivals = state.enemies.filter(function (enemy) { return enemy.engaged; });
	expect(arrivals.map(function (enemy) { return enemy.kind; })).toEqual(['tank', 'helicopter']);
	for (const enemy of arrivals) expect(pointInSquadSight(state, enemy)).toBe(false);
	Object.assign(state.player, flat.extraction);
	outcomeStep(state, 1);
	expect(state.outcome).toBe('playing');
	state.strikes = [{ ...impact, id: 92, x: 2500, friendly: true }];
	artilleryStep(state, .2);
	deathsStep(state);
	outcomeStep(state, 2);
	expect(state.outcome).toBe('won');
	expect(mission.warzone.extraKills).toEqual({ tank: 2, striker: 1 });
	expect(warzoneBonus(mission.warzone.extraKills)).toBe(940);
});

test('extraction pays the live contract bonus exactly once and preserves the per-type ledger in the saved operations debrief', function () {
	const starter = createCampaign(10, 'career');
	const offer = getContracts(starter).find(function (contract) { return contract.warzone; });
	if (!offer) throw new Error('Missing opening Warzone');
	const launched = commitOperations(stageOperation(starter, offer.id));
	expect(launched.active).toEqual(offer);
	expect(launched.credits).toBe(starter.credits - deploymentFee(starter, launched.lineup));
	expect(offer.nonState).toBeDefined();
	expect(launched.reputation).toEqual(starter.reputation);
	const claim = { contractId: offer.id, kills: { helicopter: 2, tank: 1 } };
	const base = offer.reward + fieldLeadFee(offer);
	const returned = settleContract(launched, true, claim);
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(returned)));
	if (!saved) throw new Error('Warzone result failed to reload');
	expect(saved.credits - launched.credits).toBe(base + 370);
	expect(saved.lastResult?.territory).toBeUndefined();
	expect(saved.universe.influence).toEqual(starter.universe.influence);
	expect(saved.reputation).toEqual({ ...starter.reputation, [offer.employer]: offer.favor });
	expect(saved.lastOperationDay?.[0]).toMatchObject({ payout: base + 370, warzoneBonus: { paid: 370, kills: claim.kills } });
	expect(settleContract(saved, true, claim)).toBe(saved);
	const failed = parseSavedCompany(JSON.parse(JSON.stringify(settleContract(launched, false, claim))));
	expect(failed?.lastResult).toMatchObject({ won: false, payout: 0 });
	expect(failed?.credits).toBe(launched.credits);
	expect(failed?.reputation).toEqual(starter.reputation);
	expect(settleContract(launched, true, { ...claim, contractId: 'previous-sortie' }).lastResult?.payout).toBe(base);

	const capped = settleContract({ ...acceptContract(starter, offer.id), credits: MAX_CREDITS - offer.reward - 12 }, true, claim);
	expect(capped.credits).toBe(MAX_CREDITS);
	expect(capped.lastResult?.warzoneBonus?.paid).toBe(12);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(capped)))?.lastResult).toEqual(capped.lastResult);
	// Keep the two copies consistent so rejection depends on the result itself.
	for (const edit of [
		{ warzoneBonus: { kills: { helicopter: 1 }, paid: 370 } },
		{ territory: { employerDelta: 1, opponentDelta: -1 } },
		{ diplomaticChanges: { combine: -2 } },
	]) {
		const tampered = { ...returned.lastResult, ...edit };
		expect(parseSavedCompany({ ...returned, lastResult: tampered, lastOperationDay: [tampered] })).toBeUndefined();
	}
});

test('an extended Warzone keeps dispatching after dozens of kills without filling the field or losing permanent gun foundations', function () {
	const state = combat();
	const mission = state.mission;
	if (!mission?.warzone) throw new Error('Missing Warzone');
	mission.stage = 'extract';
	mission.progress = mission.required;
	state.enemies = [];
	const foundation = { kind: 'artillery', x: 2000, y: 800, angle: 0 } as const;
	state.wrecks = [foundation];
	const arrivals = new Set<string>();
	for (let section = 0; section < 28; section++) {
		state.spawnIn = 0;
		state.time += 32;
		spawningStep(state, 1 / 60);
		spawningStep(state, 24);
		expect(state.enemies.length).toBeLessThanOrEqual(6);
		for (const enemy of state.enemies) arrivals.add(enemy.kind);
		if (state.enemies.length >= 6) {
			const sent = state.spawned;
			state.spawnIn = 0;
			spawningStep(state, 1 / 60);
			expect(state.spawned).toBe(sent);
			for (const enemy of state.enemies) enemy.hp = 0;
			deathsStep(state);
		}
	}
	expect(state.kills).toBeGreaterThan(48);
	expect(arrivals).toContain('siege');
	expect(state.wrecks).toContain(foundation);
	expect(state.wrecks.length).toBeLessThanOrEqual(41);
	expect(mission.stage).toBe('extract');
});
