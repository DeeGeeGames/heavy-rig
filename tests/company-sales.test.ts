import { expect, test } from 'bun:test';
import { acceptContract, assignOperationLead, assignOperationSlot, createCampaign, getContracts, MAX_CREDITS, parseSavedCompany, settleContract, stageOperation, type Campaign } from '../src/campaign';
import { advanceDays, availableWeapons, beginDeployment, buyFrame, cancelWorkOrder, getOwnedMech, monthlyUpkeep, queueRefit, queueRepair, quoteRigSale, quoteWeaponSale, sellRig, sellWeapon, unlockAllRigs } from '../src/company';
import { withPilots, withRigs, withWeapons } from './company-fixture';

const firstPosting = function (company: Campaign) {
	const posting = getContracts(company)[0];
	if (!posting) throw new Error('Expected an available posting');
	return posting.id;
};

test('selling a spare at its exact grade preserves both sides of a pending refit', function () {
	const company = withWeapons(withRigs(createCampaign(23), 'warden'), 'autocannon:t4', 'autocannon:t4');
	const queued = queueRefit(company, 'warden', ['autocannon:t4', 'machine-gun', 'stream-missiles', 'stream-rockets']);
	expect(availableWeapons(queued, 'autocannon:t4')).toBe(1);
	expect(quoteWeaponSale(queued, 'autocannon:t4').price).toBe(1687);
	const sold = sellWeapon(queued, 'autocannon:t4');
	expect(sold.credits).toBe(queued.credits + 1687);
	expect(sold.inventory['autocannon:t4']).toBe(1);
	expect(sellWeapon(sold, 'autocannon:t4')).toBe(sold);
	expect(sellWeapon(sold, 'autocannon')).toBe(sold);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(sold)))).toEqual(sold);
	const cancelled = cancelWorkOrder(sold, 'warden');
	expect(availableWeapons(cancelled, 'autocannon:t4')).toBe(1);
	expect(sellWeapon(cancelled, 'autocannon')).toBe(cancelled);
});

test('selling the original Kestrel returns its guns, releases assignments and reloads with only the second copy', function () {
	const initial = { ...createCampaign(0, 'career'), credits: 30_000 };
	const company = withPilots(buyFrame(initial, 'kestrel'), 'flint');
	const returned = settleContract(beginDeployment(acceptContract(company, firstPosting(company))), true);
	expect(returned.lastResult?.squad?.[0]?.frameId).toBe('kestrel');
	const preferred = assignOperationSlot({ ...returned, repairDebt: 421, upkeepOwed: 321 }, undefined, 0, { pilotId: 'flint', frameId: 'kestrel' });
	const posting = firstPosting(preferred);
	const planned = assignOperationLead(stageOperation(preferred, posting), posting, 'flint');
	expect(planned.operations?.[0]?.leaderId).toBe('flint');
	expect(quoteRigSale(planned, 'kestrel')?.price).toBe(3850);
	const sold = sellRig(planned, 'kestrel');
	expect(sold.credits).toBe(planned.credits + 3850);
	expect(sold.inventory).toEqual(planned.inventory);
	expect(sold.fleet).toEqual(planned.fleet.filter(function (rig) { return rig.frameId === 'kestrel#2'; }));
	expect(sold.selectedFrame).toBe('kestrel#2');
	expect(getOwnedMech(unlockAllRigs(sold), 'kestrel')).toBeUndefined();
	expect(sold.lineup[0]).toEqual({ pilotId: 'player', frameId: null });
	expect(sold.preferredLineup?.[0]).toEqual({ pilotId: 'flint', frameId: null });
	expect(sold.operations?.[0]?.lineup[0]).toEqual({ pilotId: 'flint', frameId: null });
	expect(sold.operations?.[0]?.leaderId).toBeUndefined();
	expect(sold.lastResult).toEqual(planned.lastResult);
	expect(sold.pilots).toEqual(planned.pilots);
	expect(sold.repairDebt).toBe(421);
	expect(sold.upkeepOwed).toBe(321);
	expect(monthlyUpkeep(sold)).toBe(monthlyUpkeep(planned) - 600);
	expect(sellRig(sold, 'kestrel')).toBe(sold);
	expect(availableWeapons(sold, 'machine-gun')).toBe(2);
	const emptied = sellWeapon(sellWeapon(sold, 'machine-gun'), 'machine-gun');
	expect(emptied.credits).toBe(sold.credits + 500);
	expect(sellWeapon(emptied, 'machine-gun')).toBe(emptied);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(emptied)))).toEqual(emptied);
});

test('hull damage lowers the bare-hull payout while replacing the mounted weapon cannot change it', function () {
	const company = withWeapons(withRigs(createCampaign(17), 'morrow-saturation', 'warden'), 'machine-gun:t5');
	const worn = { ...company, fleet: company.fleet.map(function (rig) {
		if (rig.frameId === 'kestrel') return { ...rig, integrity: 70 };
		return rig.frameId === 'morrow-saturation' ? { ...rig, integrity: 0 } : rig;
	}) };
	// The 70% Kestrel needs 720 CR in repairs on a 7,700 CR three-point hull.
	expect(quoteRigSale(worn, 'kestrel')?.price).toBe(3490);
	const refitted = advanceDays(queueRefit(worn, 'kestrel', ['machine-gun:t5', null]), 2);
	expect(getOwnedMech(refitted)?.loadout).toEqual(['machine-gun:t5', null]);
	expect(quoteRigSale(refitted, 'kestrel')?.price).toBe(3490);
	const stripped = sellRig(refitted, 'kestrel');
	expect(stripped.credits).toBe(refitted.credits + 3490);
	expect(availableWeapons(stripped, 'machine-gun:t5')).toBe(1);
	const wreck = sellRig(stripped, 'morrow-saturation');
	expect(getOwnedMech(wreck, 'morrow-saturation')).toBeUndefined();
	expect(wreck.credits).toBe(stripped.credits + 180);
	expect(availableWeapons(wreck, 'cluster-rockets-6')).toBe(2);
});

test('sales cannot consume the last ready rig, interfere with a work order or deployment, or overflow company credits', function () {
	const fresh = createCampaign(879, 'career');
	expect(sellRig(fresh, 'kestrel')).toBe(fresh);
	const company = withWeapons(withRigs({ ...fresh, credits: 30_000 }, 'warden'), 'machine-gun');
	const damaged = { ...company, fleet: company.fleet.map(function (rig) { return rig.frameId === 'warden' ? { ...rig, integrity: 80 } : rig; }) };
	const repairing = queueRepair(damaged, 'warden');
	expect(repairing.workOrders).toHaveLength(1);
	expect(sellRig(repairing, 'warden')).toBe(repairing);
	expect(sellRig(repairing, 'kestrel')).toBe(repairing);

	const deployed = beginDeployment(acceptContract(company, firstPosting(company)));
	expect(deployed.deployed).toBeDefined();
	const pending = advanceDays(company, 30);
	expect(pending.events?.pending).toBeDefined();
	const nearLimit = { ...company, credits: MAX_CREDITS - 249 };
	for (const blocked of [deployed, pending, nearLimit]) {
		expect(quoteRigSale(blocked, 'warden')?.issue).toBeTruthy();
		expect(quoteWeaponSale(blocked, 'machine-gun').issue).toBeTruthy();
		expect(sellRig(blocked, 'warden')).toBe(blocked);
		expect(sellWeapon(blocked, 'machine-gun')).toBe(blocked);
	}
});
