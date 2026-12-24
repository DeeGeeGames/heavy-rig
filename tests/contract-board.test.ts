import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, assignOperationSlot, commitOperations, createCampaign, enableContractBoards, forecastArrival, getContracts, getTransmission, meetsContractTerms, nextContractPostingDay, parseSavedCompany, removeOperation, reviewOperations, settleContract, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { advanceDays, spendableMaintenanceFunds } from '../src/company';
import { getSystemIntel, PLANETS } from '../src/universe';
import { createMissionState } from '../src/simulation';
import { createSituationMission } from '../src/situation-sim';
import { answerDecision, withPilots, withPods, withRigs } from './company-fixture';

const reload = function (campaign: Campaign): Campaign {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!saved) throw new Error('Could not reload company');
	return saved;
};
// Meridian and Brackwater stay contested through the trip and the first two refill dates on this chart.
const refillScenarioSeed = 1;
const twoOpenings = function (campaign: Campaign) {
	const [first, second] = getContracts(campaign);
	if (!first || !second) throw new Error('Missing starter contracts');
	return [first, second] as const;
};

test('stocked offers honor extreme faction pay without re-pricing their terms after standing changes', function () {
	const base = createCampaign(317, 'career');
	for (const [standing, payPercent] of [[-100, 10], [100, 200]] as const) {
		const reputation = { freeholds: standing, combine: standing, accord: standing };
		const company = enableContractBoards({ ...base, reputation, boardReputation: reputation });
		const [offer] = twoOpenings(company);
		expect(offer.standingPayPercent).toBe(payPercent);
		expect(meetsContractTerms(company, offer)).toBe(true);
		const changed = reload({ ...company, reputation: base.reputation, boardReputation: base.reputation });
		const agreed = acceptContract(changed, offer.id);
		expect(reload(agreed).active).toEqual(offer);
		expect(settleContract(agreed, true).lastResult?.payout).toBe(offer.reward);
	}
});

test.each([
	['recovery', 'reserveFlight'], ['assassination', 'commanderTransfer'], ['clearance', 'warzone'],
] as const)('%s preserves the quoted %s terms across staging, reload and settlement', function (kind, flag) {
	const findPosting = function (variant: boolean) {
		for (let seed = 0; seed < 256; seed++) {
			const company = enableContractBoards(createCampaign(seed, 'career'));
			const offer = getContracts(company).find(function (posting) { return posting.kind === kind && Boolean(posting[flag]) === variant; });
			if (offer) return { company, offer };
		}
		throw new Error(`Missing opening ${kind} posting (variant ${variant})`);
	};
	const { company, offer } = findPosting(true);
	const { offer: ordinary } = findPosting(false);
	if (!company.contractBoards) throw new Error('Missing stocked board');
	expect(offer.reward).toBe(ordinary.reward);

	const staged = reload(stageOperation(company, offer.id));
	expect(reviewOperations(staged).entries[0]?.postingAvailable).toBe(true);
	const committed = reload(commitOperations(staged));
	expect(committed.active).toEqual(offer);
	expect(reload(settleContract(committed, true)).lastResult?.contract).toEqual(offer);

	const withoutVariant = { ...offer };
	delete withoutVariant[flag];
	expect(parseSavedCompany({ ...committed, active: withoutVariant })).toBeUndefined();

	// An older ordinary slot can have the very same seed and identity.
	const historical = { ...withoutVariant, title: ordinary.title, briefing: ordinary.briefing };
	const oldBoard = { ...company, contractBoards: company.contractBoards.map(function (board) {
		return { ...board, slots: board.slots.map(function (slot) { return 'id' in slot && slot.id === historical.id ? historical : slot; }) };
	}) };
	expect(getContracts(reload(oldBoard))).toContainEqual(historical);
	expect(reload(commitOperations(reload(stageOperation(oldBoard, historical.id)))).active).toEqual(historical);
});

test('stocked fronts offer a small eligible selection, with lower-tier work alongside harder work', function () {
	const career = createCampaign(317, 'career');
	const starter = enableContractBoards(career);
	expect(twoOpenings(starter).every(function (offer) { return offer.tier === 1; })).toBe(true);
	const veteran = enableContractBoards({ ...career, companyReputation: 36_800, reputation: { freeholds: -50, combine: 50, accord: 50 } });
	const counts = new Set<number>();
	for (const { id } of PLANETS) {
		const posts = getContracts(veteran, id);
		counts.add(posts.length);
		expect(posts.length > 0).toBe(getSystemIntel(veteran, id).conflict);
		expect(posts.every(function (offer) { return meetsContractTerms(veteran, offer); })).toBe(true);
		expect(new Set(posts.map(function (offer) { return offer.kind; })).size).toBe(posts.length);
	}
	expect(counts).toEqual(new Set([0, 1, 2, 3]));
	const [easier, tougher] = twoOpenings(veteran);
	expect(easier.tier).toBeLessThan(tougher.tier);
});

test('opening clearance work reserves rigs for Duels, with the battered Duel bounty distinct from a full-strength Instant Action rival', function () {
	for (const seed of [1, 4, 47324]) {
		const company = enableContractBoards(createCampaign(seed, 'career'));
		const offer = getContracts(company).find(function (contract) { return contract.kind === 'clearance'; });
		if (!offer) throw new Error('Missing opening clearance posting');
		const launched = reload(commitOperations(reload(stageOperation(company, offer.id))));
		if (!launched.active) throw new Error('Missing live clearance job');
		const field = createMissionState(launched.active);
		expect(field.enemies.filter(function (enemy) { return enemy.catalog; })).toHaveLength(offer.duel ? 1 : 0);
		if (seed !== 1) continue;
		expect(offer.duel).toBe(true);
		expect(field.enemies).toHaveLength(1);
		expect(field.enemies[0]).toMatchObject({ catalog: { frameId: 'kestrel' }, engaged: true, hp: 65, maxHp: 100 });
		expect(field.mission?.required).toBe(1);
		const practice = createSituationMission({ kind: 'clearance', duel: true, tier: 1, planetId: 'meridian', frame: 'kestrel', wing: [] }, offer.seed, 'standard');
		expect(practice.enemies[0]).toMatchObject({ catalog: { frameId: 'kestrel' }, hp: 100, maxHp: 100 });
		expect(reload(settleContract(launched, true)).lastResult?.contract).toEqual(offer);
		expect(parseSavedCompany({ ...launched, active: { ...offer, warzone: true } })).toBeUndefined();
	}
});

test('used slots persist through reload and refill one at a time while the ship is away', function () {
	const company = enableContractBoards(createCampaign(refillScenarioSeed, 'career'));
	const [first, second] = twoOpenings(company);
	expect(getContracts(reload(removeOperation(stageOperation(company, first.id), first.id)))).toEqual([first, second]);
	const committed = reload(acceptContract(company, first.id));
	expect(committed.active).toEqual(first);
	const afterAbort = reload(abandonContract(committed));
	expect(getContracts(afterAbort)).toEqual([second]);
	expect(acceptContract(afterAbort, first.id)).toBe(afterAbort);

	const depleted = reload(settleContract(acceptContract(afterAbort, second.id), true));
	expect(getSystemIntel(depleted, 'meridian').conflict).toBe(true);
	expect(getContracts(depleted)).toBeEmpty();
	expect(spendableMaintenanceFunds({ ...depleted, credits: 250 }, depleted.day)).toBe(0);
	const forecast = forecastArrival(depleted, 'brackwater');
	const arrival = travelTo(depleted, 'brackwater');
	expect(getContracts(forecast)).not.toBeEmpty();
	expect(getContracts(arrival)).toEqual(getContracts(forecast));
	const returned = reload(travelTo(answerDecision(arrival), 'meridian'));
	expect(returned.planetId).toBe('meridian');
	expect(getContracts(returned)).not.toBeEmpty();
	expect(getContracts(returned).some(function (offer) { return offer.id === first.id || offer.id === second.id; })).toBe(false);
	const next = nextContractPostingDay(depleted);
	if (!next) throw new Error('Missing refill date');
	expect(next).toBeGreaterThanOrEqual(afterAbort.day + 4);
	expect(next).toBeLessThanOrEqual(afterAbort.day + 6);
	const refilled = advanceDays({ ...depleted, credits: 0 }, next - depleted.day);
	const offers = getContracts(refilled);
	expect(offers).toHaveLength(1);
	expect(offers.some(function (offer) { return offer.id === first.id || offer.id === second.id; })).toBe(false);
	expect(nextContractPostingDay(refilled)).toBeGreaterThan(next);
});

test('a saved mixed sortie consumes both slots, with distinct refill dates', function () {
	const company = withPilots(withRigs(withPods(enableContractBoards(createCampaign(refillScenarioSeed, 'career')), 2), 'kestrel-b'), 'flint');
	const [live, crew] = twoOpenings(company);
	const staged = stageOperation(stageOperation(company, live.id), crew.id);
	const assigned = assignOperationSlot(staged, crew.id, 0, { pilotId: 'flint', frameId: 'kestrel-b' });
	const committed = reload(commitOperations(assigned));
	expect(committed.active).toEqual(live);
	expect(committed.committedCrew?.[0]?.contract).toEqual(crew);
	const returned = reload(abandonContract(committed));
	expect(returned.lastOperationDay?.map(function (report) { return report.contract.id; })).toEqual([live.id, crew.id]);
	expect(getContracts(returned)).toBeEmpty();
	const firstDate = nextContractPostingDay(returned);
	if (!firstDate) throw new Error('Missing first refill date');
	const firstRefill = advanceDays(returned, firstDate - returned.day);
	expect(getContracts(firstRefill)).toHaveLength(1);
	expect(nextContractPostingDay(firstRefill)).toBeGreaterThan(firstDate);
});

test('legacy staged and active agreements survive migration, and authored signals do not consume board slots', function () {
	const old = createCampaign(317, 'career');
	const [oldOffer] = getContracts(old);
	if (!oldOffer) throw new Error('Missing legacy contract');
	const staged = reload(stageOperation(old, oldOffer.id));
	expect(enableContractBoards(staged)).toBe(staged);
	expect(reviewOperations(staged).entries[0]?.postingAvailable).toBe(true);
	const accepted = reload(acceptContract(old, oldOffer.id));
	expect(enableContractBoards(accepted)).toBe(accepted);
	const upgraded = reload(enableContractBoards(abandonContract(accepted)));
	expect(upgraded.lastResult?.contract).toEqual(oldOffer);
	expect(getContracts(upgraded).length).toBeLessThanOrEqual(3);

	const story = enableContractBoards({ ...createCampaign(317, 'campaign'), introComplete: true });
	const [signal] = getTransmission(story)?.offers ?? [];
	if (!signal) throw new Error('Missing authored contract');
	const local = signal.contract.planetId === story.planetId ? story : answerDecision(travelTo(story, signal.contract.planetId));
	const ordinary = local.contractBoards?.find(function (board) { return board.planetId === local.planetId; });
	const returned = reload(abandonContract(reload(acceptContract(local, signal.contract.id))));
	expect(returned.lastResult?.contract.id).toBe(signal.contract.id);
	expect(returned.contractBoards?.find(function (board) { return board.planetId === local.planetId; })).toEqual(ordinary);
});
