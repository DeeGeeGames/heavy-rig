import { shipAccount, transferShipFunds } from '../src/ship-finances';
import { expect, test } from 'bun:test';
import { acceptContract, abandonContract, createCampaign, getContracts, lifelineOffer, parseSavedCompany, settleContract, stageOperation, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset } from '../src/carriers';
import { deploymentFee, financeLaunch } from '../src/deployment-fees';
import { sponsoredLaunch } from '../src/sponsorship';
import { advanceFleetDays, commitFleetDay } from '../src/fleet-day';
import { getFleetOrder, prepareFleetDepartures, setFleetOrder } from '../src/fleet-orders';
import { getJumpRoute, tripDays } from '../src/universe';
import { withPilots, withPods, withRigs } from './company-fixture';

const fleet = function (start = createCampaign(318, 'career')): Campaign {
	const funded = { ...start, credits: 99_000, leadWins: { kite: 3 }, pilotWins: { kite: 3 } };
	const ship = commissionCarrier(withPilots(withPods(withRigs(funded, 'warden'), 2), 'kite'), 'kite');
	const equipped = transferAsset(transferAsset(ship, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }),
		'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	return transferShipFunds(equipped, 'carrier-1', 'grant', 1000);
};
const restore = function (company: Campaign): Campaign {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(company)));
	if (!saved) throw new Error('Fleet failed to reload');
	return saved;
};

test('a missed booking with no onward fare can be recovered locally through reload, failure and a paid return to work', function () {
	const fresh = { ...createCampaign(19, 'career'), credits: 250, events: { nextDay: 20 } };
	expect(lifelineOffer({ ...fresh, credits: 0 })).toBeUndefined();
	const destination = 'cinder';
	const target = getContracts(fresh, destination)[0];
	if (!target?.expiresDay) throw new Error('Expected the Cinder booking');
	const booked = setFleetOrder(fresh, 'wayfarer', { kind: 'travel', destination, postingId: target.id });
	const arrived = restore(advanceFleetDays(booked));
	expect(arrived.day).toBe(target.expiresDay);
	expect(arrived.planetId).toBe(destination);
	expect(arrived.credits).toBe(0);
	expect(getFleetOrder(arrived, 'wayfarer')).toEqual({ kind: 'hold' });
	expect(lifelineOffer({ ...arrived, credits: 250 })).toBeUndefined();
	const relief = lifelineOffer(arrived);
	if (!relief) throw new Error('Stranded with no local work');
	const funded = fleet(arrived);
	const transferred = restore(transferShipFunds(funded, 'carrier-1', 'grant', funded.credits));
	expect(transferred.credits).toBe(0);
	expect(stageOperation(transferred, relief.id)).toBe(transferred);
	const sponsored = sponsoredLaunch(arrived, relief, 'full');
	if (!sponsored) throw new Error('Missing sponsored relief launch');
	const live = restore(sponsored.launched);
	expect(getFleetOrder(live, 'wayfarer')).toBeUndefined();
	expect(live.active).toEqual(relief);
	expect(parseSavedCompany({ ...live, active: { ...relief, reward: 90_000 } })).toBeUndefined();
	const failed = restore(settleContract(live, false));
	expect(failed.credits).toBe(0);
	expect(lifelineOffer(failed)).toEqual(relief);
	const staged = restore(stageOperation(failed, relief.id));
	expect(commitFleetDay(staged)).toBe(staged);
	const retry = restore(commitFleetDay(financeLaunch(staged)));
	expect(retry.active).toEqual(relief);
	const paid = restore(settleContract(retry, true));
	expect(paid.reputation).toEqual(arrived.reputation);
	expect(paid.lastResult?.territory).toBeUndefined();
	expect(lifelineOffer(paid)).toBeUndefined();
	expect(settleContract(paid, true)).toBe(paid);
	const work = getContracts(paid, 'meridian')[0];
	if (!work) throw new Error('Expected paid work at Meridian');
	const back = advanceFleetDays(setFleetOrder(paid, 'wayfarer', { kind: 'travel', destination: work.planetId, postingId: work.id }));
	expect(back.operations?.[0]?.contract.id).toBe(work.id);
	expect(back.fleet[0]?.loadout).toEqual(fresh.fleet[0]?.loadout);
	expect(commitFleetDay(back).active).toEqual(work);
});

test('departures charge once across a mixed live restart, and a named posting remains unclaimed until arrival', function () {
	expect(tripDays('meridian', 'cinder')).toBe(7);
	expect(getJumpRoute('system-48', 'system-71')).toEqual({ distanceLy: 77, fare: 1000 });
	expect(tripDays('system-48', 'system-71')).toBe(25);
	const company = fleet(), destination = 'system-33';
	const posting = getContracts(company, destination)[0], live = getContracts(company)[0];
	if (!posting || !live) throw new Error('Missing postings');
	const ordered = setFleetOrder(company, 'carrier-1', { kind: 'travel', destination, postingId: posting.id });
	expect(ordered.credits).toBe(company.credits);
	expect(getContracts(ordered, destination).some(function (contract) { return contract.id === posting.id; })).toBe(true);
	const joined = commitFleetDay(stageOperation(ordered, live.id));
	expect(joined.active?.id).toBe(live.id);
	expect(joined.credits).toBe(company.credits - deploymentFee(company, company.lineup));
	expect(shipAccount(joined, 'carrier-1')?.current.expenses.travel).toBe(getJumpRoute('meridian', destination).fare);
	const leg = joined.carriers?.[0]?.transit;
	expect(leg?.remainingDays).toBe(3);
	const once = abandonContract(joined);
	expect(once.carriers?.[0]?.transit?.remainingDays).toBe(2);
	const restored = abandonContract(restore(joined));
	expect(restored).toEqual(restore(once));
	const arrival = advanceFleetDays(restore(setFleetOrder(restored, 'wayfarer', { kind: 'hold' })));
	expect(arrival.carriers?.[0]?.planetId).toBe(destination);
	expect(arrival.credits).toBe(joined.credits);
	expect(shipAccount(arrival, 'carrier-1')?.current.expenses.travel).toBe(250);
	expect(arrival.lastFleetActivity?.map(function (entry) { return entry.kind; })).toEqual(['hold', 'staged']);
	expect(getFleetOrder(arrival, 'wayfarer')).toEqual({ kind: 'hold' });
	expect(arrival.operations?.[0]?.contract.id).toBe(posting.id);
	expect(stageOperation(arrival, posting.id)).toBe(arrival);
});

test('a local ship can take another carrier’s targeted posting while it travels, and the arriving carrier holds', function () {
	const company = fleet(), destination = 'system-33';
	const docked: Campaign = { ...company, carriers: company.carriers?.map(function (ship) { return { ...ship, planetId: destination } as const; }) ?? [] };
	const posting = getContracts(docked, destination)[0];
	if (!posting) throw new Error('Missing remote posting');
	const ordered = setFleetOrder(docked, 'wayfarer', { kind: 'travel', destination, postingId: posting.id });
	const working = stageOperation(ordered, posting.id, 'carrier-1');
	expect(working.operations?.[0]?.shipId).toBe('carrier-1');
	const departed = commitFleetDay(working);
	expect(departed.lastResult?.contract.id).toBe(posting.id);
	const arrival = advanceFleetDays(restore(setFleetOrder(departed, 'carrier-1', { kind: 'hold' })));
	expect(arrival.planetId).toBe(destination);
	expect(arrival.lastFleetActivity?.find(function (entry) { return entry.shipId === 'wayfarer'; })?.kind).toBe('missed');
	expect(getFleetOrder(arrival, 'wayfarer')).toEqual({ kind: 'hold' });
	expect(arrival.operations?.length ?? 0).toBe(0);
});

test('simultaneous unaffordable departures leave every ship docked and all funds intact', function () {
	let company = fleet();
	for (const id of ['wayfarer', 'carrier-1'] as const) company = setFleetOrder(company, id, { kind: 'travel', destination: 'cinder' });
	company = transferShipFunds(company, 'carrier-1', 'withdraw', 1000);
	expect(prepareFleetDepartures(company)).toBe(company);
	expect(commitFleetDay(company)).toBe(company);
	expect(company.transit).toBeUndefined();
	expect(company.carriers?.[0]?.transit).toBeUndefined();
});

test('Engineering can wait on a signed sortie while a paid carrier arrives for a named posting', function () {
	const start = fleet(), destination = 'system-33';
	const away = getContracts(start, destination)[0], home = getContracts(start)[0];
	if (!away || !home) throw new Error('Expected two postings');
	const transit = prepareFleetDepartures(setFleetOrder(start, 'carrier-1', { kind: 'travel', destination, postingId: away.id }));
	const signed = acceptContract(transit, home.id);
	const arrival = restore(advanceFleetDays(signed, 8));
	expect(arrival.day).toBe(signed.day + 3);
	expect(arrival.active).toEqual(signed.active);
	expect(arrival.carriers?.[0]?.planetId).toBe(destination);
	expect(arrival.boardRevision).toBe(signed.boardRevision);
	expect(arrival.boardReputation).toEqual(signed.boardReputation);
	expect(getFleetOrder(arrival, 'carrier-1')).toMatchObject({ kind: 'travel', postingId: away.id });
	const settled = restore(abandonContract(arrival));
	expect(settled.lastResult?.aborted).toBe(true);
	expect(settled.operations?.[0]?.contract).toEqual(away);
	expect(settled.carriers?.[0]?.account?.current.expenses.travel).toBe(250);
});
