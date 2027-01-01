import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, assignOperationSlot, commitOperations, createCampaign, enableContractBoards, ensureContractBoard, forecastArrival, getContracts, getTransmission, lifelineOffer, meetsContractTerms, nextContractPostingDay, parseSavedCompany, remoteIntel, removeOperation, reviewOperations, settleContract, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { advanceDays, forecastCalendar, spendableMaintenanceFunds } from '../src/company';
import { advanceFleetDays } from '../src/fleet-day';
import { setFleetOrder } from '../src/fleet-orders';
import { sponsorTravel } from '../src/sponsorship';
import { factionValues, getJumpRoute, getSystemIntel, PLANETS } from '../src/universe';
import { createMissionState } from '../src/simulation';
import { createSituationMission } from '../src/situation-sim';
import { answerDecision, withPilots, withPods, withRigs } from './company-fixture';

const reload = function (campaign: Campaign): Campaign {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!saved) throw new Error('Could not reload company');
	return saved;
};
// Both starter jobs remain relevant while the other slot is refilling.
const refillScenarioSeed = 1;
const twoOpenings = function (campaign: Campaign) {
	const [first, second] = getContracts(campaign);
	if (!first || !second) throw new Error('Missing starter contracts');
	return [first, second] as const;
};

test('stocked offers honor extreme faction pay without re-pricing their terms after standing changes', function () {
	const base = createCampaign(317, 'career');
	for (const [standing, payPercent] of [[-100, 10], [100, 200]] as const) {
		const reputation = factionValues(standing);
		const company = enableContractBoards({ ...base, planetId: 'system-1', reputation, boardReputation: reputation });
		const [offer] = twoOpenings(company);
		expect(offer.standingPayPercent).toBe(payPercent);
		expect(meetsContractTerms(company, offer)).toBe(standing > 0);
		const changed = reload({ ...company, reputation: base.reputation, boardReputation: base.reputation });
		const agreed = acceptContract(changed, offer.id);
		expect(reload(agreed).active).toEqual(offer);
		expect(settleContract(agreed, true).lastResult?.payout).toBe(offer.reward);
	}
});

test.each([
	['recovery', 'reserveFlight'], ['assassination', 'commanderTransfer'], ['clearance', 'warzone'], ['raid', 'supplyLines'],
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

test('danger sets the same local jobs for every rank, including completely locked boards', function () {
	const starter = createCampaign(317, 'career');
	const veteran = { ...starter, companyReputation: 36_800 };
	const counts = new Set<number>();
	let locked = 0;
	for (const { id } of PLANETS) {
		const posts = getContracts(veteran, id);
		const intel = getSystemIntel(veteran, id);
		expect(posts).toEqual(getContracts(starter, id));
		if (posts.every(function (offer) { return !meetsContractTerms(starter, offer); })) locked++;
		counts.add(posts.length);
		for (const offer of posts) {
			expect(intel.tiers).toContain(offer.tier);
			expect(meetsContractTerms(veteran, offer)).toBe(true);
			expect(Boolean(offer.nonState)).toBe(!intel.conflict);
			const duration = (offer.expiresDay ?? 0) - starter.day;
			expect(duration).toBeGreaterThanOrEqual(intel.conflict ? 5 : 15);
			expect(duration).toBeLessThanOrEqual(intel.conflict ? 10 : 30);
		}
		expect(new Set(posts.map(function (offer) { return offer.kind; })).size).toBe(posts.length);
	}
	expect(locked).toBeGreaterThan(0);
	expect(counts).toEqual(new Set([1, 2, 3]));
});

test('unvisited quiet systems advertise the same work until the individual posting deadlines', function () {
	const start = createCampaign(0, 'career'), port = 'system-18';
	const tracked = ensureContractBoard(start, port);
	const initial = getContracts(start, port);
	const tomorrow = reload(forecastCalendar(start, 1));
	expect(remoteIntel(tomorrow, port)).toBe(remoteIntel(start, port));
	expect(getContracts(tomorrow, port)).toEqual(initial);
	for (const day of [16, 17, 31, 33, 65]) {
		const unseen = reload(forecastCalendar(start, day - 1));
		expect(unseen.contractBoards?.some(function (board) { return board.planetId === port; })).toBe(false);
		const known = forecastCalendar(tracked, day - 1);
		expect(remoteIntel(unseen, port)).toBe(remoteIntel(known, port));
		for (const job of getContracts(unseen, port)) {
			expect(getContracts(known, port)).toContainEqual(expect.objectContaining({ id: job.id, expiresDay: job.expiresDay, tier: job.tier }));
		}
	}
});

test('an unnamed trip keeps the advertised offer open through queuing, forecast and arrival', function () {
	const fresh = createCampaign(3175, 'career'), destination = 'system-46';
	const reputation = { ...fresh.reputation, exchange: 20 };
	const start = { ...fresh, companyReputation: 1000, reputation, boardReputation: reputation };
	const advertised = getContracts(start, destination);
	expect(remoteIntel(start, destination)).toContain('EXCHANGE · T4 open');
	const queued = reload(setFleetOrder(start, 'wayfarer', { kind: 'travel', destination }));
	expect(queued.contractBoards?.find(function (board) { return board.planetId === destination; })?.slots).toEqual(advertised);
	for (const arrival of [forecastArrival(start, destination), reload(travelTo(start, destination))]) {
		expect(arrival.planetId).toBe(destination);
		expect(getContracts(arrival)).toEqual(advertised);
		expect(getContracts(arrival).filter(function (job) { return meetsContractTerms(arrival, job); }).map(function (job) { return job.employer; })).toEqual(['exchange']);
	}
});

test.each([
	['cinder', 24, 740], ['system-21', 30, 250],
] as const)('payroll en route to %s protects the onward fare in the forecast and on arrival', function (destination, day, credits) {
	const start = { ...forecastCalendar(createCampaign(1, 'career'), day - 1), credits, events: { nextDay: day + 12 } };
	const { fare } = getJumpRoute(start.planetId, destination);
	const sponsored = credits < fare;
	const forecast = forecastArrival(sponsored ? start : { ...start, credits: credits - fare }, destination);
	const arrived = sponsored ? advanceFleetDays(sponsorTravel(start, destination)) : travelTo(start, destination);
	expect(arrived.planetId).toBe(destination);
	expect(arrived.credits).toBe(250);
	expect(forecast.day).toBe(arrived.day);
	expect(forecast.credits).toBe(arrived.credits);
	expect(forecast.upkeepOwed).toBe(arrived.upkeepOwed);
	expect(forecast.transit).toBeUndefined();
	expect(lifelineOffer(forecast)).toBeUndefined();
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

test('a new company can deploy from an exhausted Meridian board until it reaches rank two', function () {
	const company = createCampaign(refillScenarioSeed, 'career');
	const [first, second] = twoOpenings(company);
	const spent = settleContract(acceptContract(abandonContract(acceptContract(company, first.id)), second.id), true);
	const [patrol] = getContracts(spent);
	if (!patrol) throw new Error('Missing local security work');
	expect(patrol).toMatchObject({ tier: 1, hostility: 0, favor: 0 });
	const waiting = reload(advanceDays(stageOperation(spent, patrol.id), 1));
	expect(getContracts(waiting)).toContainEqual(patrol);
	const accepted = reload(advanceDays(acceptContract(spent, patrol.id), 1));
	expect(accepted.active).toEqual(patrol);
	const launch = reload(commitOperations(waiting));
	expect(launch.deployed).toBeDefined();
	const returned = reload(settleContract(launch, true));
	expect(returned.reputation).toEqual(spent.reputation);
	expect(returned.companyReputation).toBeGreaterThan(spent.companyReputation);
	expect(getContracts({ ...spent, peakReputation: 400 })).toBeEmpty();
});

test('used slots persist through reload and refill one at a time while the ship is away', function () {
	const company = enableContractBoards({ ...createCampaign(refillScenarioSeed, 'career'), companyReputation: 400 });
	const [first, second] = twoOpenings(company);
	expect(getContracts(reload(removeOperation(stageOperation(company, first.id), first.id)))).toEqual([first, second]);
	const committed = reload(acceptContract(company, first.id));
	expect(committed.active).toEqual(first);
	const afterAbort = reload(abandonContract(committed));
	expect(getContracts(afterAbort)).toEqual([second]);
	expect(acceptContract(afterAbort, first.id)).toBe(afterAbort);

	const depleted = reload(settleContract(acceptContract(afterAbort, second.id), true));
	expect(getSystemIntel(depleted, 'meridian').conflict).toBe(false);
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
	const company = withPilots(withRigs(withPods({ ...createCampaign(refillScenarioSeed, 'career'), companyReputation: 400, credits: 50_000 }, 2), 'kestrel-b'), 'flint');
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

test('authored signals do not consume board slots', function () {
	const story = enableContractBoards({ ...createCampaign(317, 'campaign'), introComplete: true });
	const [signal] = getTransmission(story)?.offers ?? [];
	if (!signal) throw new Error('Missing authored contract');
	const local = signal.contract.planetId === story.planetId ? story : answerDecision(travelTo(story, signal.contract.planetId));
	const ordinary = local.contractBoards?.find(function (board) { return board.planetId === local.planetId; });
	const returned = reload(abandonContract(reload(acceptContract(local, signal.contract.id))));
	expect(returned.lastResult?.contract.id).toBe(signal.contract.id);
	expect(returned.contractBoards?.find(function (board) { return board.planetId === local.planetId; })).toEqual(ordinary);
});
