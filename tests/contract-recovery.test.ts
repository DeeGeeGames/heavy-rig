import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, cancellationQuote, commitOperations, createCampaign, enableContractBoards, forecastArrival, getContracts, lifelineOffer, parseSavedCompany, reconciliationOffer, resolveCommitment, settleContract, signForLater, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { buyFrame, forecastCalendar, MAX_INVENTORY, sellRig, setAmmunition } from '../src/company';
import { charterOffers } from '../src/charter';
import { commitFleetDay } from '../src/fleet-day';
import { offensives } from '../src/fronts';
import { getMarketFrames } from '../src/market';
import { sponsoredLaunch, sponsorTravel } from '../src/sponsorship';
import { factionValues, getSystemIntel } from '../src/universe';

const reload = function (company: Campaign) {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(company)));
	if (!saved) throw new Error('Invalid company during recovery');
	return saved;
};

const signAtFront = function (cause: 'capture' | 'peace') {
	const veteran = { ...createCampaign(95, 'career'), credits: 100_000, companyReputation: 40_000 };
	const order = offensives(veteran)[0];
	if (!order) throw new Error('Missing opening assault');
	// The target falls as the supply base returns to peace on the same day.
	const planetId = cause === 'capture' ? order.planetId : order.source;
	const port = enableContractBoards({ ...forecastCalendar(veteran, order.deadline - veteran.day - 1), planetId });
	const job = getContracts(port).find(function (offer) { return offer.strategy; });
	if (!job) throw new Error('Expected a military posting');
	const signed = reload(signForLater(port, job));
	expect(signed.signed?.contract).toEqual(job);
	return { signed, job };
};

test('a capture offers the original employer first and retires a declined replacement across reloads', function () {
	const { signed, job } = signAtFront('capture');
	const abandoned = reload(resolveCommitment(signed, job.id));
	expect(abandoned.credits).toBe(signed.credits);
	expect(abandoned.companyReputation).toBeLessThan(signed.companyReputation);
	const withdrawn = reload(forecastCalendar(signed, 1));
	const quote = cancellationQuote(withdrawn);
	const replacement = quote?.replacement;
	if (!replacement) throw new Error('No replacement after capture');
	expect(replacement.employer).toBe(job.employer);
	expect(stageOperation(withdrawn, replacement.id)).toBe(withdrawn);
	expect(sponsoredLaunch(withdrawn, replacement, 'full')).toBeUndefined();

	const paid = reload(resolveCommitment(withdrawn, job.id));
	expect(paid.credits).toBe(withdrawn.credits + Math.round(job.reward / 5));
	expect(paid.companyReputation).toBe(signed.companyReputation);
	expect(resolveCommitment(paid, job.id)).toBe(paid);
	expect(stageOperation(paid, replacement.id)).toBe(paid);

	const reassigned = reload(resolveCommitment(withdrawn, job.id, replacement));
	expect(reassigned.credits).toBe(withdrawn.credits);
	const launched = reload(commitOperations(stageOperation(reassigned, replacement.id)));
	const won = reload(settleContract(launched, true));
	expect(won.lastResult?.contract.id).toBe(replacement.id);
	expect(won.signed).toBeUndefined();
	expect(resolveCommitment(won, job.id)).toBe(won);
});

test('the arrival forecast excludes a posting set aside for a withdrawal during travel', function () {
	const start = { ...createCampaign(44, 'career'), companyReputation: 40_000, credits: 750, events: { nextDay: 13 } };
	const job = getContracts(start)[0];
	if (!job) throw new Error('Missing Meridian posting');
	const signed = signForLater(start, job);
	const forecast = forecastArrival({ ...signed, credits: 500 }, 'cinder');
	const arrived = travelTo(signed, 'cinder');
	const replacement = cancellationQuote(arrived)?.replacement;
	if (!replacement) throw new Error('Expected a replacement at Cinder');
	expect(cancellationQuote(forecast)?.replacement).toEqual(replacement);
	expect(getContracts(forecast)).toEqual(getContracts(arrived));
});

test('a capture releases a waiting squad and refunds standing but cannot cancel a deployed mission', function () {
	const { signed, job } = signAtFront('capture');
	const accepted = reload(acceptContract(signed, job.id));
	expect(accepted.reputation[job.opponent]).toBeLessThan(signed.reputation[job.opponent]);
	const released = reload(forecastCalendar(accepted, 1));
	expect(released.active).toBeUndefined();
	expect(released.reputation).toEqual(signed.reputation);
	expect(cancellationQuote(released)?.gross).toBe(Math.round(job.reward / 5));

	const live = reload(commitOperations(stageOperation(signed, job.id)));
	expect(forecastCalendar(live, 1)).toBe(live);
	const win = reload(settleContract(live, true));
	expect(win.lastResult?.contract.id).toBe(job.id);
	expect(cancellationQuote(win)).toBeUndefined();
});

test.each(['capture', 'peace'] as const)('a withdrawal due to %s during sponsored passage settles just once', function (cause) {
	const { signed, job } = signAtFront(cause);
	const departing = reload(sponsorTravel({ ...signed, credits: 0, repairDebt: 3000 }, 'meridian'));
	const changed = reload(commitFleetDay(departing));
	const intel = getSystemIntel(changed, job.planetId);
	if (cause === 'capture') expect(intel.owner).not.toBe(job.postedUnder);
	else {
		expect(job.postedUnder).toBe(intel.owner);
		expect(intel.conflict).toBe(false);
	}
	expect(changed.transit).toBeDefined();
	expect(changed.signed?.withdrawn).toBe(true);
	expect(cancellationQuote(changed)?.replacement).toBeUndefined();
	const payment = Math.round(job.reward / 5);
	const proceeds = payment - Math.round(payment * .15);
	const paid = reload(resolveCommitment(changed, job.id));
	expect(paid.credits).toBe(proceeds - Math.floor(proceeds / 5));
	expect(paid.repairDebt).toBe(3000 - Math.floor(proceeds / 5));
	expect(paid.sponsorship).toBeUndefined();
	expect(paid.transit).toEqual(changed.transit);
	expect(resolveCommitment(paid, job.id)).toBe(paid);
});

test('isolated, insolvent commanders can lose a loaner and reconcile without leaking equipment or erasing debt', function () {
	const fresh = createCampaign(0, 'career');
	const rig = fresh.fleet[0];
	if (!rig) throw new Error('Missing starter');
	expect(lifelineOffer(setAmmunition(fresh, rig.frameId, rig.reserves.map(function () { return 0; })))).toBeUndefined();
	const reputation = factionValues(-100);
	const stranded = reload({ ...fresh, inventory: { ...fresh.inventory, 'machine-gun': MAX_INVENTORY }, credits: 0, reputation, boardReputation: reputation, upkeepOwed: 1700, repairDebt: 4000, fleet: [{ ...rig, integrity: 0 }] });
	const job = lifelineOffer(stranded);
	if (!job) throw new Error('No isolated recovery job');
	const offer = sponsoredLaunch(stranded, job, 'full');
	if (!offer?.launched.deployed) throw new Error('No fully sponsored launch');
	const active = reload(offer.launched);
	const loaner = offer.launched.deployed.frameId;
	expect(active.inventory).toEqual(stranded.inventory);
	expect(sellRig(active, loaner)).toBe(active);
	expect(setAmmunition(active, loaner, [0, 0])).toBe(active);
	for (const result of [abandonContract(active), settleContract(active, false), settleContract(active, true)]) {
		const returned = reload(result);
		expect(returned.sponsorship).toBeUndefined();
		expect(returned.fleet).toEqual(stranded.fleet);
		expect(returned.inventory).toEqual(stranded.inventory);
		expect(returned.transports).toEqual(stranded.transports);
		expect(returned.reputation).toEqual(reputation);
		expect(returned.repairDebt).toBe(result.lastResult?.won ? 3900 : 4000);
	}
	let state = reload(abandonContract(active));
	for (let i = 0; i < 2; i++) {
		const peace = reconciliationOffer(state, state.planetId);
		const sortie = peace && sponsoredLaunch(state, peace, 'full');
		if (!sortie) throw new Error('No reconciliation route');
		state = reload(settleContract(reload(sortie.launched), true));
	}
	expect(state.reputation[getSystemIntel(stranded, stranded.planetId).owner]).toBe(-50);
	expect(reconciliationOffer(state, state.planetId)).toBeUndefined();
	expect(getContracts(state).some(function (offer) { return sponsoredLaunch(state, offer, 'full'); })).toBe(true);
});

test('a loaner cannot displace the permanent charter reward from the final berth', function () {
	let port: Campaign = { ...createCampaign(0, 'career'), credits: 500_000 };
	const listing = getMarketFrames(port)[0];
	if (!listing) throw new Error('No rig at Meridian');
	for (let i = 0; i < 10; i++) port = buyFrame(port, listing.id);
	expect(port.fleet).toHaveLength(11);
	const charter = charterOffers(port, port.planetId)[0];
	const sortie = charter && sponsoredLaunch(port, charter, 'full');
	if (!sortie) throw new Error('Missing yard job');
	const won = reload(settleContract(reload(sortie.launched), true));
	expect(won.yardDelivery?.rig).toBe(true);
	expect(won.fleet).toHaveLength(12);
	expect(won.fleet.at(-1)?.frameId).toBe('specter');
});
