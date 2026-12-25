import { DOCTRINES } from '../src/doctrine';
import { deploymentFee, financeLaunch } from '../src/deployment-fees';
import { meetsContractTerms } from '../src/campaign';
import { answerDecision, withPilots, withRigs, withWeapons } from './company-fixture';
import { starterBuild, rigFrameId } from '../src/rigs';
import { getFrameOffer, getMarketWeapons } from '../src/market';
import { describe, expect, test } from 'bun:test';
import { WEAPONS, getWeapon } from '../src/arsenal';
import { PLAYABLE_FRAMES } from '../src/frames';
import { createStarterLoadout, stockReserve } from '../src/hardpoints';
import { defaultReserves, frameWeight, loadedMounts } from '../src/combat-resources';
import { createMissionState } from '../src/simulation';
import { abandonContract, acceptContract, createCampaign, forecastArrival, getContracts, PLANETS, parseCampaign, parseSavedCompany, settleContract, STARTING_CREDITS, travelTo, type Campaign } from '../src/campaign';
import { advanceDays, applyRigCheat, assignPilot, assignRig, availableWeapons, beginDeployment, buyFrame, buyTransport, buyWeapon, buyWeaponForMount, canDeploy, canDeploySquad, cancelWorkOrder, checkpointDeployment, getOwnedMech, MAX_INVENTORY, monthlyUpkeepBreakdown, queueRefit, queueRepair, quoteRepair, selectFrame, sellRig, sellWeapon, setAmmunition, stageMountWeapon, unlockAllRigs, WEAPON_PRICES } from '../src/company';
import { dismissPilot, getRecruitOffers, hirePilot } from '../src/pilots';
import { getJumpRoute, getSystemIntel, tripDays } from '../src/universe';
import { transportSeats } from '../src/transports';

const roundTrip = function (campaign: Campaign) { return parseCampaign(JSON.stringify(campaign)); };
const accept = function (campaign: Campaign): Campaign {
	const contract = getContracts(campaign)[0];
	if (!contract) throw new Error('Missing contract');
	return acceptContract(campaign, contract.id);
};
const funded = function (): Campaign { return { ...createCampaign(23), credits: 30000 }; };

test('transport purchases reserve bay capacity immediately and bill one monthly rate per hull', function () {
	const company = funded();
	let mixed = company;
	for (const kind of ['pod', 'shuttle', 'dropship', 'dropship'] as const) mixed = buyTransport(mixed, kind);
	expect(transportSeats(mixed.transports)).toBe(12);
	expect(mixed.credits).toBe(company.credits - 11_000);
	expect(buyTransport(mixed, 'pod')).toBe(mixed);
	expect(monthlyUpkeepBreakdown(mixed)).toEqual({ rigs: 600, payroll: 0, transports: 750, total: 1350 });
	expect(roundTrip(mixed)).toEqual(mixed);
	const billed = roundTrip(advanceDays(mixed, 30));
	expect(billed.credits).toBe(mixed.credits - 1350);
	expect(advanceDays(billed, 1).credits).toBe(billed.credits);
	expect(parseSavedCompany({ ...mixed, transports: [...mixed.transports, ...company.transports] })).toBeUndefined();
});

test('an embargo stops local trade but an independent lender can rebuild the sole armed wreck', function () {
	const start = withRigs(funded(), 'kestrel-b');
	const company = withWeapons({ ...start, fleet: start.fleet.map(function (rig) {
		return rig.frameId === 'kestrel' ? { ...rig, integrity: 60 } : rig;
	}) }, 'laser');
	const owner = getSystemIntel(company, company.planetId).owner;
	const weapon = getMarketWeapons(company).find(function (item) { return !DOCTRINES[owner].weapons.includes(item.modelId); });
	if (!owner || !weapon) throw new Error('Expected a controlled port with stock');
	const atStanding = function (score: number): Campaign { return { ...company, reputation: { freeholds: -100, combine: -100, accord: -100, directorate: -100, exchange: -100, covenant: -100, [owner]: score } }; };
	const ally = atStanding(100);
	const hostile = atStanding(-79);
	const embargo = atStanding(-80);
	const baseRig = getFrameOffer(company, 'warden-b');
	const baseRepair = quoteRepair(company, 'kestrel');
	if (!baseRepair) throw new Error('Expected a repair quote');
	expect(ally.credits - buyWeapon(ally, weapon.id).credits).toBe(Math.round(WEAPON_PRICES[weapon.id] / 2));
	const paid = ally.credits - buyFrame(ally, 'warden-b').credits;
	expect(paid).toBeGreaterThanOrEqual(Math.round(baseRig.price / 2));
	expect(paid).toBeLessThan(baseRig.price);
	expect(paid).toBe(getFrameOffer(ally, 'warden-b').price);
	const queued = queueRepair(ally, 'kestrel');
	expect(ally.credits - queued.credits).toBe(Math.round(baseRepair.cost / 2));
	expect(cancelWorkOrder(roundTrip({ ...queued, reputation: embargo.reputation, boardReputation: embargo.reputation }), 'kestrel').credits).toBe(ally.credits);
	expect(hostile.credits - buyWeapon(hostile, weapon.id).credits).toBe(Math.round(WEAPON_PRICES[weapon.id] * 1.75));
	expect(buyWeapon(embargo, weapon.id)).toBe(embargo);
	expect(buyFrame(embargo, 'warden-b')).toBe(embargo);
	expect(sellWeapon(embargo, 'laser')).toBe(embargo);
	expect(sellRig(embargo, 'kestrel-b')).toBe(embargo);
	expect(queueRepair(embargo, 'kestrel')).toBe(embargo);
	const starter = getOwnedMech(start, 'kestrel');
	if (!starter) throw new Error('Expected the starting rig');
	const wreck = { ...atStanding(-100), credits: 0, fleet: [{ ...starter, integrity: 0 }] };
	expect(queueRepair(wreck, 'kestrel').workOrders[0]).toMatchObject({ payment: { cost: 4000, paid: 0, deferred: 4000 } });
	const indebted = { ...wreck, repairDebt: 1 };
	expect(queueRepair(indebted, 'kestrel')).toBe(indebted);
	expect(PLANETS.every(function ({ id }) { return Boolean(getSystemIntel(embargo, id).owner); })).toBe(true);
});

test('squad departures reserve unique pilot and rig pairs and recover every rig exactly once', function () {
	const shortOfFee = { ...createCampaign(23), credits: 499 };
	const [wing, reserve] = getRecruitOffers(shortOfFee);
	if (!wing || !reserve) throw new Error('Need two local applicants');
	expect(hirePilot(shortOfFee, wing.id)).toBe(shortOfFee);
	const fundedCompany = withRigs(funded(), 'kestrel-b', 'kestrel-c');
	const hired = hirePilot(hirePilot(fundedCompany, wing.id), reserve.id);
	expect(hired.credits).toBe(fundedCompany.credits - 1000);
	expect(hirePilot(hired, wing.id)).toBe(hired);
	expect(assignPilot(hired, 0, reserve.id)).toBe(hired);
	const incomplete = assignPilot(accept(hired), 1, wing.id);
	expect(assignRig(incomplete, 1, 'kestrel')).toBe(incomplete);
	expect(assignPilot(incomplete, 2, wing.id)).toBe(incomplete);
	expect(canDeploySquad(incomplete)).toBe(false);
	const assigned = assignRig(incomplete, 1, 'kestrel-b');
	expect(beginDeployment(assigned)).toBe(assigned);
	const docked = queueRefit(assigned, 'kestrel-b', [null, 'laser']);
	expect(canDeploySquad(docked)).toBe(false);
	const selected = selectFrame(buyTransport(assigned, 'pod'), 'kestrel-c');
	const launched = beginDeployment(roundTrip(selected));
	expect(launched.deployed?.frameId).toBe('kestrel');
	expect(dismissPilot(launched, wing.id)).toBe(launched);
	const damaged = checkpointDeployment(launched, 71, 1, [{ frameId: 'kestrel-b', hp: 0 }, { frameId: 'kestrel-c', hp: 25 }]);
	expect(getOwnedMech(damaged, 'kestrel-c')?.integrity).toBe(100);
	const recovered = abandonContract(damaged);
	expect(recovered.lastResult?.squad?.map(function (member) { return [member.pilotId, member.integrity]; })).toEqual([['player', 71], [wing.id, 0]]);
	expect(getOwnedMech(recovered, 'kestrel-b')?.integrity).toBe(0);
	expect(recovered.pilots).toEqual(['player', wing.id, reserve.id]);
	expect(roundTrip(recovered)).toEqual(recovered);
	const dismissed = dismissPilot(recovered, wing.id);
	expect(dismissed.lineup[1]).toEqual({ pilotId: null, frameId: null });
	expect(dismissed.credits).toBe(recovered.credits);
});

describe('Company ownership and workshop transactions', function () {
	test('starts with a fully armed Kestrel and includes the complete stock package in each chassis purchase', function () {
		const fresh = createCampaign(23);
		expect(fresh.selectedFrame).toBe('kestrel');
		expect(fresh.fleet).toEqual([{ build: starterBuild(), frameId: 'kestrel', integrity: 100, loadout: ['machine-gun', 'machine-gun'], reserves: defaultReserves(['machine-gun', 'machine-gun']) }]);
		expect(availableWeapons(fresh, 'machine-gun')).toBe(0);
		expect(selectFrame(fresh, 'warden')).toBe(fresh);
		expect(buyFrame(fresh, 'warden')).toBe(fresh);
		expect(buyWeapon(fresh, 'laser')).toBe(fresh);
		const company = { ...createCampaign(9), credits: 90000 }; const before = JSON.stringify(company);
		const purchased = buyWeapon(buyFrame(company, 'warden'), 'laser');
		expect(purchased.credits).toBe(company.credits - getFrameOffer(company, 'warden').price - WEAPON_PRICES.laser);
		expect(getOwnedMech(purchased, 'warden')?.loadout).toEqual(getFrameOffer(company, 'warden').loadout);
		expect(purchased.inventory.laser).toBe(1);
		expect(getOwnedMech(buyFrame(purchased, 'warden'), 'warden#2')?.loadout).toEqual(getFrameOffer(purchased, 'warden').loadout);
		expect(JSON.stringify(company)).toBe(before);
		expect(roundTrip(purchased)).toEqual(purchased);
	});

	test('buying for a mount pays for an extra copy only when the draft needs it and does not queue a refit', function () {
		const weapon = 'cluster-missiles:t1';
		const initial = withRigs({ ...createCampaign(1, 'career'), companyReputation: 1000, credits: 3200 }, 'warden');
		const company = withWeapons(initial, weapon);
		const rig = getOwnedMech(company, 'warden');
		if (!rig) throw new Error('Missing fixture rig');
		expect(buyWeaponForMount(company, rig.frameId, rig, 3, weapon)).toBeUndefined();
		const draft = stageMountWeapon(rig, 2, weapon);
		const purchase = buyWeaponForMount(company, rig.frameId, draft, 3, weapon);
		if (!purchase) throw new Error('Expected an extra stock copy for the second mount');
		expect(purchase.campaign.credits).toBe(company.credits - WEAPON_PRICES[weapon]);
		expect(purchase.campaign.inventory[weapon]).toBe(2);
		expect(purchase.campaign.day).toBe(company.day);
		expect(purchase.campaign.workOrders).toEqual([]);
		expect(getOwnedMech(roundTrip(purchase.campaign), rig.frameId)).toEqual(rig);
		expect(availableWeapons(roundTrip(purchase.campaign), weapon)).toBe(2);
		expect(purchase.draft.loadout).toEqual([...rig.loadout.slice(0, 2), weapon, weapon]);
		expect(purchase.draft.reserves).toEqual([...draft.reserves.slice(0, 3), getWeapon(weapon).ammunition?.defaultLoad ?? 0]);
		const queued = queueRefit(purchase.campaign, rig.frameId, purchase.draft.loadout, purchase.draft.reserves);
		expect(queued.workOrders[0]).toMatchObject({ readyDay: company.day + 2, loadout: purchase.draft.loadout });
	});

	test('a contextual purchase cannot charge for an unlisted, unaffordable, or unfittable selection', function () {
		const company = withRigs({ ...createCampaign(1, 'career'), companyReputation: 1000, credits: 3200 }, 'warden', 'harrow');
		const warden = getOwnedMech(company, 'warden');
		const harrow = getOwnedMech(company, 'harrow');
		if (!warden || !harrow) throw new Error('Missing fixture rigs');
		const stock = getMarketWeapons(company).map(function (weapon) { return weapon.id; });
		const before = JSON.stringify(company);
		expect(stock).toContain('machine-gun:t1');
		expect(buyWeaponForMount(company, harrow.frameId, harrow, 0, 'machine-gun:t1')).toBeUndefined();
		expect(stock).not.toContain('cluster-rockets-6:t1');
		expect(buyWeaponForMount(company, warden.frameId, warden, 3, 'cluster-rockets-6:t1')).toBeUndefined();
		expect(stock).toContain('cluster-missiles-4:t1');
		expect(buyWeaponForMount(company, warden.frameId, warden, 3, 'cluster-missiles-4:t1')).toBeUndefined();
		const busy = queueRefit(company, warden.frameId, stageMountWeapon(warden, 0, null).loadout);
		expect(busy.workOrders).toHaveLength(1);
		expect(buyWeaponForMount(busy, warden.frameId, warden, 3, 'cluster-missiles:t1')).toBeUndefined();
		expect(JSON.stringify(company)).toBe(before);
	});

	test('refits reserve physical copies across mechs, keep existing slots until completion, and conserve inventory', function () {
		const company = withWeapons(withRigs(funded(), 'warden'), 'machine-gun:t1', 'stream-rockets');
		const target = ['machine-gun:t1', null, 'stream-rockets', null] as const;
		const queued = queueRefit(company, 'warden', target);
		expect(queued.workOrders[0]).toEqual({ kind: 'refit', frameId: 'warden', startedDay: 1, readyDay: 5, loadout: target, reserves: defaultReserves(target) });
		expect(getOwnedMech(queued, 'warden')?.loadout).toEqual(['autocannon', 'machine-gun', 'stream-missiles', 'stream-rockets']);
		expect(availableWeapons(queued, 'machine-gun:t1')).toBe(0);
		expect(queueRefit(queued, 'kestrel', ['machine-gun', 'machine-gun:t1'])).toBe(queued);
		expect(queueRefit(company, 'warden', ['machine-gun:t1', 'machine-gun:t1', null, null])).toBe(company);
		expect(queueRefit(queued, 'warden', ['autocannon', null, null, null])).toBe(queued);
		expect(canDeploy(accept(selectFrame(queued, 'warden')))).toBe(false);
		const pending = advanceDays(queued, 2);
		expect(getOwnedMech(pending, 'warden')?.loadout).toEqual(getOwnedMech(company, 'warden')?.loadout);
		expect(roundTrip(pending)).toEqual(pending);
		const complete = advanceDays(pending, 2);
		expect(complete.workOrders).toEqual([]);
		expect(getOwnedMech(complete, 'warden')?.loadout).toEqual(target);
		expect(complete.inventory).toEqual(company.inventory);
		expect(complete.credits).toBe(company.credits);
		expect(canDeploy(accept(selectFrame(complete, 'warden')))).toBe(true);
		expect(roundTrip(complete)).toEqual(complete);
	});

	test('cancellation releases incoming reservations without handing out outgoing equipment early', function () {
		const company = withWeapons(withRigs(funded(), 'warden'), 'machine-gun:t1');
		const queued = queueRefit(company, 'warden', ['machine-gun:t1', null, null, null]);
		expect(availableWeapons(queued, 'autocannon')).toBe(0);
		expect(availableWeapons(queued, 'machine-gun:t1')).toBe(0);
		const cancelled = cancelWorkOrder(queued, 'warden');
		expect(cancelled.inventory).toEqual(company.inventory);
		expect(getOwnedMech(cancelled, 'warden')?.loadout).toEqual(getOwnedMech(company, 'warden')?.loadout);
		expect(availableWeapons(cancelled, 'machine-gun:t1')).toBe(1);
		expect(availableWeapons(cancelled, 'autocannon')).toBe(0);
		expect(cancelWorkOrder(cancelled, 'warden')).toBe(cancelled);
		const completed = advanceDays(queued, 4);
		expect(availableWeapons(completed, 'autocannon')).toBe(1);
		expect(availableWeapons(completed, 'machine-gun:t1')).toBe(0);
		expect(advanceDays(completed, 10).inventory).toEqual(company.inventory);
	});

	test('calendar days do not reroll postings, while travel and missions also complete spare-mech work', function () {
		const company = withWeapons(withRigs(funded(), 'warden'), 'machine-gun');
		const queued = queueRefit(company, 'warden', ['machine-gun', 'machine-gun', 'stream-missiles', 'stream-rockets']);
		const waited = advanceDays(queued, 7);
		expect(waited.day).toBe(8);
		expect(waited.boardRevision).toBe(0);
		expect(getContracts(waited)).toEqual(getContracts(company));
		expect(roundTrip(waited)).toEqual(waited);
		const travelled = travelTo(queued, 'cinder');
		expect(travelled.day).toBe(queued.day + tripDays(queued.planetId, 'cinder'));
		expect(travelled.workOrders).toEqual([]);
		expect(getOwnedMech(travelled, 'warden')?.loadout[0]).toBe('machine-gun');
		const deployed = beginDeployment(accept(queued));
		expect(deployed.deployed?.frameId).toBe('kestrel');
		const settled = settleContract(deployed, true);
		expect(settled.day).toBe(2);
		expect(settled.workOrders).toEqual([]);
		expect(getOwnedMech(settled, 'warden')?.loadout[0]).toBe('machine-gun');
		expect(roundTrip(settled)).toEqual(settled);
		expect(advanceDays(queued, 0)).toBe(queued);
		expect(advanceDays(queued, -1)).toBe(queued);
		expect(advanceDays(queued, Number.NaN)).toBe(queued);
	});

	test('an unaffordable jump can preview the destination but only a paid arrival advances the board and workshop', function () {
		const queued = queueRefit(createCampaign(23, 'career'), 'kestrel', [null, 'machine-gun']);
		const destination = 'iolith';
		const fare = getJumpRoute(queued.planetId, destination).fare;
		const short = { ...queued, credits: fare - 1 };
		const before = structuredClone(short);
		const forecast = forecastArrival(short, destination);
		expect(forecast.day).toBe(queued.day + tripDays(queued.planetId, destination));
		expect(forecast.planetId).toBe(destination);
		expect(travelTo(short, destination)).toBe(short);
		expect(short).toEqual(before);
		expect(short.workOrders).toHaveLength(1);

		const arrived = travelTo({ ...queued, credits: fare }, destination);
		expect(arrived.credits).toBe(0);
		expect(arrived.day).toBe(forecast.day);
		expect(arrived.boardRevision).toBe(queued.boardRevision + 1);
		expect(arrived.workOrders).toHaveLength(0);
		const advertised = getContracts(forecast);
		expect(advertised.length).toBeGreaterThan(0);
		expect(getContracts(arrived)).toEqual(advertised);
	});

	test('damage survives success, abort, and failure without a free repair or duplicate payout', function () {
		for (const outcome of ['success', 'failure', 'abort']) {
			const deployed = beginDeployment(accept(createCampaign(91)));
			const damaged = checkpointDeployment(deployed, 36.25, 1);
			expect(getOwnedMech(damaged)?.integrity).toBe(36.25);
			expect(checkpointDeployment(damaged, 100, 2)).toBe(damaged);
			expect(roundTrip(damaged)).toEqual(damaged);
			const finished = outcome === 'abort' ? abandonContract(damaged) : settleContract(damaged, outcome === 'success');
			expect(finished.deployed).toBeUndefined();
			expect(finished.active).toBeUndefined();
			expect(getOwnedMech(finished)?.integrity).toBe(36.25);
			expect(finished.day).toBe(2);
			if (outcome === 'success') expect(finished.credits).toBeGreaterThan(deployed.credits);
			else expect(finished.credits).toBe(deployed.credits);
			expect(finished.lastResult?.aborted).toBe(outcome === 'abort');
			expect(roundTrip(finished)).toEqual(finished);
			expect(settleContract(finished, true)).toBe(finished);
			// A successful defense may quiet this front; the next job can be elsewhere.
			const nextWorld = PLANETS.find(function (world) { return getContracts(finished, world.id).length > 0; });
			if (!nextWorld) throw new Error('Missing conflict zone');
			const nextDrop = beginDeployment(accept(getContracts(finished).length ? finished : travelTo(finished, nextWorld.id)));
			expect(nextDrop.deployed?.integrity).toBe(36.25);
		}
	});

	test('the sole destroyed Kestrel can be repaired at zero credits, but cannot deploy or heal before its due day', function () {
		const starter = createCampaign(87);
		const company = { ...starter, credits: deploymentFee(starter, starter.lineup) };
		const destroyed = settleContract(checkpointDeployment(beginDeployment(accept(company)), 0, 0), false);
		expect(destroyed.credits).toBe(0);
		expect(canDeploy(accept(destroyed))).toBe(false);
		const queued = queueRepair(destroyed, 'kestrel');
		expect(queued.workOrders[0]?.readyDay).toBe(destroyed.day + 5);
		expect(queued.credits).toBe(0);
		const pending = advanceDays(queued, 4);
		expect(getOwnedMech(pending)?.integrity).toBe(0);
		expect(canDeploy(accept(pending))).toBe(false);
		expect(queueRepair(pending, 'kestrel')).toBe(pending);
		const repaired = advanceDays(roundTrip(pending), 1);
		expect(getOwnedMech(repaired)?.integrity).toBe(100);
		expect(repaired.workOrders).toEqual([]);
		expect(canDeploy(accept(repaired))).toBe(true);
		expect(queueRepair(repaired, 'kestrel')).toBe(repaired);
		expect(repaired.inventory).toEqual(destroyed.inventory);
	});

	test('paid repairs charge missing integrity at the variant rate, but a wreck costs 50%, and only cancellation refunds the payment', function () {
		const company = withRigs(funded(), 'kestrel-b');
		for (const [integrity, cost, days] of [[80, 540, 1], [0.5, 2687, 5], [0, 4500, 5]] as const) {
			const damaged = { ...company, fleet: company.fleet.map(function (rig) {
				return rig.frameId === 'kestrel-b' ? { ...rig, integrity } : rig;
			}) };
			const queued = roundTrip(queueRepair(damaged, 'kestrel-b'));
			expect(queued.credits).toBe(company.credits - cost);
			expect(queued.workOrders[0]?.readyDay).toBe(company.day + days);
			expect(getOwnedMech(queued, 'kestrel-b')?.integrity).toBe(integrity);
			expect(cancelWorkOrder(queued, 'kestrel-b')).toEqual(damaged);
			const repaired = advanceDays(queued, days);
			expect(repaired.credits).toBe(queued.credits);
			expect(getOwnedMech(repaired, 'kestrel-b')?.integrity).toBe(100);
			expect(cancelWorkOrder(repaired, 'kestrel-b')).toBe(repaired);
		}
	});

	test('a cash-limited company can cancel a partial repair or deploy at its saved target on the due day', function () {
		const starter = createCampaign(23);
		const worn = { ...starter, credits: 556, fleet: starter.fleet.map(function (rig) { return { ...rig, integrity: 42.25 }; }) };
		expect(queueRepair(worn, 'kestrel', 66)).toBe(worn);
		const queued = roundTrip(queueRepair(worn, 'kestrel', 65));
		expect(queued.credits).toBe(10);
		expect(queued.workOrders[0]).toMatchObject({ targetIntegrity: 65, readyDay: worn.day + 2, payment: { cost: 546, paid: 546, deferred: 0 } });
		const waiting = advanceDays(queued, 1);
		expect(getOwnedMech(waiting)?.integrity).toBe(42.25);
		expect(canDeploy(accept(waiting))).toBe(false);
		const cancelled = cancelWorkOrder(waiting, 'kestrel');
		expect(cancelled.credits).toBe(worn.credits);
		expect(cancelled.fleet).toEqual(worn.fleet);
		const ready = advanceDays(roundTrip(waiting), 1);
		expect(ready.credits).toBe(10);
		const signed = accept(ready);
		expect(beginDeployment(signed)).toBe(signed);
		expect(beginDeployment(financeLaunch(signed)).deployed?.startingIntegrity).toBe(65);
	});

	test('a partial rebuild finances the selected work and one solo launch, paying the wreck surcharge once', function () {
		const starter = createCampaign(23);
		const wreck = { ...starter, credits: 750, fleet: starter.fleet.map(function (rig) { return { ...rig, integrity: 0 }; }) };
		const queued = roundTrip(queueRepair(wreck, 'kestrel', 20));
		expect(queued.workOrders[0]).toMatchObject({ readyDay: wreck.day + 1, payment: { cost: 2080, paid: 750, deferred: 1330 } });
		expect(cancelWorkOrder(queued, 'kestrel')).toEqual(wreck);
		const patched = advanceDays(queued, 1);
		expect(patched.launchCredit).toBe(232);
		expect(patched.repairDebt).toBe(1874);
		expect(getOwnedMech(patched)?.integrity).toBe(20);
		expect(quoteRepair(patched, 'kestrel')?.cost).toBe(1920);
		expect(quoteRepair(wreck, 'kestrel')?.cost).toBe(4000);
	});

	test('splitting a repair preserves its total even on a chassis with a fractional credit rate', function () {
		const starter = withRigs(funded(), 'harrow-b');
		const damaged = function (integrity: number) {
			return { ...starter, fleet: starter.fleet.map(function (rig) { return rig.frameId === 'harrow-b' ? { ...rig, integrity } : rig; }) };
		};
		const wreck = damaged(0);
		const patched = advanceDays(queueRepair(wreck, 'harrow-b', 1), 1);
		expect(queueRepair(patched, 'harrow-b').credits).toBe(queueRepair(wreck, 'harrow-b').credits);
		// The last fraction of a point can fall within the same whole-credit quote.
		const almostOne = { ...damaged(.999), credits: 0 };
		const rounded = roundTrip(queueRepair(almostOne, 'harrow-b', 1));
		expect(rounded.credits).toBe(0);
		expect(getOwnedMech(advanceDays(rounded, 1), 'harrow-b')?.integrity).toBe(1);
	});

	test('incomplete repair orders cannot load and invalid targets cannot queue', function () {
		const starter = createCampaign(23);
		const worn = { ...starter, fleet: starter.fleet.map(function (rig) { return { ...rig, integrity: 65 }; }) };
		const order = { kind: 'repair', frameId: 'kestrel', startedDay: 1, readyDay: 3 };
		const payment = { cost: 1400, paid: 1400, deferred: 0 };
		expect(parseSavedCompany({ ...worn, workOrders: [{ ...order, targetIntegrity: 100, payment }] })).toBeDefined();
		for (const terms of [{}, { payment }, { targetIntegrity: 100 }]) {
			expect(parseSavedCompany({ ...worn, workOrders: [{ ...order, ...terms }] })).toBeUndefined();
		}
		for (const targetIntegrity of [40, 65, 80.5, 101, NaN]) {
			expect(queueRepair(worn, 'kestrel', targetIntegrity)).toBe(worn);
			expect(parseSavedCompany({ ...worn, workOrders: [{ ...order, targetIntegrity, payment }] })).toBeUndefined();
		}
		expect(parseSavedCompany({ ...worn, workOrders: [{ ...order, targetIntegrity: 75, payment }] })).toBeUndefined();
	});

	test('a spare rig prevents repair financing, and a pending recovery rebuild reserves only one rescue', function () {
		const company = withRigs(funded(), 'kestrel-b');
		const fleet = company.fleet.map(function (rig) { return { ...rig, integrity: rig.frameId === 'kestrel' ? 0 : 100 }; });
		const withSpare = { ...company, fleet, credits: 750 };
		expect(queueRepair(withSpare, 'kestrel')).toBe(withSpare);
		const unloaded = setAmmunition(withSpare, 'kestrel-b', [0, 0]);
		expect(unloaded).not.toBe(withSpare);
		expect(queueRepair(unloaded, 'kestrel')).toBe(unloaded);
		const stranded = { ...withSpare, fleet: fleet.map(function (rig) { return { ...rig, integrity: 0 }; }) };
		const queued = roundTrip(queueRepair(stranded, 'kestrel'));
		expect(queued.credits).toBe(0);
		expect(queued.repairDebt).toBeUndefined();
		expect(queueRepair(queued, 'kestrel-b')).toBe(queued);
		expect(cancelWorkOrder(queued, 'kestrel')).toEqual(stranded);
		const repaired = advanceDays(queued, 5);
		expect(repaired.launchCredit).toBe(232);
		expect(repaired.repairDebt).toBe(4178);
		expect(advanceDays(repaired, 1).repairDebt).toBe(4178);
	});

	test('repair spending reserves passage to eligible work even if cheaper routes lead only to locked postings', function () {
		const starter = createCampaign(317, 'career');
		const arrived = answerDecision(travelTo(starter, 'brackwater'));
		expect(arrived.planetId).toBe('brackwater');
		expect(getContracts(arrived).some(function (job) { return meetsContractTerms(arrived, job); })).toBe(false);
		const company = { ...arrived, credits: 1540, fleet: arrived.fleet.map(function (rig) { return { ...rig, integrity: 50 }; }) };
		expect(queueRepair(company, 'kestrel')).toBe(company);
		expect(queueRepair(company, 'kestrel', 94)).toBe(company);
		expect(queueRepair(company, 'kestrel', 93).credits).toBe(508);
		const fundedRepair = queueRepair({ ...company, credits: 1700 }, 'kestrel');
		expect(fundedRepair.credits).toBe(500);
		const finished = answerDecision(advanceDays(fundedRepair, 3));
		expect(PLANETS.some(function (world) {
			if (world.id === finished.planetId) return false;
			const next = travelTo(finished, world.id);
			return next.planetId === world.id && getContracts(next).some(function (job) { return meetsContractTerms(next, job); });
		})).toBe(true);
	});

	test('deployment locks workshop, purchasing, frame selection and time advancement, while an unarmed mech stays grounded', function () {
		const company = withRigs(funded(), 'warden');
		const deployed = checkpointDeployment(beginDeployment(accept(company)), 70, 1);
		expect(buyWeapon(deployed, 'laser')).toBe(deployed);
		expect(buyFrame(deployed, 'warden')).toBe(deployed);
		expect(selectFrame(deployed, 'warden')).toBe(deployed);
		expect(queueRepair(deployed, 'kestrel')).toBe(deployed);
		expect(queueRefit(deployed, 'warden', [null, null, null, null])).toBe(deployed);
		expect(advanceDays(deployed, 1)).toBe(deployed);
		expect(beginDeployment(deployed)).toBe(deployed);
		const empty = advanceDays(queueRefit(company, 'kestrel', [null, null]), 2);
		expect(canDeploy(accept(empty))).toBe(false);
		expect(availableWeapons(empty, 'machine-gun')).toBe(2);
		const rearmed = advanceDays(queueRefit(empty, 'kestrel', [null, 'machine-gun']), 1);
		expect(canDeploy(accept(rearmed))).toBe(true);
	});

	test('old saves reset, and corrupt ownership, reservations, work dates and deployment states cannot restore', function () {
		const company = withWeapons(withRigs(funded(), 'warden'), 'laser');
		const queued = queueRefit(company, 'kestrel', [null, 'machine-gun']);
		const deployed = beginDeployment(accept(company));
		const malformed: unknown[] = [
			{ ...company, version: 1 },
			{ ...company, version: 2 },
			{ ...company, version: 3 },
			{ ...company, version: 4 },
			{ ...company, version: 7 },
			{ ...company, selectedFrame: 'maul' },
			{ ...company, fleet: [] },
			{ ...company, fleet: [...company.fleet, company.fleet[0]] },
			{ ...company, fleet: [{ frameId: 'kestrel', integrity: 101, loadout: ['machine-gun', null] }] },
			{ ...company, fleet: [{ frameId: 'kestrel', integrity: 100, loadout: ['machine-gun'] }] },
			{ ...company, inventory: { ...company.inventory, 'machine-gun': 0 } },
			{ ...company, inventory: { ...company.inventory, laser: -1 } },
			{ ...queued, workOrders: [...queued.workOrders, { kind: 'refit', frameId: 'warden', startedDay: 1, readyDay: 2, loadout: ['autocannon', 'laser', null, null] }] },
			{ ...queued, workOrders: [{ kind: 'refit', frameId: 'kestrel', startedDay: 1, readyDay: 4, loadout: ['machine-gun', 'laser', null, null] }] },
			{ ...queued, day: 3 },
			{ ...queued, workOrders: [{ kind: 'repair', frameId: 'kestrel', startedDay: 1, readyDay: 2 }] },
			{ ...deployed, deployed: { frameId: 'kestrel', integrity: 80, coolantCharges: 2 } },
			{ ...deployed, deployed: { frameId: 'kestrel', integrity: 100, coolantCharges: 3 } },
			{ ...deployed, active: undefined, reputation: deployed.boardReputation },
			{ ...queued, deployed: { frameId: 'kestrel', integrity: 100, coolantCharges: 2 } },
		];
		for (const value of malformed) {
			const restored = parseCampaign(JSON.stringify(value));
			expect(restored.day).toBe(1);
			expect(restored.credits).toBe(STARTING_CREDITS);
			expect(restored.fleet).toEqual(createCampaign(1).fleet);
			expect(restored.workOrders).toEqual([]);
			expect(restored.deployed).toBeUndefined();
		}
	});
});

test('retired prototype contracts stay out of the market when their new production families return', function () {
	const company = funded();
	expect(roundTrip(company)).toEqual(company);
	for (const frameId of ['morrow-b', 'morrow-c', 'rook-b', 'rook-c'] as const) {
		expect(buyFrame(company, frameId)).toBe(company);
		const loadout = createStarterLoadout(frameId);
		const reserves = defaultReserves(loadout);
		const inventory = { ...company.inventory };
		for (const weapon of loadout) inventory[weapon] += 2;
		const fleet = [...company.fleet, { frameId, build: starterBuild(), loadout, reserves, integrity: 100 },
			{ frameId: `${frameId}#2` as const, build: starterBuild(), loadout, reserves, integrity: 100 }];
		const restored = roundTrip({ ...company, fleet, inventory });
		expect(restored.credits).toBe(STARTING_CREDITS);
		expect(restored.fleet).toEqual(createCampaign(1).fleet);
	}
});

test('rig cheat preserves an active deployment and survives save validation without duplicate grants', function () {
	const deployed = beginDeployment(accept(funded()));
	const unlocked = unlockAllRigs(deployed);
	expect(unlocked.fleet.slice(1).map(function (mech) { return mech.frameId; }))
		.toEqual(PLAYABLE_FRAMES.map(function (frame) { return frame.id; }).filter(function (id) { return id !== 'kestrel'; }));
	expect(unlocked.credits).toBe(deployed.credits);
	expect(unlocked.deployed).toEqual(deployed.deployed);
	expect(unlocked.active).toEqual(deployed.active);
	expect(unlocked.fleet[0]).toEqual(deployed.fleet[0]);
	expect(roundTrip(unlocked)).toEqual(unlocked);
	expect(unlockAllRigs(unlocked)).toBe(unlocked);
});

test('rig cheat adds credits on every entry while preserving deployment and valid saves', function () {
	const deployed = beginDeployment(accept(funded()));
	const granted = applyRigCheat(deployed);
	expect(granted.credits).toBe(deployed.credits + 1_000_000);
	expect(granted.fleet).toHaveLength(PLAYABLE_FRAMES.length);
	expect(granted.deployed).toEqual(deployed.deployed);
	expect(roundTrip(granted)).toEqual(granted);
	const repeated = applyRigCheat(granted);
	expect(repeated.credits).toBe(granted.credits + 1_000_000);
	expect(repeated.fleet).toEqual(granted.fleet);
	const capped = applyRigCheat({ ...granted, credits: 999_999_999_999 });
	expect(capped.credits).toBe(1_000_000_000_000);
	expect(roundTrip(capped)).toEqual(capped);
});

test('fresh campaign saves require every weapon inventory entry', function () {
	const company = withWeapons(withRigs(funded(), 'maul'), 'cluster-rockets-6');
	const inventory = Object.fromEntries(Object.entries(company.inventory).filter(function ([id]) { return !id.endsWith('-4') && !id.endsWith('-6'); }));
	const restored = parseCampaign(JSON.stringify({ ...company, inventory }));
	expect(restored.fleet).toEqual(createCampaign().fleet);
	expect(restored.credits).toBe(STARTING_CREDITS);
	expect(roundTrip(company)).toEqual(company);
});

test('incomplete rigs and queued refits cannot gain new sockets during a reload', function () {
	const company = withWeapons(funded(), 'autocannon', 'machine-gun', 'laser:t4');
	const rig = { frameId: 'blackstep-c#2', build: starterBuild(), integrity: 83, loadout: ['autocannon', null, 'machine-gun'], reserves: [19, 0, 323] } as const;
	const order = { kind: 'refit', frameId: rig.frameId, startedDay: 1, readyDay: 2, loadout: ['autocannon', 'laser:t4', 'machine-gun'], reserves: [28, 0, 90] };
	const legacy = { ...company, fleet: [...company.fleet, rig], workOrders: [order] };
	expect(parseSavedCompany(legacy)).toBeUndefined();
	const intact = { ...rig, loadout: [...rig.loadout, null, null, null, null], reserves: [...rig.reserves, 0, 0, 0, 0] };
	expect(parseSavedCompany({ ...legacy, fleet: [...company.fleet, intact] })).toBeUndefined();
	const partial = { ...rig, loadout: [...rig.loadout, null], reserves: [...rig.reserves, 0] };
	expect(parseSavedCompany({ ...legacy, fleet: [...company.fleet, partial] })).toBeUndefined();
});

test('ammunition-only changes are immediate, free, immutable and locked during deployment or work', function () {
	const company = createCampaign(113);
	const reserves = [42, 0];
	const adjusted = queueRefit(company, 'kestrel', ['machine-gun', 'machine-gun'], reserves);
	reserves[0] = 1;
	expect(getOwnedMech(adjusted)?.reserves).toEqual([42, 0]);
	expect(getOwnedMech(company)?.reserves).toEqual(defaultReserves(['machine-gun', 'machine-gun']));
	expect(adjusted.day).toBe(company.day);
	expect(adjusted.credits).toBe(company.credits);
	expect(adjusted.inventory).toEqual(company.inventory);
	expect(adjusted.workOrders).toEqual([]);
	expect(roundTrip(adjusted)).toEqual(adjusted);
	expect(canDeploy(accept(adjusted))).toBe(true);
	expect(canDeploy(accept(setAmmunition(adjusted, 'kestrel', [0, 0])))).toBe(false);
	const deployed = beginDeployment(accept(adjusted));
	expect(setAmmunition(deployed, 'kestrel', [1, 0])).toBe(deployed);
	expect(queueRefit(deployed, 'kestrel', ['machine-gun', null], [1, 0])).toBe(deployed);
	const pending = queueRefit(adjusted, 'kestrel', [null, 'machine-gun'], [0, 13]);
	expect(pending.workOrders[0]?.readyDay).toBe(company.day + 1);
	expect(getOwnedMech(pending)?.reserves).toEqual([42, 0]);
	expect(setAmmunition(pending, 'kestrel', [1, 0])).toBe(pending);
	expect(getOwnedMech(cancelWorkOrder(roundTrip(pending), 'kestrel'))?.reserves).toEqual([42, 0]);
	expect(getOwnedMech(advanceDays(roundTrip(pending), 2))?.reserves).toEqual([0, 13]);
});

test('new-format saves reject invalid ammunition counts and loadout mismatches', function () {
	const company = createCampaign(118);
	const mech = getOwnedMech(company);
	if (!mech) throw new Error('Missing starter mech');
	const capacity = getWeapon('machine-gun').ammunition?.capacity;
	if (capacity === undefined) throw new Error('Missing machine-gun ammunition');
	for (const rounds of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY, capacity + 1]) {
		expect(setAmmunition(company, 'kestrel', [rounds, 0])).toBe(company);
		expect(queueRefit(company, 'kestrel', [null, 'machine-gun'], [0, rounds])).toBe(company);
		const corrupt = { ...company, credits: 77, fleet: [{ ...mech, reserves: [rounds, 0] }] };
		expect(parseCampaign(JSON.stringify(corrupt)).credits).toBe(STARTING_CREDITS);
	}
	for (const reserves of [[], [1], [1, 0.5], [1, 0, 0]]) {
		expect(setAmmunition(company, 'kestrel', reserves)).toBe(company);
		expect(parseCampaign(JSON.stringify({ ...company, credits: 77, fleet: [{ ...mech, reserves }] })).credits).toBe(STARTING_CREDITS);
	}
	const energy = withRigs(funded(), 'kestrel-b');
	expect(setAmmunition(energy, 'kestrel-b', [0, 1])).toBe(energy);
	const beamOnly = setAmmunition(energy, 'kestrel-b', [0, 0]);
	expect(canDeploy(accept(selectFrame(beamOnly, 'kestrel-b')))).toBe(true);
	const pending = queueRefit(company, 'kestrel', [null, 'machine-gun'], [0, 23]);
	const order = pending.workOrders[0];
	if (!order || order.kind !== 'refit') throw new Error('Missing refit');
	expect(parseCampaign(JSON.stringify({ ...pending, credits: 77, workOrders: [{ ...order, reserves: [23, 0] }] })).credits).toBe(STARTING_CREDITS);
});

test('sorties consume independent runtime supplies and replenish selected reserves after every settlement path', function () {
	for (const outcome of ['success', 'failure', 'abort']) {
		const prepared = setAmmunition(createCampaign(191), 'kestrel', [37, 0]);
		const deployed = beginDeployment(accept(prepared));
		const mech = getOwnedMech(deployed); const contract = deployed.active;
		if (!mech || !contract) throw new Error('Missing deployment');
		const mounts = loadedMounts(mech.loadout, mech.reserves);
		const mount = mounts[0];
		if (!mount) throw new Error('Missing runtime mount');
		mount.rounds = 0;
		expect(getOwnedMech(deployed)?.reserves).toEqual([37, 0]);
		const damaged = checkpointDeployment(deployed, 80, 1);
		const finished = outcome === 'abort' ? abandonContract(damaged) : settleContract(damaged, outcome === 'success');
		const nextMech = getOwnedMech(finished);
		if (!nextMech) throw new Error('Missing settled mech');
		const state = createMissionState(contract, { frame: rigFrameId(nextMech.frameId), loadout: nextMech.loadout, reserves: nextMech.reserves });
		expect(state.loadout[0]?.rounds).toBe(37);
		expect(getOwnedMech(roundTrip(finished))?.reserves).toEqual([37, 0]);
		const fee = outcome === 'success' ? Math.round(contract.reward / 4) : 0;
		expect(finished.credits).toBe(prepared.credits - deploymentFee(prepared, prepared.lineup) + (outcome === 'success' ? contract.reward + fee : 0));
		expect(finished.lastResult?.fieldLead).toEqual({ pilotId: 'player', fee });
		expect(roundTrip(finished)).toEqual(finished);
	}
});

test('newly granted rigs carry equipment at company tier and account for each fitted copy exactly once', function () {
	const initial = { ...createCampaign(912), companyReputation: 10_000 };
	const company = unlockAllRigs(initial);
	expect(getOwnedMech(company, 'kestrel')).toEqual(getOwnedMech(initial));
	for (const mech of company.fleet) {
		const frame = rigFrameId(mech.frameId);
		const tiers = mech.frameId === 'kestrel' ? [0] : [2, 3];
		expect(mech.loadout.every(function (weapon) { return weapon !== null && tiers.includes(getWeapon(weapon).tier); })).toBe(true);
		expect(mech.reserves).toEqual(mech.loadout.map(function (weapon, slot) { return weapon === null ? 0 : stockReserve(frame, slot, weapon); }));
		const weight = frameWeight(frame, loadedMounts(mech.loadout, mech.reserves));
		expect(weight.total).toBeLessThanOrEqual(weight.recommended * 1.1);
	}
	for (const weapon of WEAPONS) {
		const installed = company.fleet.reduce(function (count, mech) { return count + mech.loadout.filter(function (id) { return id === weapon.id; }).length; }, 0);
		expect(company.inventory[weapon.id]).toBe(installed);
		expect(availableWeapons(company, weapon.id)).toBe(0);
	}
	expect(roundTrip(company)).toEqual(company);
	expect(unlockAllRigs(company)).toBe(company);
});

test('a chassis purchase refuses the complete package atomically when a duplicate stock weapon would overflow', function () {
	const posting = { ...createCampaign(25), companyReputation: 10_000, credits: 80_000 };
	const packageLoadout = getFrameOffer(posting, 'maul-b').loadout;
	expect(new Set(packageLoadout).size).toBeLessThan(packageLoadout.length);
	const inventory = { ...posting.inventory };
	for (const id of packageLoadout) inventory[id] = MAX_INVENTORY - 1;
	const company = { ...posting, inventory };
	const before = JSON.stringify(company);
	expect(buyFrame(company, 'maul-b')).toBe(company);
	expect(JSON.stringify(company)).toBe(before);
	const offer = getFrameOffer(company, 'warden');
	expect(buyFrame(posting, 'maul-b')).not.toBe(posting);
	const oneCopy = buyFrame(posting, 'warden');
	expect(getOwnedMech(oneCopy, 'warden')?.loadout).toEqual(offer.loadout);
	expect(getOwnedMech(oneCopy, 'warden')?.loadout.every(function (id) { return id !== null; })).toBe(true);
	expect(roundTrip(oneCopy)).toEqual(oneCopy);
});

test('tiers retain separate ownership and refit reservations through cancellation, completion and forged saves', function () {
	const company = withWeapons(withRigs(funded(), 'kestrel-b'), 'machine-gun:t4');
	const queued = queueRefit(company, 'kestrel', ['machine-gun:t4', 'machine-gun']);
	expect(queued.credits).toBe(company.credits);
	expect(availableWeapons(queued, 'machine-gun:t4')).toBe(0);
	expect(availableWeapons(queued, 'machine-gun')).toBe(0);
	expect(queueRefit(queued, 'kestrel-b', ['machine-gun:t4', 'laser'])).toBe(queued);
	expect(getOwnedMech(queued)?.loadout).toEqual(['machine-gun', 'machine-gun']);
	expect(roundTrip(queued)).toEqual(queued);
	expect(availableWeapons(cancelWorkOrder(queued, 'kestrel'), 'machine-gun:t4')).toBe(1);
	const complete = advanceDays(queued, 1);
	expect(getOwnedMech(complete)?.loadout).toEqual(['machine-gun:t4', 'machine-gun']);
	expect(availableWeapons(complete, 'machine-gun')).toBe(1);
	expect(complete.inventory).toEqual(company.inventory);
	expect(roundTrip(complete)).toEqual(complete);
	const forged = { ...complete, credits: 81, inventory: { ...complete.inventory, 'machine-gun:t4': 0, 'machine-gun': 99 } };
	expect(parseCampaign(JSON.stringify(forged)).credits).toBe(STARTING_CREDITS);
	for (const id of ['machine-gun:t0', 'machine-gun:t6', 'machine-gun:t1.5', 'laser:t4']) {
		const fleet = complete.fleet.map(function (mech) { return mech.frameId === 'kestrel' ? { ...mech, loadout: [id, 'machine-gun'] } : mech; });
		expect(parseCampaign(JSON.stringify({ ...complete, credits: 81, fleet })).credits).toBe(STARTING_CREDITS);
	}
});

test('same-type rigs retain separate equipment, squad damage and workshop jobs through saves', function () {
	const original = { ...createCampaign(0), credits: 30_000 };
	const offer = getFrameOffer(original, 'kestrel');
	const once = buyFrame(original, 'kestrel');
	const next = getFrameOffer(once, 'kestrel');
	const purchased = buyFrame(once, 'kestrel');
	expect(purchased.fleet.map(function (mech) { return mech.frameId; })).toEqual(['kestrel', 'kestrel#2', 'kestrel#3']);
	expect(purchased.credits).toBe(original.credits - offer.price - next.price);
	expect(roundTrip(purchased)).toEqual(purchased);
	const hired = withPilots(buyTransport(purchased, 'pod'), 'flint');
	const assigned = assignRig(assignPilot(accept(hired), 1, 'flint'), 1, 'kestrel#2');
	expect(assignRig(assigned, 1, 'kestrel')).toBe(assigned);
	const launched = beginDeployment(roundTrip(selectFrame(assigned, 'kestrel#3')));
	expect(launched.deployed?.wing[0]?.frameId).toBe('kestrel#2');
	const damaged = checkpointDeployment(launched, 61, 1, [{ frameId: 'kestrel#2', hp: 23 }]);
	expect(getOwnedMech(damaged, 'kestrel')?.integrity).toBe(61);
	expect(getOwnedMech(damaged, 'kestrel#2')?.integrity).toBe(23);
	expect(getOwnedMech(damaged, 'kestrel#3')?.integrity).toBe(next.integrity);
	const returned = abandonContract(damaged);
	const repairing = queueRepair(returned, 'kestrel#2');
	const refitting = queueRefit(repairing, 'kestrel#3', [null, null]);
	expect(roundTrip(refitting)).toEqual(refitting);
	const refitted = advanceDays(roundTrip(refitting), 2);
	expect(getOwnedMech(refitted, 'kestrel#3')?.loadout).toEqual([null, null]);
	expect(getOwnedMech(refitted, 'kestrel#2')?.integrity).toBe(23);
	const repaired = advanceDays(roundTrip(refitted), 2);
	expect(getOwnedMech(repaired, 'kestrel#2')?.integrity).toBe(100);
	expect(getOwnedMech(repaired, 'kestrel')?.integrity).toBe(61);
	expect(getOwnedMech(repaired, 'kestrel')?.loadout).toEqual(['machine-gun', 'machine-gun']);
	expect(roundTrip(repaired)).toEqual(repaired);
});

test('rig save validation accepts fleets beyond the catalogue and rejects forged copy keys', function () {
	const full = unlockAllRigs({ ...createCampaign(0), credits: 30_000 });
	const duplicate = { ...createCampaign(0), credits: full.credits };
	const purchased = buyFrame(duplicate, 'kestrel');
	const copy = getOwnedMech(purchased, 'kestrel#2');
	if (!copy) throw new Error('Missing duplicate rig');
	const expanded = { ...withWeapons(full, ...copy.loadout.filter(function (weapon) { return weapon !== null; })), fleet: [...full.fleet, copy] };
	const saved = parseCampaign(JSON.stringify(expanded));
	expect(saved.fleet).toEqual(expanded.fleet);
	expect(saved.inventory).toEqual(expanded.inventory);
	expect(saved.transports).toEqual(createCampaign(0).transports);
	expect(buyFrame(saved, 'kestrel')).toBe(saved);
	expect(beginDeployment(accept(saved)).deployed?.frameId).toBe('kestrel');
	expect(roundTrip(saved)).toEqual(saved);
	for (const id of ['kestrel#0', 'kestrel#1', 'kestrel#02', 'kestrel#NaN', 'unknown#2', 'kestrel#9007199254740992']) {
		const forged = { ...expanded, fleet: expanded.fleet.map(function (mech) { return mech.frameId === 'kestrel#2' ? { ...mech, frameId: id } : mech; }) };
		expect(parseCampaign(JSON.stringify(forged)).credits).toBe(STARTING_CREDITS);
	}
});
