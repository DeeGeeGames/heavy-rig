import { expect, test } from 'bun:test';
import { abandonContract, createCampaign, enableContractBoards, getContracts, parseSavedCompany, stageOperation, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset } from '../src/carriers';
import { advanceFleetDays, commitFleetDay } from '../src/fleet-day';
import { getFleetOrder, prepareFleetDepartures, setFleetOrder } from '../src/fleet-orders';
import { getJumpRoute, tripDays } from '../src/universe';
import { withPilots, withPods, withRigs } from './company-fixture';

const fleet = function (): Campaign {
	const funded = { ...createCampaign(318, 'career'), credits: 99_000, leadWins: { kite: 3 }, pilotWins: { kite: 3 } };
	const ship = commissionCarrier(withPilots(withPods(withRigs(funded, 'warden'), 2), 'kite'), 'kite');
	const equipped = transferAsset(transferAsset(ship, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }),
		'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	return enableContractBoards(equipped);
};
const restore = function (company: Campaign): Campaign {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(company)));
	if (!saved) throw new Error('Fleet failed to reload');
	return saved;
};

test('departures charge once across a mixed live restart, and a named posting remains unclaimed until arrival', function () {
	expect(tripDays('meridian', 'cinder')).toBe(7);
	expect(getJumpRoute('system-48', 'system-71')).toEqual({ distanceLy: 94, fare: 1000 });
	expect(tripDays('system-48', 'system-71')).toBe(30);
	const company = fleet(), destination = 'system-40';
	const posting = getContracts(company, destination)[0], live = getContracts(company)[0];
	if (!posting || !live) throw new Error('Missing postings');
	const ordered = setFleetOrder(company, 'carrier-1', { kind: 'travel', destination, postingId: posting.id });
	expect(ordered.credits).toBe(company.credits);
	expect(getContracts(ordered, destination).some(function (contract) { return contract.id === posting.id; })).toBe(true);
	const joined = commitFleetDay(stageOperation(ordered, live.id));
	expect(joined.active?.id).toBe(live.id);
	expect(joined.credits).toBe(company.credits - getJumpRoute('meridian', destination).fare);
	const leg = joined.carriers?.[0]?.transit;
	expect(leg?.remainingDays).toBe(3);
	const once = abandonContract(joined);
	expect(once.carriers?.[0]?.transit?.remainingDays).toBe(2);
	const restored = abandonContract(restore(joined));
	expect(restored).toEqual(restore(once));
	const arrival = advanceFleetDays(restore(setFleetOrder(restored, 'wayfarer', { kind: 'hold' })));
	expect(arrival.carriers?.[0]?.planetId).toBe(destination);
	expect(arrival.credits).toBe(joined.credits);
	expect(arrival.lastFleetActivity?.map(function (entry) { return entry.kind; })).toEqual(['hold', 'staged']);
	expect(getFleetOrder(arrival, 'wayfarer')).toEqual({ kind: 'hold' });
	expect(arrival.operations?.[0]?.contract.id).toBe(posting.id);
	expect(stageOperation(arrival, posting.id)).toBe(arrival);
});

test('a local ship can take another carrier’s targeted posting while it travels, and the arriving carrier holds', function () {
	const company = fleet(), destination = 'system-40';
	const docked: Campaign = { ...company, carriers: company.carriers?.map(function (ship) { return { ...ship, planetId: destination } as const; }) ?? [] };
	const posting = getContracts(docked, destination)[0];
	if (!posting) throw new Error('Missing remote posting');
	const ordered = setFleetOrder(docked, 'wayfarer', { kind: 'travel', destination, postingId: posting.id });
	const working = stageOperation(ordered, posting.id, 'carrier-1');
	expect(working.operations?.[0]?.shipId).toBe('carrier-1');
	const departed = commitFleetDay(working);
	expect(departed.lastResult?.contract.id).toBe(posting.id);
	const arrival = advanceFleetDays(restore(departed));
	expect(arrival.planetId).toBe(destination);
	expect(arrival.lastFleetActivity?.find(function (entry) { return entry.shipId === 'wayfarer'; })?.kind).toBe('missed');
	expect(getFleetOrder(arrival, 'wayfarer')).toEqual({ kind: 'hold' });
	expect(arrival.operations?.length ?? 0).toBe(0);
});

test('simultaneous unaffordable departures leave every ship docked and all funds intact', function () {
	let company = { ...fleet(), credits: 250 };
	for (const id of ['wayfarer', 'carrier-1'] as const) company = setFleetOrder(company, id, { kind: 'travel', destination: 'cinder' });
	expect(prepareFleetDepartures(company)).toBe(company);
	expect(commitFleetDay(company)).toBe(company);
	expect(company.transit).toBeUndefined();
	expect(company.carriers?.[0]?.transit).toBeUndefined();
});
