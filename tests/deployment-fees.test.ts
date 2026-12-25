import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, commitOperations, createCampaign, getContracts, getTransmission, parseSavedCompany, reviewOperations, settleContract, stageOperation, type Campaign } from '../src/campaign';
import { advanceDays, assignPilot, assignRig, beginDeployment, checkpointDeployment, queueRepair, rewindDeployment, setAmmunition } from '../src/company';
import { deploymentQuote, financeLaunch, financeTravel, launchLoanQuote, repayLoan, travelLoanQuote } from '../src/deployment-fees';
import { sponsoredLaunch } from '../src/sponsorship';
import { tripDays } from '../src/universe';
import { withPilots, withPods, withRigs } from './company-fixture';

const reload = function (campaign: Campaign) {
	const loaded = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!loaded) throw new Error('Could not restore the campaign ledger');
	return loaded;
};
const posting = function (campaign: Campaign) {
	const job = getContracts(campaign)[0];
	if (!job) throw new Error('Missing Meridian posting');
	return job;
};

test('a 100-ton equipped squad pays once for actual ammunition, with no refunds on restart, retreat or defeat', function () {
	const company = withRigs(withPilots(withPods(createCampaign(23), 2), 'flint'), 'kestrel-c');
	const equipped = setAmmunition(company, 'kestrel-c', [100, 220]);
	expect(deploymentQuote(equipped, equipped.lineup)).toEqual({ tons: 46.4, fee: 232 });
	const extended = { ...equipped, fleet: equipped.fleet.map(function (rig) {
		const equipment = [{ kind: 'ammo', quality: 'Standard', condition: 'functional' }] as const;
		return { ...rig, build: { ...rig.build, equipment } };
	}) };
	expect(deploymentQuote(extended, extended.lineup)).toEqual({ tons: 46.4, fee: 232 });
	const loaded = reload(setAmmunition(extended, 'kestrel', [2600, 2600]));
	expect(deploymentQuote(loaded, loaded.lineup)).toEqual({ tons: 49.2, fee: 246 });
	const squad = assignRig(assignPilot(equipped, 1, 'flint'), 1, 'kestrel-c');
	expect(deploymentQuote(squad, squad.lineup)).toEqual({ tons: 100, fee: 500 });
	const lighter = setAmmunition(squad, 'kestrel-c', [100, 180]);
	expect(deploymentQuote(lighter, lighter.lineup)).toEqual({ tons: 99, fee: 495 });
	const signed = acceptContract({ ...squad, credits: 499 }, posting(squad).id);
	expect(beginDeployment(signed)).toBe(signed);
	const deployed = beginDeployment({ ...signed, credits: 501 });
	expect(deployed.credits).toBe(1);
	const resumed = rewindDeployment(reload(checkpointDeployment(deployed, 12, 0)));
	expect(resumed.deployed?.integrity).toBe(100);
	expect(beginDeployment(resumed)).toBe(resumed);
	expect(resumed.credits).toBe(1);
	expect(abandonContract(resumed).credits).toBe(1);
	expect(settleContract(resumed, false).credits).toBe(1);
});

test('a staged launch loan pays only the shortfall, survives reload and withholds no more than the balance before upkeep', function () {
	const company = { ...createCampaign(23), credits: 132, upkeepOwed: 100 };
	const staged = stageOperation(company, posting(company).id);
	expect(commitOperations(staged)).toBe(staged);
	expect(launchLoanQuote(staged)).toMatchObject({ principal: 100, premium: 20, total: 120 });
	const funded = reload(financeLaunch(staged));
	expect(funded).toMatchObject({ credits: 132, launchCredit: 100, repairDebt: 120 });
	expect(financeLaunch(funded)).toBe(funded);
	expect(reviewOperations(funded).issues).toEqual([]);
	const launched = reload(commitOperations(funded));
	expect(launched).toMatchObject({ credits: 0, launchCredit: 0, repairDebt: 120 });
	const failed = reload(settleContract(launched, false));
	expect(failed.repairDebt).toBe(120);
	expect(failed.lastResult?.repairRepayment).toBeUndefined();
	const won = reload(settleContract(launched, true));
	expect(won.lastResult?.repairRepayment).toBe(120);
	expect(won.repairDebt).toBe(0);
	expect(won.credits).toBe((won.lastResult?.payout ?? 0) - 120 - 100);
	expect(settleContract(won, true)).toBe(won);
});

test('passage buys a paid transit leg and one launch without creating cash or allowing a second loan', function () {
	const company = { ...createCampaign(317, 'campaign'), introComplete: true, credits: 50, events: { nextDay: 13 } };
	expect(travelLoanQuote(company, 'brackwater')).toBeUndefined();
	expect(travelLoanQuote(company, 'cinder')).toMatchObject({ paid: 50, fare: 250, launch: 232, principal: 432, premium: 86, total: 518 });
	const departing = reload(financeTravel(company, 'cinder'));
	expect(departing).toMatchObject({ credits: 0, repairDebt: 518, launchCredit: 232, transit: { destination: 'cinder', fare: 250 } });
	const arrived = reload(advanceDays(departing, tripDays(company.planetId, 'cinder')));
	expect(arrived.planetId).toBe('cinder');
	expect(financeTravel(arrived, 'meridian')).toBe(arrived);
	const offer = getTransmission(arrived)?.offers[0];
	if (!offer) throw new Error('Missing Cinder contract');
	const accepted = acceptContract(arrived, offer.contract.id);
	const won = reload(settleContract(beginDeployment(accepted), true));
	expect(won).toMatchObject({ credits: 1500, repairDebt: 143, launchCredit: 0 });
	for (const amount of [0, -1, .5, NaN, 144]) expect(repayLoan(won, amount)).toBe(won);
	const partial = reload(repayLoan(won, 43));
	expect(partial).toMatchObject({ credits: 1457, repairDebt: 100 });
	expect(repayLoan(partial, 100)).toMatchObject({ credits: 1357, repairDebt: 0 });
});

test('a sponsored sortie honors its quote through reload, including loans signed under the old rates', function () {
	const company = { ...createCampaign(23), repairDebt: 4000 };
	for (const [kind, current, previous] of [['loaner', 40, 35], ['full', 65, 50]] as const) {
		const quote = sponsoredLaunch(company, posting(company), kind);
		if (!quote) throw new Error('Expected a sponsored sortie');
		const live = reload(quote.launched);
		const deal = live.sponsorship;
		if (!deal || deal.kind !== kind) throw new Error('Sponsorship lost on reload');
		expect(parseSavedCompany({ ...live, sponsorship: { ...deal, sharePercent: 15 } })).toBeUndefined();
		const won = reload(settleContract(live, true));
		expect(quote.share).toBe(Math.round(quote.gross * current / 100));
		expect(won.lastResult).toMatchObject({ sponsorDeduction: quote.share, payout: quote.payout, repairRepayment: quote.withheld });
		expect(won.credits).toBe(company.credits - quote.fee + quote.net);
		const { sharePercent, ...legacy } = deal;
		const old = reload(settleContract(reload({ ...live, sponsorship: legacy }), true));
		expect(old.lastResult?.sponsorDeduction).toBe(Math.round(quote.gross * previous / 100));
	}
});

test('a pending rebuild reserves the single loan and a fully sponsored mission consumes neither cash nor prepaid launch funds', function () {
	const company = { ...createCampaign(23), credits: 0 };
	const wreck = { ...company, fleet: company.fleet.map(function (rig) { return { ...rig, integrity: 0 }; }) };
	const queued = reload(queueRepair(wreck, 'kestrel'));
	expect(financeTravel(queued, 'system-0')).toBe(queued);
	expect(parseSavedCompany({ ...queued, repairDebt: 1 })).toBeUndefined();
	const [order] = queued.workOrders;
	if (order?.kind !== 'repair') throw new Error('Missing recovery order');
	expect(parseSavedCompany({ ...queued, workOrders: [{ ...order, payment: { ...order.payment, launch: 233 } }] })).toBeUndefined();
	const repaired = reload(advanceDays(queued, 5));
	const loaner = sponsoredLaunch(repaired, posting(repaired), 'full');
	if (!loaner) throw new Error('Expected a sponsored rescue');
	const launched = reload(loaner.launched);
	expect(launched.credits).toBe(0);
	expect(launched.launchCredit).toBe(repaired.launchCredit);
	const won = reload(settleContract(launched, true));
	expect(won.repairDebt).toBe((repaired.repairDebt ?? 0) - Math.floor(loaner.payout / 5));
	expect(won.credits).toBe(loaner.payout - loaner.withheld);
});
