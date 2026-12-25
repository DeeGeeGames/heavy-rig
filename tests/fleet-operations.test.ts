import { shipAccount, transferShipFunds } from '../src/ship-finances';
import { expect, test } from 'bun:test';
import { abandonContract, assignOperationSlot, createCampaign, getContracts, parseSavedCompany, stageOperation, type Campaign } from '../src/campaign';
import { deploymentFee } from '../src/deployment-fees';
import { carrierCompany, commissionCarrier, transferAsset } from '../src/carriers';
import { commitFleetDay } from '../src/fleet-day';
import { dayFrontChange } from '../src/universe';
import { withPilots, withPods, withRigs } from './company-fixture';

const twoFronts = function (): Campaign {
	const company = { ...createCampaign(891, 'career'), credits: 90_000, companyReputation: 5_600, leadWins: { flint: 3 }, pilotWins: { flint: 3 } };
	const starter = withPilots(withRigs(withPods(company, 2), 'warden'), 'flint', 'kite');
	const commissioned = commissionCarrier(starter, 'flint');
	const stationed = transferAsset(transferAsset(commissioned, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }), 'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	const funded = transferShipFunds(stationed, 'carrier-1', 'grant', 1_000);
	return { ...funded, planetId: 'system-130', carriers: (funded.carriers ?? []).map(function (ship) { return { ...ship, planetId: 'system-150' }; }) };
};

const reload = function (campaign: Campaign): Campaign {
	const result = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!result) throw new Error('Fleet operation save rejected');
	return result;
};

test('two fronts settle, consume their local postings, and report each front once after a live restart or a crew-only day', function () {
	const start = twoFronts();
	const remote = carrierCompany(start, 'carrier-1');
	if (!remote) throw new Error('Missing remote carrier');
	const home = getContracts(start).find(function (job) { return job.kind === 'recovery'; });
	const away = getContracts(remote).find(function (job) { return job.kind === 'defend'; });
	if (!home || !away) throw new Error('Missing two-front fixtures');
	const staged = stageOperation(stageOperation(start, home.id), away.id, 'carrier-1');
	expect(reload(staged).operations).toHaveLength(2);
	const homeFee = deploymentFee(start, start.lineup);
	const awayFee = deploymentFee(remote, remote.lineup);
	const short = transferShipFunds(staged, 'carrier-1', 'withdraw', remote.credits - awayFee + 1);
	expect(commitFleetDay(short)).toBe(short);
	const committed = commitFleetDay(staged);
	expect(committed.credits).toBe(start.credits - homeFee);
	expect(shipAccount(committed, 'carrier-1')?.cash).toBe(remote.credits - awayFee);
	const missingAccount = committed.carriers?.map(function ({ account: _account, ...ship }) { return ship; });
	expect(parseSavedCompany({ ...committed, carriers: missingAccount })).toBeUndefined();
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
	expect(returned.credits).toBe(committed.credits);
	expect(shipAccount(returned, 'carrier-1')?.cash).toBe(remote.credits - awayFee + away.reward);
	expect(shipAccount(returned, 'carrier-1')?.current.expenses.deployment).toBe(awayFee);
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

test('staged postings across four local boards survive reload as one fleet plan', function () {
	const hired = withPilots(twoFronts(), 'glass', 'talon');
	const wins = { ...hired.pilotWins, glass: 3, talon: 3 };
	const commissioned = commissionCarrier(commissionCarrier({ ...hired, leadWins: wins, pilotWins: wins }, 'glass'), 'talon');
	const start: Campaign = { ...commissioned, carriers: commissioned.carriers?.map(function (ship) {
		if (ship.id === 'carrier-2') return { ...ship, planetId: 'borealis' };
		if (ship.id === 'carrier-3') return { ...ship, planetId: 'system-51' };
		return ship;
	}) ?? [] };
	let plan = start;
	for (const ship of ['wayfarer', 'carrier-1', 'carrier-2', 'carrier-3'] as const) {
		const local = carrierCompany(start, ship);
		if (!local) throw new Error('Missing commissioned carrier');
		for (const contract of getContracts(local)) plan = stageOperation(plan, contract.id, ship);
	}
	expect(plan.operations).toHaveLength(12);
	expect(reload(plan).operations).toEqual(plan.operations);
});
