import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, assignOperationSlot, commitOperations, createCampaign, forecastArrival, getContracts, parseSavedCompany, settleContract, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { commissionCarrier } from '../src/carriers';
import { advanceCalendarDay, advanceDays, forecastCalendar, getOwnedMech } from '../src/company';
import { describeEvent, eventCandidates } from '../src/company-event-catalog';
import { resolveCompanyEvent } from '../src/company-events';
import { emptyCompanySlot, exportCompanyBackup, importCompanyBackup } from '../src/company-saves';
import { getRelationship } from '../src/pilot-relationships';
import { shipAccount } from '../src/ship-finances';
import { factionValues } from '../src/universe';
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

test('the first event has a grace period, route forecasts never roll events, and a due jump presents one decision on arrival', function () {
	const old = forecastCalendar({ ...createCampaign(21, 'career'), credits: 60_000 }, 481);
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
	const active = reload(advanceDays(acceptContract(company, posting.id), 60));
	expect(active.active).toEqual(posting);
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

test('salvage saves bind the quoted patch to one rig and reject missing or invalid targets', function () {
	const equipped = withRigs(forecastCalendar(createCampaign(23, 'career'), 7), 'warden');
	const worn = { ...equipped, fleet: equipped.fleet.map(function (rig) {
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

	expect(parseSavedCompany({ ...worn, events: { nextDay: 8, pending: { kind: 'salvage-plates' } } })).toBeUndefined();
	expect(parseSavedCompany({ ...worn, events: { nextDay: 8, pending: { ...patch, rig: 'warden#2' } } })).toBeUndefined();
	expect(parseSavedCompany({ ...worn, events: { nextDay: 8, pending: { ...patch, hull: 3 } } })).toBeUndefined();
});

test('a carrier salvage sale pays its own account and changes shared standing without repricing stocked contracts', function () {
	const reputation = factionValues(-19);
	const company = withPilots({ ...forecastCalendar(createCampaign(23, 'career'), 5), credits: 80_000, reputation, boardReputation: reputation,
		leadWins: { flint: 3 }, pilotWins: { flint: 3 } }, 'flint');
	const fleet = commissionCarrier(company, 'flint');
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

test('a salvage claim can change employer standing without repricing a staged posting', function () {
	const reputation = factionValues(-19);
	const company = { ...forecastCalendar(createCampaign(13, 'career'), 5), reputation, boardReputation: reputation };
	const [posting] = getContracts(company);
	if (!posting) throw new Error('Expected an existing contract quote');
	const staged = stageOperation(company, posting.id);
	const variants = Array.from({ length: 64 }, function (_, seed) { return eventCandidates(staged, seed); }).flat();
	expect(variants.some(function (event) { return event.variant === 'sealed-crate'; })).toBe(true);
	const claim = variants.find(function (event) { return event.variant === 'tagged-pallet' && event.faction === posting.employer; });
	if (claim?.variant !== 'tagged-pallet') throw new Error('Missing claim from the staged employer');
	const offer = reload({ ...staged, events: { nextDay: staged.day, pending: claim } });
	const sale = reload(resolveCompanyEvent(offer, offer.day, 'broker'));
	expect(sale.reputation[posting.employer]).toBe(-19 - claim.penalty);
	expect(sale.operations?.[0]?.contract).toEqual(posting);
	expect(reload(commitOperations(sale)).active).toEqual(posting);
});

test('a due debrief after a mixed operation day uses the actual rough sortie pair and survives reload', function () {
	const starter: Campaign = { ...forecastCalendar(createCampaign(8, 'career'), 6), credits: 40_000,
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
