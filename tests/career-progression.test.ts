import { commissionCarrier, transferAsset } from '../src/carriers';
import { setPriority } from '../src/command-priority';
import { planAutonomousDay } from '../src/autonomous-command';
import { transferShipFunds } from '../src/ship-finances';
import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, commitOperations, createCampaign, getContracts, parseSavedCompany, reviewOperations, settleContract, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { charterOffers } from '../src/charter';
import { advanceDays, forecastCalendar } from '../src/company';
import { canSplit, formSquad } from '../src/quick-lineup';
import { containmentOffer, FIRST_CONTACT, infestationSites, nextHatching } from '../src/infestation';
import { getRecruitOffers, hirePilot } from '../src/pilots';
import { setFleetOrder } from '../src/fleet-orders';
import { advanceFleetDays } from '../src/fleet-day';
import { executeShipClock, reviewShipClock, shipClockOutcome } from '../src/ship-clock';
import { resolveCrew } from '../src/crew-resolution';
import { missionHistory } from '../src/mission-history';
import { answerDecision, withPilots, withPods, withRigs } from './company-fixture';

const reload = function (company: Campaign): Campaign {
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(company)));
	if (!restored) throw new Error('Failed to restore day ' + company.day);
	return restored;
};
const career = function (seed = 17) { return createCampaign(seed, 'career'); };
const win = function (company: Campaign, id: string) {
	const active = reload(commitOperations(stageOperation(company, id)));
	expect(active.active?.id).toBe(id);
	return reload(settleContract(active, true));
};

test('Meridian recovery can be retried, grants one deployable second seat, and closes the competing bid only on victory', function () {
	const first = career();
	const failed = reload(abandonContract(commitOperations(stageOperation(first, 'charter:recovery'))));
	expect(failed.fleet).toHaveLength(1);
	const recovered = win(failed, 'charter:recovery');
	expect(recovered.fleet[1]).toMatchObject({ frameId: 'specter', integrity: 65 });
	expect(recovered.transports).toHaveLength(2);
	expect(recovered.history?.some(function (record) { return record.kind === 'solo'; })).toBe(true);
	expect(stageOperation(recovered, 'charter:recovery')).toBe(recovered);
	expect(parseSavedCompany({ ...recovered, charter: undefined, yardDelivery: undefined })).toBeUndefined();
	expect(parseSavedCompany({ ...first, charter: 'freeholds', yardDelivery: recovered.yardDelivery })).toBeUndefined();
	const agreed = stageOperation(recovered, 'charter:freeholds');
	expect(stageOperation(agreed, 'charter:accord')).toBe(agreed);
	for (const bid of charterOffers(recovered, 'meridian')) {
		const returned = win(recovered, bid.id);
		expect(returned.charter).toBe(bid.id === 'charter:accord' ? 'accord' : 'freeholds');
		expect(charterOffers(returned, 'meridian')).toBeEmpty();
	}
});

test('a solo patrol after two crew dispatches preserves the lead credit earned on each day across reloads', function () {
	// The same patrol fails twice on seed 3 and succeeds twice on seed 6.
	for (const seed of [3, 6]) {
		const yard = win(win(career(seed), 'charter:recovery'), 'charter:freeholds');
		const hire = getRecruitOffers(yard)[0];
		if (!hire || hire.id === 'player') throw new Error('Missing recruit');
		// Earlier saves only kept the final debrief. It should appear exactly once.
		const { previousMissions, ...legacy } = hirePilot(yard, hire.id);
		expect(previousMissions).toHaveLength(1);
		let company = reload(legacy);
		for (const mode of ['crew', 'crew', 'solo'] as const) {
			company = answerDecision(company);
			const id = 'mission:security:' + company.day;
			const flight = commitOperations(formSquad(stageOperation(company, id), id, mode));
			company = reload(mode === 'solo' ? settleContract(flight, true) : flight);
		}
		const records = missionHistory(company);
		const won = seed === 6;
		expect(company.leadWins?.[hire.id] ?? 0).toBe(won ? 2 : 0);
		expect(records.map(function (entry) { return [entry.day, entry.outcome, entry.lead]; })).toEqual([
			[6, 'won', undefined],
			[5, won ? 'won' : 'failed', { pilotId: hire.id, wins: won ? 2 : 0 }],
			[4, won ? 'won' : 'failed', { pilotId: hire.id, wins: won ? 1 : 0 }],
			[3, 'won', undefined],
		]);
		expect(records[0]?.squad?.map(function (member) { return member.pilotId; })).toEqual(['player']);
		expect(records[1]?.crew).toBeDefined();
		expect(parseSavedCompany({ ...company, previousMissions: [{ ...records[1], outcome: won ? 'failed' : 'won' }] })).toBeUndefined();
		if (won) {
			const inflated = { ...records[2], lead: { pilotId: hire.id, wins: 2 } };
			expect(parseSavedCompany({ ...company, previousMissions: [records[1], inflated] })).toBeUndefined();
		}
	}
});

test('quick formations can split two real teams without reusing a pilot, rig or pod, including a saved live day', function () {
	const recovered = win(career(), 'charter:recovery');
	const hire = getRecruitOffers(recovered)[0];
	const ordinary = getContracts(recovered)[0];
	if (!hire || !ordinary) throw new Error('Missing local applicant or posting');
	const signed = hirePilot(recovered, hire.id);
	const paired = formSquad(stageOperation(signed, ordinary.id), ordinary.id, 'wing');
	expect(commitOperations(paired).deployed?.wing).toHaveLength(1);
	const solo = formSquad(paired, ordinary.id, 'solo');
	const live = solo.operations?.[0];
	if (!live) throw new Error('Missing player contract');
	expect(canSplit(solo, live)).toBe(true);
	expect(stageOperation(solo, 'charter:accord')).toBe(solo);
	const job = getContracts(solo)[1];
	if (!job) throw new Error('Missing parallel posting');
	const split = reload(formSquad(stageOperation(solo, job.id), job.id, 'crew'));
	expect(reviewOperations(split).issues).toBeEmpty();
	const launched = reload(commitOperations(split));
	expect(launched.deployed?.wing).toHaveLength(0);
	const away = launched.committedCrew?.[0];
	expect(away?.transportIds).toEqual(['transport-2']);
	expect(away?.resolution.squad[0]).toMatchObject({ pilotId: hire.id, frameId: 'specter' });
	const returned = reload(settleContract(launched, true));
	expect(returned.day).toBe(signed.day + 1);
	expect(returned.lastOperationDay).toHaveLength(2);
	expect(returned.pilotService?.[0]?.pilot).toBe(hire.id);
});

test('the next assault stop respects a shipboard decision and resumes the original deadline', function () {
	const start = { ...career(), events: { nextDay: 3 } };
	const target = reviewShipClock(start).targets.find(function (entry) { return entry.id.startsWith('front:'); });
	if (!target) throw new Error('Missing first assault');
	const interrupted = reload(executeShipClock(start, target.id));
	expect(interrupted.events?.pending).toBeDefined();
	expect(interrupted.day).toBe(3);
	expect(reviewShipClock(interrupted).issue).toBeDefined();
	const answered = reload(answerDecision(interrupted));
	const resumed = reviewShipClock(answered, target.id);
	expect(resumed.selected.day).toBe(target.day);
	expect(executeShipClock(answered, target.id).day).toBeGreaterThan(answered.day);
});

const outbreak = function (seed: number): Campaign {
	const quiet = forecastCalendar({ ...career(seed), credits: 80_000 }, FIRST_CONTACT - 2);
	expect(quiet.infestation).toBeUndefined();
	return reload(forecastCalendar(quiet, 1));
};

test('a two-year career can contain an outbreak without moving human borders or triggering a second invasion', function () {
	const start = outbreak(28);
	const site = infestationSites(start)[0];
	if (!site) throw new Error('Missing initial colony');
	let crew: Campaign = { ...start, planetId: site.planetId };
	for (const strength of [2, 1] as const) {
		const job = containmentOffer(crew, crew.planetId);
		if (!job) throw new Error('Missing relief job');
		expect(infestationSites(crew)[0]?.strength).toBe(strength);
		crew = win(crew, job.id);
		expect(crew.lastResult?.territory).toBeUndefined();
		expect(crew.universe.influence).toEqual(start.universe.influence);
	}
	expect(crew.infestation?.clearedDay).toBe(crew.day);
	const later = reload(forecastCalendar(crew, 120));
	expect(infestationSites(later)).toBeEmpty();
	expect(shipClockOutcome(crew, later) ?? '').not.toContain('Brood');
	const unchecked = reload(forecastCalendar(start, 42));
	expect(infestationSites(unchecked)).toHaveLength(2);
	expect(parseSavedCompany({ ...unchecked, infestation: { sites: [site, site] } })).toBeUndefined();
});

test('a hatch preserves a signed hunt through repair waits and revises an unsigned travel order for review', function () {
	const origin = outbreak(0);
	const site = infestationSites(origin)[0];
	if (!site) throw new Error('Missing nest');
	const job = containmentOffer(origin, site.planetId);
	if (!job) throw new Error('Missing relief job');
	const signed = acceptContract({ ...origin, planetId: site.planetId }, job.id);
	const hatched = reload(advanceDays(signed, nextHatching(origin.day) - origin.day));
	expect(hatched.active).toEqual(job);
	expect(infestationSites(hatched)[0]?.strength).toBe(3);
	expect(infestationSites(reload(settleContract(hatched, true)))[0]?.strength).toBe(2);
	const queued = setFleetOrder(origin, 'wayfarer', { kind: 'travel', destination: site.planetId, postingId: job.id });
	const arrived = reload(advanceFleetDays(queued));
	expect(arrived.operations?.[0]?.contract.tier).toBe(7);
	expect(arrived.active).toBeUndefined();
	expect(arrived.lastFleetActivity?.[0]?.message).toContain('strength changed');
});

test('each new expedition against a surviving mature colony gets a fresh deterministic crew check', function () {
	const start = withPilots(forecastCalendar(outbreak(14), 21), 'flint');
	const site = infestationSites(start)[0];
	if (!site) throw new Error('Missing mature colony');
	const local = { ...start, planetId: site.planetId };
	const job = containmentOffer(local, local.planetId);
	if (!job) throw new Error('Missing relief job');
	const assignments = [{ pilotId: 'flint', frameId: 'kestrel' }] as const;
	const attempt = function (company: Campaign) { return resolveCrew(company, job, assignments, 'flint'); };
	const failed = reload(abandonContract(acceptContract(local, job.id)));
	expect(containmentOffer(failed, failed.planetId)).toEqual(job);
	expect(attempt(failed)).toEqual(attempt(reload(failed)));
	expect(attempt(failed).objective.roll).not.toBe(attempt(local).objective.roll);
});

test('a commissioned ship honors its saved employer orders and stops buying assets after containment', function () {
	// Both employers offer eligible Tier 4 work on arrival. Exchange pays more.
	const contested = travelTo({ ...career(5202), credits: 100_000, companyReputation: 4_000, events: { nextDay: 13 } }, 'system-46');
	const company = withPilots(withRigs(withPods({ ...contested, leadWins: { flint: 3 }, pilotWins: { flint: 3 } }, 2), 'warden'), 'flint');
	const ship = 'carrier-1';
	const promoted = commissionCarrier(company, 'flint');
	const loaded = transferAsset(transferAsset(promoted, 'wayfarer', ship, { kind: 'rig', id: 'warden' }), 'wayfarer', ship, { kind: 'transport', id: 'transport-2' });
	const ready = transferShipFunds(loaded, ship, 'grant', 1_000);
	expect(planAutonomousDay(ready).campaign.operations?.[0]?.contract.employer).toBe('exchange');
	const assigned = reload(setPriority(ready, ship, 'freeholds'));
	const action = planAutonomousDay(assigned);
	expect(action.campaign.operations?.[0]?.contract.employer).toBe('freeholds');
	expect(parseSavedCompany({ ...assigned, directives: { 'carrier-2': { kind: 'train' } } })).toBeUndefined();
	const funded = transferShipFunds(setPriority(loaded, ship, 'contain'), ship, 'grant', 40_000);
	const holding = planAutonomousDay(reload(funded));
	expect(holding.campaign.carriers).toEqual(funded.carriers);
	expect(holding.campaign.operations).toBeUndefined();
	expect(holding.decisions[0]?.message).toContain('Holding');
});
