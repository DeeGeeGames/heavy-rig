import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, assignOperationSlot, commitOperations, createCampaign, enableContractBoards, forecastArrival, getContracts, parseSavedCompany, settleContract, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { commissionCarrier } from '../src/carriers';
import { advanceCalendarDay, advanceDays, getOwnedMech } from '../src/company';
import { describeEvent, eventCandidates } from '../src/company-event-catalog';
import { resolveCompanyEvent } from '../src/company-events';
import { emptyCompanySlot, exportCompanyBackup, importCompanyBackup } from '../src/company-saves';
import { getRelationship } from '../src/pilot-relationships';
import { shipAccount } from '../src/ship-finances';
import { answerDecision, withPilots, withPods, withRigs } from './company-fixture';

const reload = function (campaign: Campaign): Campaign {
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!restored) throw new Error('Invalid company save');
	return restored;
};

test('a calendar decision survives backup and reload, blocks further orders, and spends or pays exactly once', function () {
	const prior = createCampaign(879, 'career');
	const posting = getContracts(prior)[0];
	if (!posting) throw new Error('Expected a local contract');
	const pending = advanceDays(stageOperation(prior, posting.id), 30);
	const backup = exportCompanyBackup({ ...emptyCompanySlot('career'), company: pending });
	const restored = backup ? importCompanyBackup(backup)?.company : undefined;
	if (!restored?.events?.pending) throw new Error('Missing saved decision');
	expect(pending.events?.pending).toEqual(restored.events.pending);
	expect(restored.operations).toEqual(pending.operations);
	expect(advanceDays(restored, 1)).toBe(restored);
	expect(commitOperations(restored)).toBe(restored);
	expect(resolveCompanyEvent(restored, restored.day, 'unknown-response')).toBe(restored);

	const choice = describeEvent(restored, restored.events.pending).choices.find(function (entry) { return entry.enabled; });
	if (!choice) throw new Error('Expected an affordable choice');
	const after = resolveCompanyEvent(restored, restored.day, choice.id);
	expect(after).toEqual(answerDecision(pending));
	expect(after.events?.last?.outcome).toBeTruthy();
	expect(after.events?.pending).toBeUndefined();
	expect(after.day).toBe(restored.day);
	expect(after.events?.nextDay).toBeGreaterThanOrEqual(after.day + 6);
	expect(after.events?.nextDay).toBeLessThanOrEqual(after.day + 12);
	expect(resolveCompanyEvent(after, restored.day, choice.id)).toBe(after);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(after)))).toEqual(after);
});

test('old companies start with a grace period, route forecasts never roll events, and a due jump presents one decision on arrival', function () {
	const old = { ...createCampaign(21, 'career'), day: 482, credits: 60_000 };
	const first = advanceDays(old, 1);
	const due = first.events?.nextDay;
	if (!due) throw new Error('Missing calendar schedule');
	expect(due).toBeGreaterThanOrEqual(old.day + 4);
	expect(due).toBeLessThanOrEqual(old.day + 7);
	const departure = advanceDays(first, due - first.day - 1);
	expect(departure.events?.pending).toBeUndefined();
	expect(forecastArrival(departure, 'cinder').events?.pending).toBeUndefined();
	const arrival = travelTo(departure, 'cinder');
	expect(arrival.planetId).toBe('cinder');
	expect(arrival.events?.pending).toBeDefined();
	expect(travelTo(arrival, 'meridian')).toBe(arrival);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(arrival)))).toEqual(arrival);
});

test('accepted contracts finish before an overdue decision is raised, and a long wait never builds a backlog', function () {
	const company = createCampaign(19, 'career');
	const posting = getContracts(company)[0];
	if (!posting) throw new Error('Expected a local contract');
	const active = advanceDays(acceptContract(company, posting.id), 60);
	expect(active.events?.pending).toBeUndefined();
	const returned = settleContract(active, true);
	expect(returned.lastResult?.won).toBe(true);
	expect(returned.events?.pending).toBeDefined();
	expect(parseSavedCompany(JSON.parse(JSON.stringify(returned)))).toEqual(returned);
	const resolved = answerDecision(returned);
	expect(advanceDays(resolved, 5).events?.pending).toBeUndefined();
	const later = advanceDays(resolved, 100);
	expect(later.events?.pending).toBeDefined();
	expect(later.events?.pending?.kind).not.toBe(returned.events?.pending?.kind);
	expect(advanceDays(answerDecision(later), 1).events?.pending).toBeUndefined();
});

test('salvage saves bind the quoted patch to one rig and still honor an older pending plate offer', function () {
	const equipped = withRigs(createCampaign(23, 'career'), 'warden');
	const worn = { ...equipped, day: 8, fleet: equipped.fleet.map(function (rig) {
		return { ...rig, integrity: rig.frameId === 'warden' ? 97.5 : 73 };
	}) };
	const candidates = Array.from({ length: 64 }, function (_, seed) { return eventCandidates(worn, seed); });
	expect(candidates.every(function (deck) { return deck.filter(function (event) { return event.kind === 'salvage-plates'; }).length === 1; })).toBe(true);
	const patch = candidates.flat().find(function (event) { return event.variant === 'loose-plates' && event.rig === 'warden'; });
	if (!patch) throw new Error('Expected a patch offer for the Warden');
	const offer = reload({ ...worn, events: { nextDay: 8, pending: patch } });
	expect(offer.events?.pending).toEqual(patch);
	expect(describeEvent(offer, patch).choices.find(function (choice) { return choice.id === 'patch'; })?.detail).toMatch(/^\+2 hull points on Warden/i);
	const repaired = reload(resolveCompanyEvent(offer, offer.day, 'patch'));
	expect(getOwnedMech(repaired, 'warden')?.integrity).toBe(99.5);
	expect(getOwnedMech(repaired, 'kestrel')?.integrity).toBe(73);

	const oldOffer = reload({ ...worn, events: { nextDay: 8, pending: { kind: 'salvage-plates' } } });
	const oldRepair = reload(resolveCompanyEvent(oldOffer, oldOffer.day, 'patch'));
	expect(getOwnedMech(oldRepair, 'kestrel')?.integrity).toBe(80);
	expect(getOwnedMech(oldRepair, 'warden')?.integrity).toBe(97.5);
});

test('a carrier salvage sale pays its own account and changes shared standing without repricing stocked contracts', function () {
	const reputation = { freeholds: -19, combine: -19, accord: -19 };
	const company = withPilots({ ...createCampaign(23, 'career'), day: 6, credits: 80_000, reputation, boardReputation: reputation,
		leadWins: { flint: 3 }, pilotWins: { flint: 3 } }, 'flint');
	const fleet = enableContractBoards(commissionCarrier(company, 'flint'));
	const offer = reload(advanceCalendarDay({ ...fleet, events: { nextDay: 7 } }));
	const pending = offer.events?.pending;
	if (offer.events?.shipId !== 'carrier-1' || pending?.variant !== 'tagged-pallet') throw new Error('Expected a registered cargo offer on the second carrier');
	const quotes = getContracts(offer);
	expect(quotes.length).toBeGreaterThan(0);
	const sale = reload(resolveCompanyEvent(offer, offer.day, 'broker'));
	expect(sale.credits).toBe(offer.credits);
	expect(shipAccount(sale, 'carrier-1')?.current.revenue).toBe(pending.payout);
	expect(sale.reputation[pending.faction]).toBe(-19 - pending.penalty);
	expect(getContracts(sale)).toEqual(quotes);
	const returned = reload(resolveCompanyEvent(offer, offer.day, 'return'));
	expect(returned.reputation[pending.faction]).toBe(-19 + pending.goodwill);
	expect(shipAccount(returned, 'carrier-1')?.cash).toBe(0);
});

test('a claim never offers to change standing with an employer whose legacy quote is still staged', function () {
	const reputation = { freeholds: -19, combine: -19, accord: -19 };
	const company = { ...createCampaign(13, 'career'), day: 6, reputation, boardReputation: reputation };
	const [posting] = getContracts(company);
	if (!posting) throw new Error('Expected an existing contract quote');
	const decks = function (state: Campaign) {
		return Array.from({ length: 64 }, function (_, seed) { return eventCandidates(state, seed); }).flat();
	};
	const matches = function (event: NonNullable<Campaign['events']>['pending']) { return event?.variant === 'tagged-pallet' && event.faction === posting.employer; };
	expect(decks(company).some(matches)).toBe(true);
	const legacy = stageOperation(company, posting.id);
	const variants = decks(legacy);
	expect(variants.some(matches)).toBe(false);
	expect(variants.some(function (event) { return event.variant === 'sealed-crate'; })).toBe(true);
});

test('a due debrief after a mixed operation day uses the actual rough sortie pair and survives reload', function () {
	const starter: Campaign = { ...createCampaign(8, 'career'), day: 7, credits: 40_000,
		events: { nextDay: 8, last: { day: 1, kind: 'weather-window', title: 'One clear pass', choice: 'Relay the quick scan', outcome: '+70 CR' } } };
	const company = withPilots(withRigs(withPods(starter, 3), 'warden', 'kestrel-b'), 'flint', 'kite');
	const [live, crew] = getContracts(company);
	if (!live || !crew) throw new Error('Expected two postings');
	const staged = stageOperation(stageOperation(company, live.id), crew.id);
	const withWing = assignOperationSlot(staged, live.id, 1, { pilotId: 'flint', frameId: 'warden' });
	const assigned = assignOperationSlot(withWing, crew.id, 0, { pilotId: 'kite', frameId: 'kestrel-b' });
	const outcome = reload(abandonContract(commitOperations(assigned)));
	const pending = outcome.events?.pending;
	if (pending?.kind !== 'debrief-tape') throw new Error('Expected the debrief to draw from the mixed day');
	expect(outcome.lastOperationDay).toHaveLength(2);
	expect(pending).toMatchObject({ pair: ['flint', 'player'], sortieDay: outcome.day, variant: 'failed-sortie' });
	expect(parseSavedCompany({ ...outcome, events: { ...outcome.events, pending: { ...pending, pair: ['kite', 'player'] } } })).toBeUndefined();
	const debriefed = reload(resolveCompanyEvent(outcome, outcome.day, 'debrief'));
	expect(getRelationship(debriefed, 'flint', 'player').affinity).toBe(1);
	expect(getRelationship(debriefed, 'kite', 'player').affinity).toBe(0);
	expect(debriefed.credits).toBe(outcome.credits);
});
