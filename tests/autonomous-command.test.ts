import { expect, test } from 'bun:test';
import { createWeaponRecord } from '../src/arsenal';
import { planAutonomousDay } from '../src/autonomous-command';
import { createCampaign, enableContractBoards, getContracts, parseSavedCompany, signForLater, type Campaign } from '../src/campaign';
import { carrierCompany, commissionCarrier, transferAsset } from '../src/carriers';
import { commitFleetDay } from '../src/fleet-day';
import { getFleetOrder, setFleetOrder } from '../src/fleet-orders';
import { setFactionRule } from '../src/fleet-policy';
import { shipAccount, transferShipFunds } from '../src/ship-finances';
import { getSystemIntel } from '../src/universe';
import { withPilots, withPods, withRigs } from './company-fixture';

const fleet = function (): Campaign {
	const pilots = withPilots(withRigs(withPods({ ...createCampaign(1, 'career'), credits: 120_000, pilotWins: { flint: 3, kite: 3 },
		leadWins: { flint: 3, kite: 3 } }, 3), 'warden', 'kestrel-b'), 'flint', 'kite', 'switch');
	let company = commissionCarrier(commissionCarrier(pilots, 'flint'), 'kite');
	for (const [id, rig, transport] of [['carrier-1', 'warden', 'transport-2'], ['carrier-2', 'kestrel-b', 'transport-3']] as const) {
		company = transferAsset(transferAsset(company, 'wayfarer', id, { kind: 'rig', id: rig }), 'wayfarer', id, { kind: 'transport', id: transport });
	}
	company = transferAsset(company, 'wayfarer', 'carrier-1', { kind: 'pilot', id: 'switch' });
	return enableContractBoards(company);
};

const reload = function (campaign: Campaign): Campaign {
	const loaded = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!loaded) throw new Error('Autonomous day failed to reload');
	return loaded;
};

test('automatic dispatch preserves an assignment the player signed for later', function () {
	const funded = transferShipFunds(fleet(), 'carrier-1', 'grant', 1000);
	const preferred = planAutonomousDay(funded).campaign.operations?.[0]?.contract;
	if (!preferred) throw new Error('No preferred assignment');
	const held = reload(signForLater(funded, preferred));
	expect(held.signed?.contract).toEqual(preferred);
	const next = reload(commitFleetDay(held));
	expect(next.lastResult?.contract.id).not.toBe(preferred.id);
	expect(next.signed).toEqual(held.signed);
});

test('unfunded commanders hold until they can pay their own launch costs and book local returns exactly once', function () {
	const unfunded = { ...fleet(), repairDebt: 800, launchCredit: 500 };
	const held = planAutonomousDay(unfunded);
	expect(held.campaign.operations).toBeUndefined();
	expect(held.decisions.every(function (decision) { return decision.needsFunds; })).toBe(true);
	const start = transferShipFunds(transferShipFunds(unfunded, 'carrier-1', 'grant', 1000), 'carrier-2', 'grant', 1000);
	const projected = planAutonomousDay(start);
	const operations = projected.campaign.operations ?? [];
	expect(operations).toHaveLength(2);
	expect(new Set(operations.map(function (op) { return op.contract.id; })).size).toBe(2);
	expect(operations[0]).toMatchObject({ shipId: 'carrier-1', leaderId: 'switch', transportIds: ['transport-2'] });
	expect(operations[0]?.lineup[0]).toEqual({ pilotId: 'switch', frameId: 'warden' });
	expect(projected.decisions[0]?.message).toContain('Field lead Switch');
	expect(projected.decisions[0]?.message).toContain('Drop pod 02');
	expect(start.operations).toBeUndefined();
	const day = commitFleetDay(start);
	expect(day.lastOperationDay).toHaveLength(2);
	expect(day.credits).toBe(start.credits);
	expect(day.repairDebt).toBe(start.repairDebt);
	expect(day.launchCredit).toBe(start.launchCredit);
	for (const report of day.lastOperationDay ?? []) {
		expect(report.repairRepayment).toBeUndefined();
		if (!report.shipId) throw new Error('Missing ship settlement');
		const account = shipAccount(day, report.shipId);
		if (!account) throw new Error('Missing ship account');
		expect(account.current.revenue).toBe(report.payout);
		expect(account.current.expenses.deployment).toBeGreaterThan(0);
		expect(account.cash).toBe(1000 + report.payout - account.current.expenses.deployment);
	}
	expect(commitFleetDay(reload(day))).toEqual(commitFleetDay(day));
});

test('standing Hold and faction rules override available work and underfunded route requests persist across reload', function () {
	const start = fleet();
	const held = setFleetOrder(start, 'carrier-1', { kind: 'hold' });
	const owner = getSystemIntel(start, start.planetId).owner;
	const scoped = setFactionRule(setFactionRule(held, 'company', 'opponent', 'freeholds', false), 'carrier-2', 'employer', owner, false);
	const projected = planAutonomousDay(scoped);
	expect(projected.campaign.operations).toBeUndefined();
	expect(projected.decisions[0]?.message).toContain('under standing orders');
	expect(projected.decisions[1]).toMatchObject({ needsFunds: true });
	expect(projected.decisions[1]?.message).toContain('Cheapest route');
	const next = reload(commitFleetDay(scoped));
	expect(getFleetOrder(next, 'carrier-1')).toEqual({ kind: 'hold' });
	expect(next.commandDecisions?.find(function (entry) { return entry.shipId === 'carrier-2'; })?.needsFunds).toBe(true);
	const funded = transferShipFunds(next, 'carrier-2', 'grant', 1000);
	const route = getFleetOrder(planAutonomousDay(funded).campaign, 'carrier-2');
	expect(route?.kind).toBe('travel');
	if (route?.kind !== 'travel') throw new Error('Funded carrier did not find a route');
	expect(getContracts(funded, route.destination).some(function (job) { return job.employer !== owner && job.opponent !== 'freeholds'; })).toBe(true);
});

test('commander readiness distinguishes a funded repair from an unaffordable repair without using company cash', function () {
	const start = fleet();
	const damaged = { ...start, carriers: start.carriers?.map(function (ship) { return { ...ship, fleet: ship.fleet.map(function (rig) { return { ...rig, integrity: 35 }; }) }; }) ?? [] };
	const projected = planAutonomousDay(damaged);
	expect(projected.decisions[0]?.needsFunds).toBe(true);
	expect(projected.decisions[0]?.message).toContain('Repairing WARDEN');
	expect(projected.decisions[1]?.message).not.toContain('Repairing');
	const funded = transferShipFunds(damaged, 'carrier-1', 'grant', 12_000);
	const planned = planAutonomousDay(funded).campaign;
	expect(carrierCompany(planned, 'carrier-1')?.workOrders).toHaveLength(1);
	expect(carrierCompany(damaged, 'carrier-1')?.workOrders).toHaveLength(0);
	expect(shipAccount(planned, 'carrier-1')?.current.expenses.repairs).toBeGreaterThan(0);
	expect(planned.credits).toBe(funded.credits);
});

test('an unarmed ship buys a compatible weapon, fits it from local stores and retains the paid equipment after reload', function () {
	const company = fleet();
	const stripped = { ...company, carriers: (company.carriers ?? []).map(function (ship) {
		return ship.id === 'carrier-1' ? { ...ship, inventory: createWeaponRecord(function () { return 0; }),
			fleet: ship.fleet.map(function (rig) { return { ...rig, loadout: rig.loadout.map(function () { return null; }), reserves: rig.reserves.map(function () { return 0; }) }; }) } : ship;
	}) };
	expect(planAutonomousDay(stripped).decisions[0]?.needsFunds).toBe(true);
	const funded = transferShipFunds(stripped, 'carrier-1', 'grant', 5000);
	const projected = planAutonomousDay(funded);
	expect(projected.decisions[0]?.message).toContain('installation');
	expect(carrierCompany(projected.campaign, 'carrier-1')?.workOrders[0]?.kind).toBe('refit');
	const done = reload(commitFleetDay(funded));
	const local = carrierCompany(done, 'carrier-1');
	const weapon = local?.fleet[0]?.loadout.find(function (slot) { return slot !== null; });
	if (!local || !weapon) throw new Error('Missing installed weapon');
	expect(local.inventory[weapon]).toBe(1);
	expect(shipAccount(done, 'carrier-1')?.current.expenses.equipment).toBeGreaterThan(0);
	expect(done.credits).toBe(funded.credits);
});
