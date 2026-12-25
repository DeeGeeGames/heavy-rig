import { MAX_CREDITS, type Campaign } from './campaign';
import type { CarrierId } from './carriers';
import { UPKEEP_MONTH_DAYS } from './company';

export const SHIP_EXPENSES = ['repairs', 'payroll', 'rigUpkeep', 'transportUpkeep', 'travel', 'deployment', 'hires', 'equipment', 'rigs', 'transports', 'other'] as const;
export type ShipExpense = typeof SHIP_EXPENSES[number];
export type PayoutPolicy = { readonly kind: 'limit'; readonly limit: number } | { readonly kind: 'share'; readonly percent: number };
export interface ShipMonth {
	readonly startDay: number;
	readonly openingCash: number;
	readonly openingArrears: number;
	readonly revenue: number;
	readonly expenses: Readonly<Record<ShipExpense, number>>;
	readonly grants: number;
	readonly withdrawals: number;
	readonly payouts: number;
}
export interface ClosedShipMonth extends ShipMonth { readonly endDay: number; readonly closingCash: number; readonly closingArrears: number }
export interface ShipAccount {
	readonly cash: number;
	readonly arrears: number;
	readonly policy: PayoutPolicy;
	readonly current: ShipMonth;
	readonly lastMonth?: ClosedShipMonth;
	readonly lastSettledDay: number;
}
export type TransferDirection = 'grant' | 'withdraw';
const newMonth = function (startDay: number, openingCash: number, openingArrears: number): ShipMonth {
	return { startDay, openingCash, openingArrears, revenue: 0, expenses: { repairs: 0, payroll: 0, rigUpkeep: 0, transportUpkeep: 0, travel: 0, deployment: 0, hires: 0, equipment: 0, rigs: 0, transports: 0, other: 0 },
		grants: 0, withdrawals: 0, payouts: 0 };
};
export const newShipAccount = function (day: number): ShipAccount {
	return { cash: 0, arrears: 0, policy: { kind: 'share', percent: 20 }, current: newMonth(day, 0, 0), lastSettledDay: day };
};
export const shipProfit = function (month: ShipMonth): number {
	return month.revenue - SHIP_EXPENSES.reduce(function (sum, category) { return sum + month.expenses[category]; }, 0);
};
export const shipAccount = function (campaign: Campaign, id: CarrierId): ShipAccount | undefined {
	const ship = id !== 'wayfarer' && campaign.carriers?.find(function (entry) { return entry.id === id; });
	return ship ? ship.account ?? newShipAccount(campaign.day) : undefined;
};
export const withShipAccount = function (campaign: Campaign, id: CarrierId, account: ShipAccount): Campaign {
	return !campaign.carriers || id === 'wayfarer' ? campaign : { ...campaign, carriers: campaign.carriers.map(function (ship) { return ship.id === id ? { ...ship, account } : ship; }) };
};
const netBalance = function (account: ShipAccount): number { return account.cash - account.arrears; };

// Grants and earned receipts pay existing obligations first. An unpaid invoice
// is an expense in the month incurred, so repaying arrears never books it twice.
const post = function (account: ShipAccount, amount: number, entry: (applied: number) => ShipMonth): ShipAccount {
	if (!Number.isSafeInteger(amount) || amount === 0) return account;
	const old = netBalance(account);
	const net = Math.max(-MAX_CREDITS, Math.min(MAX_CREDITS, old + amount));
	return { ...account, cash: Math.max(0, net), arrears: Math.max(0, -net), current: entry(net - old) };
};
export const recordShipExpense = function (account: ShipAccount, category: ShipExpense, amount: number): ShipAccount {
	if (amount < 0 && category !== 'repairs') return account;
	return post(account, -amount, function (applied) {
		return { ...account.current, expenses: { ...account.current.expenses, [category]: account.current.expenses[category] - applied } };
	});
};
export const recordShipRevenue = function (account: ShipAccount, amount: number): ShipAccount {
	if (amount < 0) return account;
	return post(account, amount, function (applied) { return { ...account.current, revenue: account.current.revenue + applied }; });
};
const postTransfer = function (account: ShipAccount, category: 'grants' | 'withdrawals' | 'payouts', amount: number): ShipAccount {
	return post(account, category === 'grants' ? amount : -amount, function (applied) {
		return { ...account.current, [category]: account.current[category] + Math.abs(applied) };
	});
};

export const fundTransferIssue = function (campaign: Campaign, id: CarrierId, direction: TransferDirection, amount: number): string | undefined {
	const account = shipAccount(campaign, id);
	if (!account) return 'Choose a commissioned carrier.';
	if (!Number.isSafeInteger(amount) || amount <= 0) return 'Enter a positive whole credit amount.';
	if (direction === 'grant') {
		if (campaign.credits < amount) return 'Insufficient company funds.';
		if (netBalance(account) + amount > MAX_CREDITS || !Number.isSafeInteger(account.current.grants + amount)) return 'Ship account limit reached.';
	} else {
		if (account.cash < amount) return 'Insufficient ship funds.';
		if (campaign.credits + amount > MAX_CREDITS || !Number.isSafeInteger(account.current.withdrawals + amount)) return 'Company account limit reached.';
	}
	return undefined;
};
export const transferShipFunds = function (campaign: Campaign, id: CarrierId, direction: TransferDirection, amount: number): Campaign {
	const account = shipAccount(campaign, id);
	if (!account || fundTransferIssue(campaign, id, direction, amount)) return campaign;
	const grant = direction === 'grant';
	return { ...withShipAccount(campaign, id, postTransfer(account, grant ? 'grants' : 'withdrawals', amount)), credits: campaign.credits + (grant ? -amount : amount) };
};
const object = function (v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); };
const integer = function (v: unknown, min: number, max = Number.MAX_SAFE_INTEGER): v is number {
	return typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
};
const isPolicy = function (policy: unknown): policy is PayoutPolicy {
	return object(policy) && (policy['kind'] === 'share' && integer(policy['percent'], 0, 100) || policy['kind'] === 'limit' && integer(policy['limit'], 0, MAX_CREDITS));
};
export const setShipPayoutPolicy = function (campaign: Campaign, id: CarrierId, policy: PayoutPolicy): Campaign {
	const account = shipAccount(campaign, id);
	return account && isPolicy(policy) ? withShipAccount(campaign, id, { ...account, policy }) : campaign;
};
export const closeFleetAccounts = function (campaign: Campaign): Campaign {
	if (!campaign.carriers?.length) return campaign;
	let companyCash = campaign.credits;
	const carriers = campaign.carriers.map(function (ship) {
		const account = ship.account ?? newShipAccount(campaign.day);
		if (account.lastSettledDay >= campaign.day) return ship;
		const endMonth = Math.floor((campaign.day - 1) / UPKEEP_MONTH_DAYS) > Math.floor((account.current.startDay - 1) / UPKEEP_MONTH_DAYS);
		const sweep = account.policy.kind === 'limit' ? account.cash - account.policy.limit :
			endMonth ? Math.floor(Math.max(0, shipProfit(account.current)) * account.policy.percent / 100) : 0;
		const amount = Math.max(0, Math.min(sweep, account.cash, MAX_CREDITS - companyCash));
		const paid = postTransfer(account, 'payouts', amount);
		companyCash += amount;
		const lastMonth: ClosedShipMonth | undefined = endMonth ? { ...paid.current, endDay: campaign.day - 1, closingCash: paid.cash, closingArrears: paid.arrears } : undefined;
		return { ...ship, account: { ...paid, lastSettledDay: campaign.day,
			...(lastMonth ? { lastMonth, current: newMonth(campaign.day, paid.cash, paid.arrears) } : {}) } };
	});
	return { ...campaign, credits: companyCash, carriers };
};

const isMonth = function (v: unknown): v is ShipMonth {
	if (!object(v)) return false;
	const expenses = v['expenses'];
	return integer(v['startDay'], 1) && integer(v['openingCash'], 0, MAX_CREDITS) && integer(v['openingArrears'], 0, MAX_CREDITS)
		&& !(v['openingCash'] && v['openingArrears']) && integer(v['revenue'], 0) && integer(v['grants'], 0) && integer(v['withdrawals'], 0) && integer(v['payouts'], 0)
		&& object(expenses) && Object.keys(expenses).length === SHIP_EXPENSES.length && SHIP_EXPENSES.every(function (category) { return integer(expenses[category], category === 'repairs' ? Number.MIN_SAFE_INTEGER : 0); });
};
const reconciles = function (month: ShipMonth, cash: number, arrears: number): boolean {
	return month.openingCash - month.openingArrears + shipProfit(month) + month.grants - month.withdrawals - month.payouts === cash - arrears;
};
const isClosed = function (v: unknown): v is ClosedShipMonth {
	if (!object(v) || !isMonth(v)) return false;
	const endDay = v['endDay'], closingCash = v['closingCash'], closingArrears = v['closingArrears'];
	return integer(endDay, v.startDay) && integer(closingCash, 0, MAX_CREDITS)
		&& integer(closingArrears, 0, MAX_CREDITS) && !(closingCash && closingArrears) && reconciles(v, closingCash, closingArrears);
};
export const parseShipAccount = function (v: unknown, day: number): ShipAccount | undefined {
	if (v === undefined) return newShipAccount(day);
	if (!object(v)) return;
	const cash = v['cash'], arrears = v['arrears'], policy = v['policy'], current = v['current'], lastMonth = v['lastMonth'], lastSettledDay = v['lastSettledDay'];
	if (!integer(cash, 0, MAX_CREDITS) || !integer(arrears, 0, MAX_CREDITS) || cash && arrears || !isPolicy(policy) || !isMonth(current)
		|| !integer(lastSettledDay, current.startDay, day) || !reconciles(current, cash, arrears)
		|| lastMonth === undefined && (current.openingCash !== 0 || current.openingArrears !== 0)
		|| lastMonth !== undefined && (!isClosed(lastMonth) || current.startDay !== lastMonth.endDay + 1
			|| current.openingCash !== lastMonth.closingCash || current.openingArrears !== lastMonth.closingArrears)) return;
	return { cash, arrears, policy, current, lastSettledDay, ...(lastMonth ? { lastMonth } : {}) };
};

// Local views use a symbol so a scoped budget cannot accidentally serialize as
// a second copy of the carrier account in a company backup.
export const LOCAL_SHIP_FUNDS = Symbol('local ship funds');
export interface LocalShipFunds { readonly account: ShipAccount; readonly companyRefund: number }
export const localShipFunds = function (local: Campaign): LocalShipFunds | undefined { return local[LOCAL_SHIP_FUNDS]; };
const applyLocal = function (local: Campaign, delta: number, adjust: (account: ShipAccount) => ShipAccount): Campaign {
	const budget = localShipFunds(local);
	if (!budget) return { ...local, credits: Math.min(MAX_CREDITS, local.credits + delta) };
	const account = adjust(budget.account);
	return { ...local, credits: account.cash, [LOCAL_SHIP_FUNDS]: { ...budget, account } };
};
export const postLocalExpense = function (local: Campaign, category: ShipExpense, amount: number): Campaign {
	return applyLocal(local, -amount, function (account) { return recordShipExpense(account, category, amount); });
};
export const postLocalRevenue = function (local: Campaign, amount: number): Campaign {
	return applyLocal(local, amount, function (account) { return recordShipRevenue(account, amount); });
};
export const refundLegacyRepair = function (local: Campaign, amount: number): Campaign {
	const budget = localShipFunds(local);
	return budget ? { ...local, [LOCAL_SHIP_FUNDS]: { ...budget, companyRefund: budget.companyRefund + amount } } : postLocalExpense(local, 'repairs', -amount);
};
