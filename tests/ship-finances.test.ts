import { expect, test } from 'bun:test';
import { createCampaign, parseSavedCompany, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset, updateCarrier } from '../src/carriers';
import { buyFrame, buyTransport, cancelWorkOrder, queueRepair } from '../src/company';
import { closeFleetAccounts, recordShipExpense, recordShipRevenue, setShipPayoutPolicy, shipAccount, shipProfit, transferShipFunds, withShipAccount } from '../src/ship-finances';
import { withPilots } from './company-fixture';
import { advanceFronts } from '../src/fronts';

const shipId = 'carrier-1';
const fleet = function (): Campaign {
	return commissionCarrier(withPilots({ ...createCampaign(0), pilotWins: { flint: 3 }, leadWins: { flint: 3 }, credits: 99_000 }, 'flint'), 'flint');
};
const accountOf = function (campaign: Campaign) {
	const account = shipAccount(campaign, shipId);
	if (!account) throw new Error('Missing ship account');
	return account;
};
const reload = function (campaign: Campaign): Campaign {
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!restored) throw new Error('Ship ledger failed to round-trip');
	return restored;
};

test('monthly payout excludes grants and only pays positive operating profit, even after an earlier loss', function () {
	const start = fleet();
	const granted = transferShipFunds(start, shipId, 'grant', 1000);
	const loss = withShipAccount(granted, shipId, recordShipExpense(accountOf(granted), 'payroll', 1500));
	expect(accountOf(loss).arrears).toBe(500);
	const closed = closeFleetAccounts({ ...loss, day: 31, universe: advanceFronts(loss, 31) });
	expect(accountOf(closed).lastMonth?.payouts).toBe(0);
	expect(accountOf(closed).lastMonth?.closingArrears).toBe(500);
	const injection = transferShipFunds(reload(closed), shipId, 'grant', 2500);
	const operating = recordShipExpense(recordShipRevenue(accountOf(injection), 10_000), 'repairs', 6000);
	const monthEnd = closeFleetAccounts({ ...withShipAccount(injection, shipId, operating), day: 61, universe: advanceFronts(injection, 61) });
	const restored = reload(monthEnd), ship = accountOf(restored), report = ship.lastMonth;
	if (!report) throw new Error('Missing month-end report');
	expect(shipProfit(report)).toBe(4000);
	expect(report).toMatchObject({ openingCash: 0, openingArrears: 500, revenue: 10_000, grants: 2500, payouts: 800, closingCash: 5200, closingArrears: 0 });
	expect(restored.credits).toBe(start.credits - 3500 + 800);
	expect(closeFleetAccounts(restored)).toEqual(restored);
	expect(parseSavedCompany({ ...restored, carriers: restored.carriers?.map(function (carrier) { return { ...carrier, account: { ...ship, cash: ship.cash + 1 } }; }) })).toBeUndefined();
});

test('a fixed daily sweep and remote withdrawal reconcile with player cash; compounded capital purchases retain separate categories', function () {
	const start = fleet();
	const distant = { ...start, carriers: start.carriers?.map(function (ship) { return { ...ship, planetId: 'cinder' as const }; }) ?? [] };
	const limited = setShipPayoutPolicy(distant, shipId, { kind: 'limit', limit: 5000 });
	const funded = transferShipFunds(limited, shipId, 'grant', 6200);
	const swept = closeFleetAccounts({ ...funded, day: 2 });
	expect(accountOf(swept).cash).toBe(5000);
	expect(accountOf(swept).current.payouts).toBe(1200);
	expect(swept.credits).toBe(start.credits - 5000);
	const withdrawn = transferShipFunds(reload(swept), shipId, 'withdraw', 300);
	expect(accountOf(withdrawn).current.withdrawals).toBe(300);
	expect(withdrawn.credits).toBe(start.credits - 4700);
	const capital = transferShipFunds(start, shipId, 'grant', 25_000);
	const bought = updateCarrier(capital, shipId, function (local) { return buyTransport(buyFrame(local, 'kestrel'), 'shuttle'); });
	const ledger = accountOf(reload(bought));
	expect(ledger.current.expenses.rigs).toBeGreaterThan(0);
	expect(ledger.current.expenses.transports).toBe(2000);
	expect(ledger.cash).toBe(25_000 - ledger.current.expenses.rigs - ledger.current.expenses.transports);
	expect(bought.credits).toBe(capital.credits);
});

test('cancelling repairs refunds the original payer after backup import', function () {
	const start = fleet();
	const damaged = { ...start, fleet: start.fleet.map(function (rig) { return { ...rig, integrity: 70 }; }) };
	const equipped = transferAsset(damaged, 'wayfarer', shipId, { kind: 'rig', id: 'kestrel' });
	const funded = transferShipFunds(equipped, shipId, 'grant', 25_000);
	const queued = updateCarrier(funded, shipId, function (local) { return queueRepair(local, 'kestrel'); });
	const ship = queued.carriers?.[0], order = ship?.workOrders[0];
	if (!ship || order?.kind !== 'repair' || !order.payment?.paidByShip) throw new Error('Missing paid repair');
	const cancel = function (local: Campaign) { return cancelWorkOrder(local, 'kestrel'); };
	const cancelled = updateCarrier(reload(queued), shipId, cancel);
	expect(cancelled.credits).toBe(funded.credits);
	expect(accountOf(cancelled)).toEqual(accountOf(funded));
	// Prior to ship operating accounts, Engineering took the company payment.
	const { account: _account, ...olderShip } = ship;
	const { paidByShip: _shipPaid, ...olderPayment } = order.payment;
	const old = reload({ ...queued, credits: start.credits - order.payment.paid, carriers: [{ ...olderShip, workOrders: [{ ...order, payment: olderPayment }] }] });
	const refunded = updateCarrier(old, shipId, cancel);
	expect(refunded.credits).toBe(start.credits);
	expect(accountOf(reload(refunded)).cash).toBe(0);
	expect(updateCarrier(refunded, shipId, cancel)).toBe(refunded);
});
