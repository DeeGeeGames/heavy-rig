import { expect, test } from 'bun:test';
import { cancellationQuote, createCampaign, getContracts, parseSavedCompany, resolveCommitment, stageOperation, type Campaign } from '../src/campaign';
import type { PlanetId } from '../src/campaign-types';
import { advanceDays } from '../src/company';
import { advanceFleetDays, commitFleetDay, waitForEngineering } from '../src/fleet-day';
import { getFleetOrder, setFleetOrder } from '../src/fleet-orders';
import { setFactionRule } from '../src/fleet-policy';
import { getJumpRoute } from '../src/universe';

const reload = function (company: Campaign): Campaign {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(company)));
	if (!saved) throw new Error('Reservation could not be restored.');
	return saved;
};

test('a paid booking survives normal expiry and holds through three preparation days, even if the squad is unready', function () {
	const company = { ...createCampaign(19, 'career'), companyReputation: 36_800, events: { nextDay: 13 } };
	const destination = 'cinder';
	const target = getContracts(company, destination)[0];
	if (!target?.expiresDay) throw new Error('Missing Cinder job');
	const order = { kind: 'travel', destination, postingId: target.id, reserve: true } as const;
	const queued = reload(setFleetOrder(company, 'wayfarer', order));
	expect(queued.signed).toBeUndefined();
	expect(queued.credits).toBe(company.credits);
	const barred = setFactionRule(queued, 'company', 'employer', target.employer, false);
	expect(commitFleetDay(barred)).toBe(barred);
	const departed = reload(commitFleetDay(queued));
	const remaining = departed.credits;
	expect(remaining).toBe(company.credits - getJumpRoute(company.planetId, destination).fare);
	expect(parseSavedCompany({ ...departed, signed: { ...departed.signed, reservedUntil: 50 } })).toBeUndefined();
	expect(parseSavedCompany({ ...departed, fleetOrders: undefined })).toBeUndefined();
	const arrival = reload(advanceFleetDays(departed));
	expect(arrival.day).toBe(target.expiresDay);
	expect(arrival.signed?.reservedUntil).toBe(arrival.day + 3);
	expect(parseSavedCompany({ ...arrival, signed: { ...arrival.signed, withdrawn: true } })).toBeUndefined();
	expect(arrival.credits).toBe(remaining);
	expect(arrival.operations?.[0]?.contract).toEqual(target);
	const lastDay = reload(waitForEngineering(arrival, 3));
	expect(reload(commitFleetDay(lastDay)).active).toEqual(target);
	const missed = reload(waitForEngineering(lastDay, 1));
	expect(missed.signed).toBeUndefined();
	expect(missed.operations?.length).toBe(0);
	expect(stageOperation(missed, target.id)).toBe(missed);
	const broke = reload(advanceFleetDays({ ...queued, credits: getJumpRoute(company.planetId, destination).fare }));
	expect(broke.signed?.contract).toEqual(target);
	expect(broke.operations?.length ?? 0).toBe(0);
	expect(getFleetOrder(broke, 'wayfarer')).toBeUndefined();
	expect(advanceDays(broke, 1).day).toBe(broke.day + 1);
});

test('a political withdrawal on a paid route offers comparable work or a single fare-capped payment', function () {
	const company = { ...createCampaign(256, 'career'), companyReputation: 36_800, events: { nextDay: 13 } };
	const destination = 'system-60';
	const target = getContracts(company, destination).find(function (job) { return job.tier === 8; });
	if (!target) throw new Error('Missing Iskra job');
	const order = { kind: 'travel', destination, postingId: target.id, reserve: true } as const;
	const departed = reload(commitFleetDay(setFleetOrder(company, 'wayfarer', order)));
	expect(resolveCommitment(departed, target.id)).toBe(departed);
	const arrived = reload(advanceFleetDays(departed));
	expect(arrived.signed?.withdrawn).toBe(true);
	expect(getFleetOrder(arrived, 'wayfarer')).toBeUndefined();
	const quote = cancellationQuote(arrived);
	if (!quote?.replacement) throw new Error('Missing replacement after withdrawal');
	expect(quote.replacement.planetId).toBe(destination);
	expect(Math.abs(quote.replacement.tier - target.tier)).toBeLessThanOrEqual(1);
	const reassigned = reload(resolveCommitment(arrived, target.id, quote.replacement));
	expect(reassigned.signed?.contract).toEqual(quote.replacement);
	expect(reassigned.credits).toBe(arrived.credits);
	expect(resolveCommitment(reassigned, target.id)).toBe(reassigned);
	const paid = reload(resolveCommitment(arrived, target.id));
	expect(paid.credits).toBe(company.credits);
	expect(paid.signed).toBeUndefined();
	expect(resolveCommitment(paid, target.id)).toBe(paid);
});

const withdrawnBooking = function (seed: number, destination: PlanetId) {
	const company = { ...createCampaign(seed, 'career'), companyReputation: 40_000, events: { nextDay: 13 }, credits: 750 };
	const target = getContracts(company, destination)[0];
	if (!target) throw new Error('Missing remote posting');
	const order = { kind: 'travel', destination, postingId: target.id, reserve: true } as const;
	const arrived = reload(advanceFleetDays(setFleetOrder(company, 'wayfarer', order)));
	const replacement = cancellationQuote(arrived)?.replacement;
	if (!arrived.signed?.withdrawn || !replacement) throw new Error('Expected a withdrawal with a replacement');
	return { company, arrived, target, replacement };
};

test('a second withdrawal after accepting a replacement still pays at most the original fare', function () {
	const { company, arrived, target, replacement } = withdrawnBooking(0, 'system-47');
	const fare = getJumpRoute(company.planetId, arrived.planetId).fare;
	expect(arrived.credits).toBe(company.credits - fare);
	expect(cancellationQuote(arrived)?.net).toBe(fare);
	const blocked = setFactionRule(arrived, 'company', 'employer', replacement.employer, false);
	expect(cancellationQuote(blocked)?.replacement).toBeUndefined();
	const refunded = reload(resolveCommitment(blocked, target.id));
	const reopened = setFactionRule(refunded, 'company', 'employer', replacement.employer, undefined);
	expect(getContracts(reopened).some(function (job) { return job.id === replacement.id; })).toBe(false);
	const reassigned = reload(resolveCommitment(arrived, target.id, replacement));
	expect(reassigned.signed?.contract).toEqual(replacement);
	const withdrawn = reload(advanceDays(reassigned, 1));
	expect(withdrawn.signed?.withdrawn).toBe(true);
	expect(cancellationQuote(withdrawn)?.net).toBe(fare);
	const paid = reload(resolveCommitment(withdrawn, replacement.id));
	expect(paid.credits).toBe(company.credits);
	expect(paid.signed).toBeUndefined();
});

test('blocking a replacement employer immediately offers other eligible local work across reloads', function () {
	const { arrived, target, replacement } = withdrawnBooking(19, 'system-48');
	expect(replacement.employer).toBe('freeholds');
	const restricted = setFactionRule(arrived, 'company', 'employer', replacement.employer, false);
	const alternative = cancellationQuote(restricted)?.replacement;
	if (!alternative) throw new Error('Missing alternative after blocking Freeholds');
	expect(alternative.employer).toBe('accord');
	expect(alternative.planetId).toBe(arrived.planetId);
	expect(Math.abs(alternative.tier - target.tier)).toBeLessThanOrEqual(1);
	const restored = reload(restricted);
	expect(cancellationQuote(restored)?.replacement).toEqual(alternative);
	const reassigned = reload(resolveCommitment(restored, target.id, alternative));
	expect(reassigned.signed?.contract).toEqual(alternative);
	expect(reassigned.credits).toBe(arrived.credits);
});
