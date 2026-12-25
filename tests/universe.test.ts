import { describe, expect, test } from 'bun:test';
import { type Campaign, acceptContract, createCampaign, getContracts, parseCampaign, parseSavedCompany, settleContract, travelTo } from '../src/campaign';
import type { FactionId } from '../src/campaign-types';
import { advanceDays } from '../src/company';
import { localRoutes, applyMissionInfluence, FACTION_IDS, FRONT_RANGE_LY, getJumpRoute, getPlanet, getSystemIntel, leadingFaction, missionInfluenceDelta, PLANETS, settleMissionTerritory, territoryScores } from '../src/universe';
import { strategicBriefing } from '../src/strategic-impact';

describe('territory campaign', function () {
	test('jump fares include the last light-year of each band and charge the same price in either direction', function () {
		for (const [origin, destination, distanceLy, fare] of [
			['meridian', 'meridian', 0, 0],
			['cinder', 'system-3', 25, 250],
			['meridian', 'system-1', 26, 500],
			['system-0', 'system-152', 179, 2000],
		] as const) {
			expect(getJumpRoute(origin, destination)).toEqual({ distanceLy, fare });
			expect(getJumpRoute(destination, origin)).toEqual({ distanceLy, fare });
		}
	});

	test('every system is within one-leg reach of a continuous route, with six viable powers and safe starter work', function () {
		expect(PLANETS.length).toBe(160);
		expect(new Set(PLANETS.map(function (world) { return world.name; })).size).toBe(PLANETS.length);
		const reachable = new Set<Campaign['planetId']>(['meridian']);
		for (const world of reachable) for (const route of localRoutes(world)) reachable.add(route.id);
		expect(reachable.size).toBe(PLANETS.length);
		for (const seed of [0, 202, 317, 0x7fffffff, 0xffffffff]) {
			const campaign = createCampaign(seed);
			const intel = PLANETS.map(function (world) { return getSystemIntel(campaign, world.id); });
			for (const id of FACTION_IDS) expect(intel.some(function (system) { return system.owner === id && !system.conflict; })).toBe(true);
			expect(intel.some(function (system) { return system.conflict; })).toBe(true);
			expect(getSystemIntel(campaign, 'meridian').tiers).toEqual([1, 2]);
			expect(getContracts(campaign).some(function (job) { return job.tier === 1; })).toBe(true);
			const restored = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
			if (!restored) throw new Error('Failed to restore chart');
			expect(intel).toEqual(PLANETS.map(function (world) { return getSystemIntel(restored, world.id); }));
		}
	});

	test('new companies can start under different dominant powers with connected supply lines', function () {
		const dominant = new Set<FactionId>();
		for (const seed of [0, 1, 2, 488, 489]) {
			const war = createCampaign(seed, 'career').universe.war;
			if (!war) throw new Error('Missing starting garrisons');
			expect(createCampaign(seed, 'campaign').universe.war).toEqual(war);
			for (const faction of FACTION_IDS) {
				const holdings = war.territories.filter(function (port) { return port.owner === faction; });
				const home = holdings[0];
				if (!home) throw new Error(`No starting port for ${faction}`);
				const connected = new Set([home.planetId]);
				for (const port of connected) {
					for (const route of localRoutes(port)) {
						if (route.distanceLy <= FRONT_RANGE_LY && war.territories[route.index]?.owner === faction) connected.add(route.id);
					}
				}
				expect(connected.size).toBe(holdings.length);
				// The diplomacy system treats 36 holdings as a coalition threat.
				if (holdings.length >= 36) dominant.add(faction);
			}
		}
		expect(dominant.size).toBeGreaterThan(1);
	});

	test('any power can hold Meridian or start surrounded in the interior', function () {
		const starters = new Set<FactionId>(), surrounded = new Set<FactionId>();
		for (const seed of [7, 12, 19, 24, 31, 40, 51, 94]) {
			const company = createCampaign(seed, 'career');
			const owner = getSystemIntel(company, 'meridian').owner;
			starters.add(owner);
			expect(getContracts(company).some(function (job) { return job.employer === owner && job.tier === 1; })).toBe(true);
			const border = new Set<FactionId>();
			for (let i = 0; i <= 100; i++) {
				for (const [x, y] of [[0, i], [100, i], [i, 0], [i, 100]] as const) {
					border.add(leadingFaction(territoryScores(company, x, y)));
				}
			}
			for (const id of FACTION_IDS) {
				const holdings = company.universe.war?.territories.filter(function (port) { return port.owner === id; });
				if (holdings?.length && holdings.length <= 18 && !border.has(id)) surrounded.add(id);
			}
		}
		expect(starters.size).toBe(FACTION_IDS.length);
		expect(surrounded.size).toBe(FACTION_IDS.length);
	});

	test('local work respects danger bands, distinguishes independent forces and targets the actual front', function () {
		for (const seed of [1, 317, 0xffffffff]) {
			const campaign = createCampaign(seed);
			for (const world of PLANETS) {
				expect(world.x > 0 && world.x < 100 && world.y > 0 && world.y < 100).toBe(true);
				const intel = getSystemIntel(campaign, world.id);
				const contracts = getContracts(campaign, world.id);
				expect(contracts.length).toBeGreaterThan(0);
				for (const contract of contracts) {
					expect(intel.tiers).toContain(contract.tier);
					expect(intel.participants).toContain(contract.employer);
					expect(strategicBriefing(contract).length).toBeGreaterThan(0);
					if (!intel.conflict) {
						expect(contract.nonState).toBeDefined();
						expect(contract.hostility).toBe(0);
						expect(contract.strategy).toBeUndefined();
						continue;
					}
					const impact = contract.strategy?.impact;
					if (impact === undefined) throw new Error('Military posting has no strategic impact');
					expect(Number.isInteger(impact)).toBe(true);
					expect(impact).toBeGreaterThanOrEqual(contract.tier <= 3 ? 10 : 20);
					expect(impact).toBeLessThanOrEqual(contract.tier <= 3 ? 30 : contract.tier <= 6 ? 40 : 50);
					expect(contract.employer).not.toBe(contract.opponent);
					expect(intel.participants).toContain(contract.opponent);
				}
			}
		}
	});

	test('wins can change control, losses help the opponent, and influence survives reload', function () {
		const world = getPlanet('system-102');
		const campaign = { ...createCampaign(2), planetId: world.id, companyReputation: 400_000 };
		const contract = getContracts(campaign).find(function (entry) { return entry.employer !== getSystemIntel(campaign, world.id).owner; });
		if (!contract) throw new Error('Missing counteroffensive');
		const before = territoryScores(campaign, world.x, world.y);
		const accepted = acceptContract(campaign, contract.id);
		const won = settleContract(accepted, true); const lost = settleContract(accepted, false);
		expect(territoryScores(won, world.x, world.y)[contract.employer]).toBeGreaterThan(before[contract.employer]);
		expect(territoryScores(lost, world.x, world.y)[contract.opponent]).toBeGreaterThan(before[contract.opponent]);
		expect(parseCampaign(JSON.stringify(won))).toEqual(won);
		let universe = campaign.universe;
		for (let index = 0; index < 12; index++) universe = applyMissionInfluence(universe, world.id, contract.employer, contract.opponent, true);
		expect(getSystemIntel({ ...campaign, universe }, world.id).owner).toBe(contract.employer);
		expect(universe.influence).toHaveLength(2);
		expect(universe.influence.every(function (entry) { return Math.abs(entry.value) <= 18; })).toBe(true);
		expect(campaign.universe.influence).toEqual([]);
	});

	test('calendar movement updates live offers while accepted terms remain frozen', function () {
		const campaign = createCampaign(317); const later = advanceDays(campaign, 25);
		expect(later.universe.war?.reports.length).toBeGreaterThan(0);
		expect(getContracts(later).map(function (job) { return job.id; })).not.toEqual(getContracts(campaign).map(function (job) { return job.id; }));
		const offer = getContracts(campaign)[0]; if (!offer) throw new Error('Missing offer');
		const accepted = advanceDays(acceptContract(campaign, offer.id), 30);
		expect(accepted.active).toEqual(offer);
		expect(parseCampaign(JSON.stringify(accepted))).toEqual(accepted);
		const remote = PLANETS.find(function (world) { return world.id.startsWith('system-'); });
		if (!remote) throw new Error('Missing generated world');
		const traveled = travelTo(campaign, remote.id);
		expect(parseCampaign(JSON.stringify(traveled))).toEqual(traveled);
	});

	test('the debrief records a captured supply base and no territorial claim for non-state work', function () {
		const company = { ...createCampaign(2, 'career'), planetId: 'system-102' as const, companyReputation: 400_000 };
		const counter = getContracts(company).find(function (job) { return job.employer === 'accord'; });
		if (!counter) throw new Error('Missing counteroffensive');
		const active = acceptContract(company, counter.id);
		expect(settleContract(active, true).lastResult?.front).toMatchObject({ ownerBefore: 'exchange', ownerAfter: 'accord' });
		expect(settleContract(active, false).lastResult?.front).toBeUndefined();
		const fresh = createCampaign(2, 'career'), local = getContracts(fresh)[0];
		if (!local?.nonState) throw new Error('Missing security job');
		const security = settleContract(acceptContract(fresh, local.id), true);
		expect(security.lastResult?.territory).toBeUndefined();
		expect(security.universe.influence).toEqual([]);
	});

	test('rated wins and withdrawals scale monotonically, and the report respects each faction’s remaining headroom', function () {
		let priorWin = 0, priorLoss = 0;
		for (let impact = 10; impact <= 50; impact++) {
			const win = missionInfluenceDelta(impact, true);
			const loss = -missionInfluenceDelta(impact, false);
			expect(win).toBeGreaterThanOrEqual(priorWin);
			expect(loss).toBeGreaterThanOrEqual(priorLoss);
			expect(loss).toBeGreaterThan(0);
			expect(loss).toBeLessThan(win);
			priorWin = win; priorLoss = loss;
		}
		expect(missionInfluenceDelta(10, true)).toBeLessThan(priorWin);
		expect(priorWin).toBeLessThan(18);
		const company = createCampaign(317);
		const job = getContracts(company, company.universe.war?.offensives[0]?.planetId).find(function (entry) { return entry.strategy; });
		if (!job) throw new Error('Missing rated posting');
		const universe = { ...company.universe, influence: [
			{ planetId: job.planetId, factionId: job.employer, value: 18 }, { planetId: job.planetId, factionId: job.opponent, value: -17 },
		] };
		const { territory } = settleMissionTerritory(universe, job, true);
		expect(territory.employerDelta).toBe(0);
		expect(territory.opponentDelta).toBe(-1);
	});

	test('older campaign versions and missing universe snapshots start a fresh company', function () {
		const campaign = createCampaign(41);
		const offer = getContracts(campaign)[0]; if (!offer) throw new Error('Missing offer');
		const accepted = acceptContract(campaign, offer.id);
		for (const invalid of [{ ...accepted, version: 3 }, { ...accepted, universe: undefined }]) {
			const restored = parseCampaign(JSON.stringify(invalid));
			expect(restored.version).toBe(campaign.version); expect(restored.active).toBeUndefined();
			expect(restored.completed).toBe(0); expect(restored.day).toBe(1);
		}
	});

	test('malformed influence and front snapshots cannot restore a partial campaign', function () {
		const campaign = createCampaign(317);
		for (const universe of [
			{ ...campaign.universe, boardDay: 2 }, { ...campaign.universe, boardVersion: 9 },
			{ ...campaign.universe, influence: [{ planetId: 'system-999', factionId: 'combine', value: 3 }] },
			{ ...campaign.universe, influence: [{ planetId: 'meridian', factionId: 'pirates', value: 3 }] },
			{ ...campaign.universe, influence: [{ planetId: 'meridian', factionId: 'combine', value: 19 }] },
			{ ...campaign.universe, influence: Array.from({ length: 2 }, function () { return { planetId: 'meridian', factionId: 'combine', value: 3 }; }) },
			{ ...campaign.universe, disruptedReserves: [{ planetId: 'meridian', factionId: 'pirates' }] },
		]) expect(parseCampaign(JSON.stringify({ ...campaign, credits: 123, universe })).credits).toBe(campaign.credits);
	});
});
