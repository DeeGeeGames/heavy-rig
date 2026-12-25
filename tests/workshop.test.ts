import { expect, test } from 'bun:test';
import { reserveCapacity } from '../src/arsenal';
import { createCampaign, parseSavedCompany, travelTo, type Campaign } from '../src/campaign';
import { advanceDays, buyEnhancement, buyFrame, cancelWorkOrder, deploymentIssue, getOwnedMech, queueWorkshop, quoteRigSale, sellEnhancement, sellRig, sellWeapon, setAmmunition } from '../src/company';
import { localCommerce } from '../src/faction-standing';
import { getFrameOffer } from '../src/market';
import { isRigBuild, starterBuild, type Enhancement, type RigBuild, type RigId } from '../src/rigs';
import { adjustedHull, newPlan, quoteWorkshop } from '../src/workshop';
import { answerDecision, withRigs } from './company-fixture';

const reload = function (state: Campaign) {
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(state)));
	if (!restored) throw new Error('Workshop transaction did not survive reload');
	return restored;
};
const owned = function (company: Campaign, id: RigId = 'kestrel') {
	const rig = getOwnedMech(company, id);
	if (!rig) throw new Error('Expected a rig in the workshop');
	return rig;
};
const boost = { kind: 'boost', quality: 'Standard', condition: 'functional' } as const;
const legend: RigBuild = { ...starterBuild(), rarity: 'Legendary', points: 12, slots: 5 };

test('a mixed workshop job charges once, reserves the only module and finishes during travel or refunds on cancellation', function () {
	const start = withRigs({ ...createCampaign(23, 'career'), credits: 30_000 }, 'warden');
	const initial = owned(start);
	expect(initial.build).toEqual({ rarity: 'Common', points: 3, slots: 1, tuning: { armor: 0, cooling: 0, fireRate: 0, mobility: 0 }, equipment: [] });
	const stocked = buyEnhancement(start, boost);
	const plan = { ...newPlan(initial), tuning: { ...initial.build.tuning, cooling: 2 }, install: [boost] };
	const quote = quoteWorkshop(initial, plan);
	if (!quote) throw new Error('Expected valid tuning and gear estimate');
	expect(quote).toMatchObject({ cost: 960, days: 4 });
	const poor = { ...stocked, credits: 959 };
	expect(queueWorkshop(poor, 'kestrel', plan)).toBe(poor);
	const queued = queueWorkshop(stocked, 'kestrel', plan);
	expect(queued.credits).toBe(stocked.credits - 960);
	expect(queued.enhancements).toEqual([]);
	expect(owned(queued).build).toEqual(initial.build);
	expect(deploymentIssue(queued, 'kestrel')).toContain('day 5');
	const pending = reload(advanceDays(queued, 2));
	expect(queueWorkshop(pending, 'kestrel', plan)).toBe(pending);
	expect(queueWorkshop(pending, 'warden', plan)).toBe(pending);
	expect(sellEnhancement(pending, boost)).toBe(pending);
	const cancelled = reload(cancelWorkOrder(pending, 'kestrel'));
	expect(cancelWorkOrder(cancelled, 'kestrel')).toBe(cancelled);
	expect(cancelled.credits).toBe(stocked.credits);
	expect(cancelled.enhancements).toEqual([boost]);
	expect(owned(cancelled)).toEqual(initial);
	const arrived = reload(answerDecision(travelTo(pending, 'system-33')));
	expect(arrived.planetId).toBe('system-33');
	expect(owned(arrived).build).toEqual(quote.target);
	expect(deploymentIssue(arrived, 'kestrel')).toBeUndefined();
	expect(arrived.enhancements).toEqual([]);
	const removed = reload(advanceDays(queueWorkshop(arrived, 'kestrel', { ...newPlan(owned(arrived)), remove: [0] }), 1));
	expect(removed.credits).toBe(arrived.credits - 20);
	expect(removed.enhancements).toEqual([boost]);
	const installed = reload(advanceDays(queueWorkshop(removed, 'warden', { ...newPlan(owned(removed, 'warden')), install: [boost] }), 1));
	expect(installed.credits).toBe(removed.credits - 40);
	expect(owned(installed, 'warden').build.equipment).toEqual([boost]);
	expect(owned(installed).build.equipment).toEqual([]);
});

test('equipment repair respects damage, stacking, capacity, and ammunition limits without creating rounds', function () {
	const ammo = { kind: 'ammo', quality: 'Advanced', condition: 'damaged' } as const;
	const gear: Enhancement[] = [ammo, ammo, { ...boost, condition: 'destroyed' }];
	const base = createCampaign(0);
	const mech = { ...owned(base), build: { ...legend, equipment: gear } };
	const company = { ...base, credits: 50_000, fleet: [mech] };
	expect(quoteWorkshop(mech, { ...newPlan(mech), repair: [2] })).toBeUndefined();
	expect(isRigBuild({ ...legend, equipment: [boost, { ...boost, quality: 'Advanced' }] })).toBe(false);
	const restored = reload(advanceDays(queueWorkshop(company, 'kestrel', { ...newPlan(mech), repair: [0, 1], remove: [2] }), 3));
	expect(owned(restored).build.equipment).toEqual(gear.slice(0, 2).map(function (item) { return { ...item, condition: 'functional' }; }));
	expect(owned(restored).reserves).toEqual(mech.reserves);
	expect(restored.enhancements).toEqual([]);
	expect(restored.credits).toBeLessThan(company.credits);
	const normal = reserveCapacity('machine-gun');
	const over = Math.floor(normal * 1.7);
	const loaded = reload(setAmmunition(restored, 'kestrel', [over, 0]));
	expect(owned(loaded).reserves).toEqual([over, 0]);
	const stripped = reload(advanceDays(queueWorkshop(loaded, 'kestrel', { ...newPlan(owned(loaded)), remove: [0, 1] }), 2));
	expect(owned(stripped).reserves).toEqual([normal, 0]);
	expect(stripped.enhancements).toHaveLength(2);
});

test('tuning depth determines refit price and elapsed time, and forged capacity or unpaid orders cannot load', function () {
	expect(adjustedHull(10000, legend)).toBe(32000);
	const start = withRigs({ ...createCampaign(2), credits: 10000 }, 'warden');
	const mech = { ...owned(start, 'warden'), build: legend };
	const company = { ...start, fleet: [owned(start), mech] };
	const plan = { ...newPlan(mech), tuning: { ...legend.tuning, armor: 5 } };
	expect(quoteWorkshop(mech, plan)).toMatchObject({ cost: 4000, days: 15 });
	const pending = queueWorkshop(company, 'warden', plan);
	const order = pending.workOrders[0];
	expect(parseSavedCompany({ ...pending, workOrders: [{ ...order, cost: 0 }] })).toBeUndefined();
	expect(parseSavedCompany({ ...pending, workOrders: [{ ...order, readyDay: 2 }] })).toBeUndefined();
	const tuned = owned(reload(advanceDays(pending, 15)), 'warden');
	expect(quoteWorkshop(tuned, { ...plan, tuning: { ...legend.tuning, mobility: 5 } })).toMatchObject({ cost: 6000, days: 30 });
	expect(quoteWorkshop(tuned, { ...plan, tuning: { ...legend.tuning, mobility: 1 } })).toMatchObject({ cost: 2500, days: 16 });
	for (const build of [
		{ ...legend, slots: 6 }, { ...legend, points: 9 }, { ...legend, tuning: { ...legend.tuning, armor: 6 } },
		{ ...starterBuild(), tuning: { ...legend.tuning, armor: 2, fireRate: 2 } }, { ...starterBuild(), equipment: [boost, boost] },
	]) expect(parseSavedCompany({ ...company, fleet: [owned(start), { ...mech, build }] })).toBeUndefined();
});

test('deepest dealer discount cannot finance a profitable hull sale after stripping every included weapon', function () {
	const initial = createCampaign(0, 'career');
	const reputation = { ...initial.reputation, [localCommerce(initial).faction]: 100 };
	const start = { ...initial, credits: 200_000, reputation, boardReputation: reputation };
	const offer = getFrameOffer(start, 'kestrel');
	const purchased = reload(buyFrame(start, 'kestrel'));
	const id = 'kestrel#2';
	expect(owned(purchased, id).build).toEqual(offer.build);
	expect(quoteRigSale(purchased, id)?.price).toBeGreaterThan(0);
	const sold = sellRig(purchased, id);
	const liquidated = offer.loadout.reduce(sellWeapon, sold);
	expect(liquidated.inventory).toEqual(start.inventory);
	expect(liquidated.enhancements).toEqual(start.enhancements);
	expect(liquidated.credits).toBeLessThanOrEqual(start.credits);
	expect(sellRig(liquidated, id)).toBe(liquidated);
	expect(getFrameOffer(reload(liquidated), 'kestrel')).toEqual(getFrameOffer(purchased, 'kestrel'));
});
