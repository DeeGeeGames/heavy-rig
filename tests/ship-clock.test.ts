import { expect, test } from 'bun:test';
import { acceptContract, assignOperationSlot, createCampaign, getContracts, getFaction, parseSavedCompany, stageOperation, type Campaign } from '../src/campaign';
import { carrierCompany, commissionCarrier, transferAsset, updateCarrier } from '../src/carriers';
import { deploymentFee } from '../src/deployment-fees';
import { forecastCalendar, monthlyUpkeep, queueRefit, queueRepair } from '../src/company';
import { getFleetOrder, setFleetOrder } from '../src/fleet-orders';
import { setFactionRule } from '../src/fleet-policy';
import { executeShipClock, reviewShipClock, shipClockLog, shipClockOutcome, shipClockStopReason } from '../src/ship-clock';
import { shipAccount, transferShipFunds } from '../src/ship-finances';
import { getJumpRoute } from '../src/universe';
import { answerDecision, withPilots, withPods, withRigs } from './company-fixture';

const company = function (seed = 318): Campaign { return { ...createCampaign(seed, 'career'), events: { nextDay: 13 } }; };
const fleet = function (seed = 318): Campaign {
	const start = { ...company(seed), credits: 99_000, leadWins: { kite: 3 }, pilotWins: { kite: 3 } };
	return transferShipFunds(commissionCarrier(withPilots(start, 'kite'), 'kite'), 'carrier-1', 'grant', 1_000);
};
const firstContract = function (campaign: Campaign) {
	const contract = getContracts(campaign)[0];
	if (!contract) throw new Error('Expected a local contract');
	return contract;
};

test('idle and queued one-day orders advance only on commit, with the paid leg recoverable from a save', function () {
	const start = company();
	expect(executeShipClock(start, 'day').day).toBe(start.day + 1);
	const queued = setFleetOrder(start, 'wayfarer', { kind: 'travel', destination: 'cinder' });
	const order = reviewShipClock(queued);
	expect(order.selected.id).toBe('day');
	expect(order.command).toContain('Depart & advance 1 day');
	expect(order.events).toContainEqual(expect.objectContaining({ day: 1, detail: expect.stringContaining('Company funds go from 750 CR to 500 CR') }));
	expect(queued.credits).toBe(750);
	expect(queued.transit).toBeUndefined();
	const departed = executeShipClock(queued, order.selected.id);
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(departed)));
	if (!saved) throw new Error('Paid transit leg failed to reload');
	expect(saved.transit?.remainingDays).toBe(6);
	expect(shipClockLog(saved, 'wayfarer')).toEqual({ day: 1, text: expect.stringContaining('departed Meridian for Cinder. Paid 250 CR') });
	const arrival = reviewShipClock(saved);
	expect(arrival.selected).toMatchObject({ scheduled: true, day: 8, label: expect.stringContaining('Cinder') });
	expect(arrival.command).toBe('Advance to Cinder');
	const arrived = executeShipClock(saved, arrival.selected.id);
	expect(arrived).toMatchObject({ day: 8, planetId: 'cinder', credits: 500 });
	expect(arrived.transit).toBeUndefined();
	expect(shipClockOutcome(saved, arrived)).toContain('Arrived at Cinder');
	expect(shipClockStopReason(saved, arrived, arrival.selected)).toBeUndefined();
	expect(shipClockLog(arrived, 'wayfarer')?.text).toContain('Arrived at Cinder');
	expect(executeShipClock(arrived, arrival.selected.id)).toBe(arrived);
});

test('an earlier carrier arrival pauses a longer target and resuming preserves both paid fares', function () {
	const start = fleet();
	const ordered = setFleetOrder(setFleetOrder(start, 'wayfarer', { kind: 'travel', destination: 'cinder' }),
		'carrier-1', { kind: 'travel', destination: 'system-33' });
	const target = reviewShipClock(ordered).targets.find(function (entry) { return entry.label.includes('Cinder'); });
	if (!target) throw new Error('Missing Wayfarer arrival');
	const preview = reviewShipClock(ordered, target.id);
	expect(preview.command).toContain('3 days · 500 CR');
	expect(preview.events).toContainEqual(expect.objectContaining({ day: 1, detail: expect.stringContaining('Carrier 01 funds go from 1,000 CR to 750 CR') }));
	expect(preview.events).toContainEqual(expect.objectContaining({ day: 4, detail: 'The clock pauses here.' }));
	expect(preview.events).toContainEqual(expect.objectContaining({ day: 8, detail: 'After you resume.' }));
	const paused = executeShipClock(ordered, target.id);
	expect(paused.day).toBe(4);
	expect(paused.transit?.remainingDays).toBe(4);
	expect(shipClockStopReason(ordered, paused, target)).toContain('Carrier 01 · Arrived');
	expect(paused.credits).toBe(start.credits - 250);
	expect(shipAccount(paused, 'carrier-1')?.cash).toBe(750);
	const postings = getContracts(paused, 'system-33');
	expect(postings.length).toBeGreaterThan(0);
	const holding = setFleetOrder(paused, 'carrier-1', { kind: 'hold' });
	const resumed = reviewShipClock(holding, target.id, 'wayfarer', target.id);
	expect(resumed.selected.id).toBe(target.id);
	expect(resumed.command).toBe('Resume to Cinder');
	const arrived = executeShipClock(holding, target.id);
	expect(arrived.planetId).toBe('cinder');
	expect(arrived.credits).toBe(paused.credits);
	expect(shipAccount(arrived, 'carrier-1')?.cash).toBe(750);
	expect(getContracts(arrived, 'system-33')).toEqual(postings);
});

test.each(['route', 'contract'] as const)('a carrier becoming ready midway pauses before its newly proposed %s', function (nextOrder) {
	const supplied = withPods(withRigs(fleet(17), 'warden'), 2);
	const equipped = transferAsset(transferAsset(supplied, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }),
		'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	const refitting = updateCarrier(equipped, 'carrier-1', function (local) {
		const rig = local.fleet[0];
		if (!rig) throw new Error('Missing carrier rig');
		const unfitted = { ...rig, loadout: rig.loadout.map(function (weapon, slot) { return slot === 0 ? null : weapon; }),
			reserves: rig.reserves.map(function (rounds, slot) { return slot === 0 ? 0 : rounds; }) };
		return queueRefit({ ...local, fleet: [unfitted] }, rig.frameId, rig.loadout, rig.reserves);
	});
	const start = nextOrder === 'contract' ? refitting : setFactionRule(setFactionRule(refitting, 'carrier-1', 'employer', 'freeholds', false),
		'carrier-1', 'employer', 'accord', false);
	const ordered = setFleetOrder(start, 'wayfarer', { kind: 'travel', destination: 'cinder' });
	const target = reviewShipClock(ordered).targets.find(function (entry) { return entry.label.includes('Cinder'); });
	if (!target) throw new Error('Missing home arrival');
	const preview = reviewShipClock(ordered, target.id);
	expect(preview.summary).toContain('new orders');
	expect(preview.events).toContainEqual(expect.objectContaining({ day: 2, detail: 'Carrier 01' }));
	const paused = executeShipClock(ordered, target.id);
	expect(paused).toMatchObject({ day: 2, transit: { destination: 'cinder', remainingDays: 6 }, reputation: ordered.reputation });
	expect(paused.carriers?.[0]?.workOrders).toHaveLength(0);
	expect(paused.carriers?.[0]?.transit).toBeUndefined();
	expect(paused.operations).toBeUndefined();
	expect(paused.lastOperationDay).toBeUndefined();
	expect(shipAccount(paused, 'carrier-1')?.cash).toBe(1_000);
	expect(shipClockStopReason(ordered, paused, target)).toContain('New fleet orders are ready');
	const revised = reviewShipClock(paused, target.id, 'wayfarer', target.id);
	expect(revised.selected.id).toBe(target.id);
	const accepted = executeShipClock(paused, target.id);
	const local = carrierCompany(paused, 'carrier-1');
	if (!local) throw new Error('Carrier unavailable after refit');
	if (nextOrder === 'route') {
		const leg = accepted.carriers?.[0]?.transit;
		if (!leg) throw new Error('Expected carrier to depart on the approved route');
		const { fare } = getJumpRoute(local.planetId, leg.destination);
		expect(revised.events).toContainEqual(expect.objectContaining({ day: 2, detail: expect.stringContaining(`Carrier 01 funds go from 1,000 CR to ${1_000 - fare} CR`) }));
		expect(shipAccount(accepted, 'carrier-1')?.current.expenses.travel).toBe(fare);
	} else {
		const fee = deploymentFee(local, local.lineup);
		expect(revised.events).toContainEqual(expect.objectContaining({ day: 2, text: expect.stringContaining('Dispatch crew'), detail: expect.stringContaining(`${fee} CR`) }));
		expect(shipAccount(accepted, 'carrier-1')?.current.expenses.deployment).toBe(fee);
		const report = accepted.lastOperationDay?.[0];
		if (!report?.contract.nonState) throw new Error('Expected local security work');
		expect(report.shipId).toBe('carrier-1');
		expect(accepted.reputation).toEqual({ ...paused.reputation, [report.contract.employer]: report.contract.favor });
	}
});

test('live orders disclose a separate carrier departure and standing cost, then lock the committed day until return', function () {
	const start = { ...fleet(), planetId: 'cinder' as const, companyReputation: 1_800 };
	const contract = firstContract(start);
	expect(contract.hostility).toBeGreaterThan(0);
	const ordered = setFleetOrder(start, 'carrier-1', { kind: 'travel', destination: 'system-33' });
	const staged = stageOperation(ordered, contract.id);
	const preview = reviewShipClock(staged);
	expect(preview.live).toBe(true);
	expect(preview.targets).toHaveLength(1);
	expect(preview.events).toContainEqual(expect.objectContaining({ text: expect.stringContaining(contract.title),
		detail: expect.stringContaining(`${getFaction(contract.opponent).name} standing 0 → ${-contract.hostility}`) }));
	expect(preview.events).toContainEqual(expect.objectContaining({ detail: expect.stringContaining('Carrier 01 funds') }));
	expect(staged.reputation[contract.opponent]).toBe(0);
	const deployed = executeShipClock(staged, preview.selected.id);
	expect(deployed.day).toBe(staged.day);
	expect(deployed.deployed).toBeDefined();
	expect(deployed.credits).toBe(start.credits - deploymentFee(start, start.lineup));
	expect(deployed.reputation[contract.opponent]).toBe(-contract.hostility);
	expect(deployed.carriers?.[0]?.transit?.remainingDays).toBe(3);
	expect(shipClockLog(deployed, 'carrier-1')?.day).toBe(deployed.day);
	expect(reviewShipClock(deployed).issue).toBeDefined();
	expect(executeShipClock(deployed, 'day')).toBe(deployed);
});

test('crew-only orders forecast the report and upkeep before the authoritative settlement', function () {
	const start = withPilots({ ...forecastCalendar(createCampaign(317, 'career'), 29), credits: 20_000, events: { nextDay: 35 } }, 'kite');
	const contract = firstContract(start);
	const staged = assignOperationSlot(stageOperation(start, contract.id), contract.id, 0, { pilotId: 'kite', frameId: 'kestrel' });
	const preview = reviewShipClock(staged);
	expect(preview.live).toBe(false);
	expect(preview.waiting).toBe(false);
	const fee = deploymentFee(start, [{ pilotId: 'kite', frameId: 'kestrel' }]);
	expect(preview.events).toContainEqual(expect.objectContaining({ text: expect.stringContaining('Dispatch crew'), detail: expect.stringContaining(`${fee} CR`) }));
	expect(preview.events).toContainEqual({ day: 31, text: 'Crew sortie reports arrive' });
	expect(preview.events).toContainEqual(expect.objectContaining({ day: 31, text: expect.stringContaining(monthlyUpkeep(staged).toLocaleString()) }));
	expect(staged.lastOperationDay).toBeUndefined();
	const settled = executeShipClock(staged, preview.selected.id);
	expect(settled.day).toBe(31);
	const report = settled.lastOperationDay?.[0];
	if (!report) throw new Error('Missing crew settlement');
	expect(report.contract.id).toBe(contract.id);
	expect(settled.credits).toBe(start.credits - fee + report.payout - monthlyUpkeep(staged));
	expect(shipClockLog(settled, 'wayfarer')?.text).toContain(contract.title);
});

test('a passive wait stays passive when an earlier repair restores a staged squad and new travel is queued', function () {
	const start = transferShipFunds(withRigs(fleet(), 'warden'), 'carrier-1', 'grant', 10_000), contract = firstContract(start);
	const damaged = { ...start, fleet: start.fleet.map(function (rig) { return { ...rig, integrity: rig.frameId === 'kestrel' ? 80 : 40 }; }) };
	const assigned = transferAsset(damaged, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' });
	const repairing = updateCarrier(queueRepair(assigned, 'kestrel'), 'carrier-1', function (local) { return queueRepair(local, 'warden'); });
	const ordered = setFleetOrder(repairing, 'carrier-1', { kind: 'travel', destination: 'cinder' });
	const staged = stageOperation(ordered, contract.id);
	const repair = reviewShipClock(staged).targets.find(function (entry) { return entry.detail === 'Carrier 01' && entry.label.includes('repair complete'); });
	if (!repair) throw new Error('Missing auxiliary repair target');
	const wait = reviewShipClock(staged, repair.id);
	expect(wait).toMatchObject({ waiting: true, live: false });
	expect(wait.issue).toBeUndefined();
	expect(wait.targets.some(function (entry) { return entry.label.includes('Cinder'); })).toBe(false);
	expect(wait.events).toContainEqual(expect.objectContaining({ day: 2, detail: 'HRV Wayfarer' }));
	expect(repair.day).toBe(4);
	const repaired = executeShipClock(staged, repair.id);
	expect(repaired.day).toBe(repair.day);
	expect(repaired.workOrders).toHaveLength(0);
	expect(repaired.carriers?.[0]?.workOrders).toHaveLength(0);
	expect(repaired.operations?.[0]?.contract.id).toBe(contract.id);
	expect(repaired.carriers?.[0]?.transit).toBeUndefined();
	expect(getFleetOrder(repaired, 'carrier-1')?.kind).toBe('travel');
	expect(shipAccount(repaired, 'carrier-1')?.cash).toBe(shipAccount(staged, 'carrier-1')?.cash);
	expect(reviewShipClock(repaired).live).toBe(true);
	const signed = acceptContract(start, contract.id);
	expect(reviewShipClock(signed)).toMatchObject({ waiting: true, live: false });
	const waited = executeShipClock(signed, 'day');
	expect(waited.day).toBe(signed.day + 1);
	expect(waited.active).toEqual(signed.active);
	expect(waited.deployed).toBeUndefined();
});

test('an unannounced shipboard decision can interrupt scheduled work and the same target resumes after the decision', function () {
	const start = company();
	const damaged = { ...start, credits: 10_000, events: { nextDay: 2 }, fleet: start.fleet.map(function (rig) { return { ...rig, integrity: 40 }; }) };
	const repairing = queueRepair(damaged, 'kestrel');
	const target = reviewShipClock(repairing).targets.find(function (entry) { return entry.scheduled; });
	if (!target) throw new Error('Missing repair target');
	const forecast = reviewShipClock(repairing, target.id).events;
	expect(forecast).toContainEqual(expect.objectContaining({ day: target.day, text: expect.stringContaining('repair completes') }));
	expect(forecast.some(function (event) { return event.day === damaged.events.nextDay; })).toBe(false);
	const paused = executeShipClock(repairing, target.id);
	expect(paused.day).toBe(2);
	expect(paused.events?.pending).toBeDefined();
	expect(shipClockStopReason(repairing, paused, target)).toContain('Shipboard decision');
	expect(reviewShipClock(paused).issue).toContain('Resolve the shipboard decision');
	expect(executeShipClock(paused, 'day')).toBe(paused);
	const answered = answerDecision(paused);
	expect(reviewShipClock(answered, target.id, 'wayfarer', target.id).command).toBe('Resume to repair completion');
	expect(executeShipClock(answered, target.id).workOrders).toHaveLength(0);
});
