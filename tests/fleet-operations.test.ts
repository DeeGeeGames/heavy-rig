import { shipAccount } from '../src/ship-finances';
import { expect, test } from 'bun:test';
import { abandonContract, assignOperationSlot, createCampaign, enableContractBoards, getContracts, parseSavedCompany, stageOperation, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset } from '../src/carriers';
import { commitFleetDay } from '../src/fleet-day';
import { dayFrontChange } from '../src/universe';
import { withPilots, withPods, withRigs } from './company-fixture';

const twoFronts = function (): Campaign {
	const starter = withPilots(withRigs(withPods({ ...createCampaign(1, 'career'), credits: 90_000, leadWins: { flint: 3 }, pilotWins: { flint: 3 } }, 2), 'warden'), 'flint', 'kite');
	const commissioned = commissionCarrier(starter, 'flint');
	const stationed = transferAsset(transferAsset(commissioned, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }), 'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	return { ...stationed, planetId: 'system-6', carriers: (stationed.carriers ?? []).map(function (ship) { return { ...ship, planetId: 'system-4' }; }) };
};

const reload = function (campaign: Campaign): Campaign {
	const result = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!result) throw new Error('Fleet operation save rejected');
	return result;
};

test('two fronts settle, consume their local postings, and report each front once after a live restart or a crew-only day', function () {
	const start = enableContractBoards(twoFronts());
	const home = getContracts(start)[1], away = getContracts(start, 'system-4')[0];
	if (!home || !away) throw new Error('Missing two-front fixtures');
	const staged = stageOperation(stageOperation(start, home.id), away.id, 'carrier-1');
	expect(reload(staged).operations).toHaveLength(2);
	const committed = commitFleetDay(staged);
	expect(committed.active).toEqual(home);
	expect(committed.committedCrew?.[0]?.contract).toEqual(away);
	const uninterrupted = abandonContract(committed);
	const returned = abandonContract(reload(committed));
	expect(reload(returned)).toEqual(reload(uninterrupted));
	const fronts = returned.lastOperationDay?.map(function (result) { return result.front; });
	expect(fronts).toEqual([dayFrontChange(start, returned, home.planetId), dayFrontChange(start, returned, away.planetId)]);
	expect(fronts?.filter(Boolean)).toHaveLength(2);
	expect(returned.reputation).toEqual(uninterrupted.reputation);
	expect(returned.completed + returned.failed).toBe(2);
	expect(returned.credits).toBe(start.credits);
	expect(shipAccount(returned, 'carrier-1')?.cash).toBe(away.reward);
	// A signed sortie in an earlier backup promised its payout to the company.
	const { commandDecisions: _decisions, ...preAccounts } = committed;
	const older = { ...preAccounts, carriers: (committed.carriers ?? []).map(function ({ account: _account, ...ship }) { return ship; }), committedCrew: committed.committedCrew?.map(function ({ payShipAccount: _old, ...sortie }) { return sortie; }) };
	expect(parseSavedCompany({ ...committed, carriers: older.carriers })).toBeUndefined();
	const legacy = abandonContract(reload(older));
	expect(legacy.credits).toBe(start.credits + away.reward);
	expect(shipAccount(legacy, 'carrier-1')?.cash).toBe(0);
	const crews = commitFleetDay(assignOperationSlot(staged, home.id, 0, { pilotId: 'kite', frameId: 'kestrel' }));
	expect(crews.active).toBeUndefined();
	expect(crews.lastOperationDay?.every(function (report) { return report.crew !== undefined; })).toBe(true);
	for (const day of [returned, crews]) {
		expect(day.day).toBe(start.day + 1);
		expect(day.lastOperationDay).toHaveLength(2);
		for (const contract of [home, away]) {
			const slots = day.contractBoards?.find(function (board) { return board.planetId === contract.planetId; })?.slots;
			expect(slots?.some(function (slot) { return 'readyDay' in slot && slot.readyDay >= day.day + 4; })).toBe(true);
			expect(getContracts(day, contract.planetId).some(function (posting) { return posting.id === contract.id; })).toBe(false);
		}
		const restored = reload(day);
		expect(restored.lastOperationDay).toEqual(day.lastOperationDay);
		expect(abandonContract(restored)).toBe(restored);
	}
});

test('staged postings across planets survive reload beyond the old single-board cap', function () {
	const start = twoFronts();
	let plan = start;
	for (const [ship, planet] of [['wayfarer', 'system-6'], ['carrier-1', 'system-4']] as const) {
		for (const contract of getContracts(start, planet).filter(function (posting) { return posting.tier === 1; }).slice(0, 5)) {
			plan = stageOperation(plan, contract.id, ship);
		}
	}
	expect(plan.operations).toHaveLength(10);
	expect(reload(plan).operations).toEqual(plan.operations);
});
