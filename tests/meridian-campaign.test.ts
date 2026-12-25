import { expect, test } from 'bun:test';
import { commissionCarrier, transferAsset } from '../src/carriers';
import {
	abandonContract, assignOperationSlot, commitOperations, createMeridianCampaign, getContracts, getTransmission,
	parseSavedCompany, recordMeridianEscape, resolveBlackstepSalvage, settleContract, stageOperation, travelTo, type Campaign,
} from '../src/campaign';
import { availableWeapons, buyFrame, buyWeapon, checkpointDeployment, deploymentIssue, getOwnedMech, quoteRepair, sellRig } from '../src/company';
import { getAuthoredStep, MERIDIAN_DEED, MERIDIAN_FREIGHT, MERIDIAN_RESCUE, MERIDIAN_TITLE } from '../src/contract-chains';
import { setContractTerms } from '../src/contract-terms';
import { deploymentFee } from '../src/deployment-fees';
import { localCommerce } from '../src/faction-standing';
import { completeEscape, type IntroFrame } from '../src/intro';
import { getFrameOffer, getMarketWeapons } from '../src/market';
import { getRecruitOffers, hirePilot } from '../src/pilots';
import { B17_RIG_ID, rigFrameId } from '../src/rigs';
import { answerDecision } from './company-fixture';

const reload = function (campaign: Campaign): Campaign {
	const parsed = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!parsed) throw new Error('Campaign did not survive reload');
	return parsed;
};
const escape = function (starter: IntroFrame = 'kestrel'): Campaign {
	const start = reload(createMeridianCampaign(42));
	const escaped = recordMeridianEscape(completeEscape(start, starter), starter);
	return reload({ ...escaped, events: { nextDay: 13 }, companyName: 'Wayward Suns' });
};
const launch = function (campaign: Campaign, id: string): Campaign {
	const deployed = reload(commitOperations(reload(stageOperation(campaign, id))));
	expect(deployed.active?.id).toBe(id);
	return deployed;
};
const rescue = function () { return reload(settleContract(launch(escape(), MERIDIAN_RESCUE), true)); };

test('rescue restores only new damage on defeat, withdrawal and victory and pays out the other escape rig exactly once', function () {
	for (const [starter, recovered] of [['kestrel', 'specter'], ['specter', 'kestrel']] as const) {
		const start = escape(starter);
		expect(start.meridian?.scene).toBe('home');
		expect(hirePilot(start, 'flint')).toBe(start);
		const detour = getContracts(start)[0];
		if (!detour) throw new Error('Expected a local posting alongside the rescue');
		const damaged = reload(settleContract(checkpointDeployment(launch(start, detour.id), 73, 0), true));
		const fee = deploymentFee(damaged, damaged.lineup);
		const downed = reload(checkpointDeployment(launch(damaged, MERIDIAN_RESCUE), 0, 0));
		expect(downed.credits).toBe(damaged.credits - fee);
		const failed = reload(settleContract(downed, false));
		expect(failed.lastResult?.squad?.[0]?.integrity).toBe(0);
		expect(failed.fleet).toEqual(damaged.fleet);
		expect(failed.credits).toBe(downed.credits);
		expect(failed.meridian?.delivery).toBeUndefined();
		expect(hirePilot(failed, 'flint')).toBe(failed);
		const aborted = reload(abandonContract(checkpointDeployment(launch(failed, MERIDIAN_RESCUE), 15, 0)));
		expect(aborted.fleet).toEqual(damaged.fleet);
		expect(aborted.credits).toBe(failed.credits - fee);
		const won = reload(settleContract(checkpointDeployment(launch(aborted, MERIDIAN_RESCUE), 8, 0), true));
		expect(won.meridian).toMatchObject({ starter, scene: 'rescue', delivery: { rig: true, pod: true } });
		expect(won.companyName).toBe('Wayward Suns');
		expect(won.credits).toBe(aborted.credits - fee + 1500);
		expect(won.transports).toHaveLength(2);
		expect(getOwnedMech(won, starter)?.integrity).toBe(73);
		expect(getOwnedMech(won, recovered)?.integrity).toBe(65);
		expect(deploymentIssue(won, recovered)).toBeUndefined();
		expect(getRecruitOffers(won).find(function (pilot) { return pilot.id === 'flint'; })?.price).toBe(500);
		expect(buyWeapon(won, 'pulse-laser').inventory['pulse-laser']).toBe(won.inventory['pulse-laser'] + 1);
		expect(stageOperation(won, MERIDIAN_RESCUE)).toBe(won);
		expect(settleContract(won, true)).toBe(won);
	}
});

test('Flint can fly the second rig on Freight Run and the negotiated upgrade replaces cash only on successful extraction', function () {
	const hired = reload(hirePilot(rescue(), 'flint'));
	const staged = assignOperationSlot(stageOperation(hired, MERIDIAN_FREIGHT), MERIDIAN_FREIGHT, 1, { pilotId: 'flint', frameId: 'specter' });
	const cash = reload(settleContract(commitOperations(staged), true));
	const live = reload(commitOperations(reload(setContractTerms(staged, MERIDIAN_FREIGHT, 'salvage'))));
	expect(live.deployed?.wing[0]?.pilotId).toBe('flint');
	expect(live.credits).toBe(hired.credits - deploymentFee(hired, live.lineup));
	const failure = reload(settleContract(live, false));
	expect(failure.inventory).toEqual(hired.inventory);
	expect(failure.credits).toBe(live.credits);
	const won = reload(settleContract(live, true));
	expect(won.credits).toBe(cash.credits - 350);
	expect(availableWeapons(won, 'machine-gun:t1')).toBe(1);
	expect(getMarketWeapons(won).map(function (weapon) { return weapon.id; })).toEqual(expect.arrayContaining(['laser', 'pulse-laser']));
	expect(won.meridian?.scene).toBe('freight');
	expect(getTransmission(won)?.offers.map(function (step) { return step.contract.id; })).toEqual([MERIDIAN_DEED, MERIDIAN_TITLE]);
	expect(parseSavedCompany({ ...won, meridian: { ...won.meridian, verdict: 'accord' } })).toBeUndefined();
	expect(parseSavedCompany({ ...won, meridian: { ...won.meridian, scene: 'epilogue' } })).toBeUndefined();
	expect(parseSavedCompany({ ...won, companyName: 'Hidden\nline' })).toBeUndefined();
});

test('the yard discount matches Engineering in both dealer quotes while leaving the as-is rig price alone', function () {
	const freight = settleContract(launch(rescue(), MERIDIAN_FREIGHT), true);
	const yard = reload(settleContract(launch(freight, MERIDIAN_DEED), true));
	const { pricePercent } = localCommerce(yard);
	if (pricePercent === null) throw new Error('Expected Meridian trading to be available');
	const catalogue = getFrameOffer(yard, 'kestrel-b', pricePercent);
	expect(catalogue).toMatchObject({ factory: false, integrity: 61, price: 7573, restorationCost: 758 });
	expect(getFrameOffer(yard, 'kestrel-b')).toEqual(catalogue);
	const alternate = settleContract(launch(freight, MERIDIAN_TITLE), true);
	const undiscounted = getFrameOffer(alternate, 'kestrel-b', pricePercent);
	expect(undiscounted.price).toBe(catalogue.price);
	expect(undiscounted.restorationCost).toBeGreaterThan(catalogue.restorationCost);
	const purchased = reload(buyFrame({ ...yard, credits: 10000 }, 'kestrel-b'));
	expect(purchased.credits).toBe(10000 - catalogue.price);
	expect(getOwnedMech(purchased, 'kestrel-b')?.build).toEqual(catalogue.build);
	expect(quoteRepair(purchased, 'kestrel-b')?.cost).toBe(catalogue.restorationCost);
});

test('finale locks on launch, preserves the yard decision through Cinder and awards B-17 only after both kill and extraction', function () {
	const fork = reload(settleContract(launch(rescue(), MERIDIAN_FREIGHT), true));
	for (const [chosen, other, verdict] of [[MERIDIAN_DEED, MERIDIAN_TITLE, 'freeholds'], [MERIDIAN_TITLE, MERIDIAN_DEED, 'accord']] as const) {
		const failed = reload(settleContract(launch(fork, chosen), false, undefined, true));
		expect(failed.meridian?.b17).toBeUndefined();
		expect(failed.meridian?.verdict).toBeUndefined();
		expect(stageOperation(failed, other)).toBe(failed);
		const retry = launch(failed, chosen);
		const bypass = reload(settleContract(retry, true));
		expect(resolveBlackstepSalvage(bypass, true)).toBe(bypass);
		const victory = reload(settleContract(retry, true, undefined, true));
		expect(victory.meridian).toMatchObject({ verdict, b17: 'pending', scene: 'epilogue' });
		const declined = reload(resolveBlackstepSalvage(victory, false));
		expect(resolveBlackstepSalvage(declined, true)).toBe(declined);
		const recovered = reload(resolveBlackstepSalvage(victory, true));
		expect(resolveBlackstepSalvage(recovered, true)).toBe(recovered);
		expect(rigFrameId(B17_RIG_ID)).toBe('blackstep');
		const hull = getOwnedMech(recovered, B17_RIG_ID);
		expect(hull?.integrity).toBe(0);
		expect(hull?.loadout.every(function (weapon) { return weapon === null; })).toBe(true);
		expect(recovered.inventory).toEqual(fork.inventory);
		expect(parseSavedCompany({ ...recovered, meridian: declined.meridian })).toBeUndefined();
		expect(reload(sellRig(recovered, B17_RIG_ID)).meridian?.b17).toBe('recovered');
		const energy = getMarketWeapons(recovered).filter(function (item) { return item.family === 'energy'; });
		if (verdict === 'freeholds') {
			expect(energy.every(function (item) { return item.tier === 0; })).toBe(true);
			expect(quoteRepair(recovered, B17_RIG_ID)?.cost).toBeLessThan(8000);
		} else {
			expect(energy).toHaveLength(4);
			expect(energy.every(function (item) { return item.tier === 1; })).toBe(true);
			expect(quoteRepair(recovered, B17_RIG_ID)?.cost).toBe(8000);
		}
		const recorder = getTransmission(recovered)?.offers[0]?.contract;
		if (!recorder || !victory.lastResult) throw new Error('Missing Cinder recording or Meridian debrief');
		expect(recorder.planetId).toBe('cinder');
		expect(getAuthoredStep(recovered.story, victory.lastResult.contract)?.contract.id).toBe(chosen);
		const arrived = reload(answerDecision(travelTo(recovered, recorder.planetId)));
		const { pricePercent } = localCommerce(arrived);
		if (pricePercent === null) throw new Error('Expected Cinder repairs to be available');
		expect(quoteRepair(arrived, B17_RIG_ID)?.cost).toBe(8000 * pricePercent / 100);
		expect(getMarketWeapons(arrived).every(function (item) { return item.tier === 0; })).toBe(true);
		const decoded = reload(settleContract(launch(arrived, recorder.id), true));
		expect(decoded.meridian?.verdict).toBe(verdict);
		expect(getTransmission(decoded)?.offers).toHaveLength(2);
	}
});

test('a deferred B-17 claim survives a reload after moving all original rigs to another carrier', function () {
	const fork = settleContract(launch(rescue(), MERIDIAN_FREIGHT), true);
	const win = settleContract(launch(fork, MERIDIAN_DEED), true, undefined, true);
	const company = hirePilot(win, 'flint');
	const commissioned = commissionCarrier({ ...company, credits: 30000, pilotWins: { flint: 3 }, leadWins: { flint: 3 } }, 'flint');
	const empty = reload(commissioned.fleet.reduce(function (fleet, rig) {
		return transferAsset(fleet, 'wayfarer', 'carrier-1', { kind: 'rig', id: rig.frameId });
	}, commissioned));
	expect(empty.fleet).toHaveLength(0);
	const claimed = reload(resolveBlackstepSalvage(empty, true));
	expect(getOwnedMech(claimed)?.frameId).toBe(B17_RIG_ID);
});
