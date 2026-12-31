import { withPilots, withRigs } from './company-fixture';
import { describe, expect, test } from 'bun:test';
import { abandonContract, acceptContract, canAcceptContract, createCampaign, getContracts, lifelineOffer, parseCampaign, parseSavedCompany, settleContract, STARTING_CREDITS, travelTo, type Campaign } from '../src/campaign';
import type { MissionKind } from '../src/campaign-types';
import { factionValues, getJumpRoute, PLANETS, tripDays } from '../src/universe';
import { advanceDays } from '../src/company';
import { dismissPilot } from '../src/pilots';

const frontPosting = function (kind: MissionKind, hostile = false) {
	const start = { ...createCampaign(1), companyReputation: 36_800, credits: 100_000 };
	for (const planet of PLANETS) {
		if (kind === 'recovery' && planet.biome !== 'forest') continue;
		const campaign = { ...start, planetId: planet.id };
		const contract = getContracts(campaign).find(function (entry) {
			return entry.kind === kind && entry.strategy && (!hostile || entry.risk?.zone === 'hostile');
		});
		if (contract) return { campaign, contract };
	}
	throw new Error(`Missing ${kind} contract`);
};
const roundTrip = function (campaign: Campaign) { return parseCampaign(JSON.stringify(campaign)); };

describe('Heavy Rig campaign transactions and recovery', function () {
	test('a career can resume a pre-rename patrol without accepting changed terms', function () {
		const career: Campaign = { ...createCampaign(42, 'career'), contractBoards: [{ planetId: 'meridian', slots: [{ readyDay: 2 }] }] };
		const signed = acceptContract(career, 'mission:security:1');
		if (!signed.active) throw new Error('Expected a patrol');
		const active = { ...signed.active, title: 'Meridian patrol' };
		expect(parseSavedCompany({ ...signed, active })?.active).toEqual(signed.active);
		expect(parseSavedCompany({ ...signed, active: { ...active, reward: active.reward + 1 } })).toBeUndefined();
	});

	test('monthly upkeep bills owned rigs, hired pilots and transport hulls only at crossed month boundaries', function () {
		const bought = withRigs({ ...createCampaign(7), credits: 60_000 }, 'longbow-b');
		const staffed = withPilots(bought, 'flint', 'kite');
		const roster = dismissPilot(staffed, 'kite');
		expect(roster.fleet).toHaveLength(2);
		expect(roster.pilots).toEqual(['player', 'flint']);
		const beforeMonthEnd = advanceDays(roster, 29);
		expect(beforeMonthEnd.day).toBe(30);
		expect(beforeMonthEnd.credits).toBe(roster.credits);
		const afterTwoBills = roundTrip(advanceDays(beforeMonthEnd, 31));
		expect(afterTwoBills.day).toBe(61);
		// 40T Kestrel + 65T Longbow, excluding the variant's extra mount, plus one pilot and one pod.
		expect(afterTwoBills.credits).toBe(roster.credits - 2 * 2475);
		expect(advanceDays(afterTwoBills, 1).credits).toBe(afterTwoBills.credits);
	});

	test('a month-end jump can use the exact fare, with unpaid upkeep recovered from later work', function () {
		const fare = getJumpRoute('meridian', 'system-2').fare;
		const departure = { ...advanceDays(createCampaign(7), 29), credits: fare };
		const failedJump = { ...departure, credits: fare - 1 };
		expect(travelTo(failedJump, 'system-2')).toBe(failedJump);
		const arrival = roundTrip(travelTo(departure, 'system-2'));
		expect(arrival.planetId).toBe('system-2');
		expect(arrival.day).toBe(departure.day + tripDays(departure.planetId, 'system-2'));
		expect(arrival.credits).toBe(0);
		expect(arrival.upkeepOwed).toBe(750);
		const contract = getContracts(arrival).find(function (job) { return canAcceptContract(arrival, job); });
		if (!contract) throw new Error('Missing work after jump');
		const settled = settleContract(acceptContract(arrival, contract.id), true);
		expect(settled.lastResult?.payout).toBe(contract.reward);
		expect(settled.credits).toBe(contract.reward - 750);
		expect(settled.upkeepOwed).toBe(0);
	});

	test('upkeep leaves an affordable exit fare intact when arriving somewhere with no work', function () {
		const origin = 'meridian';
		const destination = 'borealis';
		const fare = getJumpRoute(origin, destination).fare;
		const departure = { ...advanceDays(createCampaign(7), 29), credits: 2 * fare };
		const arrival = roundTrip(travelTo(departure, destination));
		expect(getContracts(arrival).some(function (job) { return canAcceptContract(arrival, job); })).toBe(false);
		expect(arrival.credits).toBe(fare);
		expect(arrival.upkeepOwed).toBe(750);
		const home = travelTo(arrival, origin);
		expect(home.planetId).toBe(origin);
		expect(home.credits).toBe(0);
	});

	test('the same universe yields the same boards, with remote work hidden from acceptance', function () {
		const campaign = createCampaign(317);
		const rest = createCampaign(campaign.seed);
		const kinds = new Set<MissionKind>();
		for (const { id } of PLANETS) {
			const offers = getContracts(campaign, id);
			expect(offers).toEqual(getContracts(rest, id));
			for (const offer of offers) {
				kinds.add(offer.kind);
				if (id !== campaign.planetId) expect(canAcceptContract(campaign, offer)).toBe(false);
			}
		}
		expect(kinds).toEqual(new Set(['defend', 'demolition', 'assassination', 'clearance', 'raid', 'recovery', 'acquisition', 'escort']));
		expect(travelTo(campaign, campaign.planetId)).toBe(campaign);
	});

	test('acceptance charges the opponent once, freezes postings, and locks travel until settlement', function () {
		const { campaign, contract } = frontPosting('defend');
		const before = JSON.stringify(campaign);
		const accepted = acceptContract(campaign, contract.id);
		expect(accepted.active).toEqual(contract);
		expect(accepted.reputation[contract.opponent]).toBe(-contract.hostility);
		expect(accepted.reputation[contract.employer]).toBe(0);
		expect(accepted.credits).toBe(campaign.credits);
		expect(getContracts(accepted)).toEqual(getContracts(campaign));
		expect(JSON.stringify(campaign)).toBe(before);
		expect(acceptContract(accepted, contract.id)).toBe(accepted);
		expect(acceptContract(accepted, contract.id + '-other')).toBe(accepted);
		expect(travelTo(accepted, 'cinder')).toBe(accepted);
		const restored = roundTrip(accepted);
		expect(restored).toEqual(accepted);
		expect(acceptContract(restored, contract.id)).toBe(restored);
	});

	test('a successful extraction pays and grants favor exactly once, including across reload', function () {
		const { campaign, contract } = frontPosting('demolition');
		const accepted = roundTrip(acceptContract(campaign, contract.id));
		const settled = settleContract(accepted, true);
		expect(settled.active).toBeUndefined();
		expect(settled.reputation[contract.employer]).toBe(contract.favor);
		expect(settled.reputation[contract.opponent]).toBe(-contract.hostility);
		expect(settled.credits).toBe(campaign.credits + contract.reward);
		expect(settled.completed).toBe(1);
		expect(settled.failed).toBe(0);
		expect(settled.lastResult).toMatchObject({ contract, won: true, aborted: false, payout: contract.reward, favor: contract.favor, day: 2 });
		const restored = roundTrip(settled);
		expect(restored).toEqual(settled);
		expect(settleContract(restored, true)).toBe(restored);
		expect(abandonContract(restored)).toBe(restored);
		expect(acceptContract(restored, contract.id)).toBe(restored);
		expect(getContracts(settled).some(function (entry) { return entry.id === contract.id; })).toBe(false);
	});

	test('failure and abandonment preserve the acceptance penalty without paying success rewards', function () {
		for (const abort of [false, true]) {
			const { campaign, contract } = frontPosting('assassination');
			const accepted = acceptContract(campaign, contract.id);
			const failed = abort ? abandonContract(accepted) : settleContract(accepted, false);
			expect(failed.active).toBeUndefined();
			expect(failed.credits).toBe(campaign.credits);
			expect(failed.reputation).toEqual(accepted.reputation);
			expect(failed.completed).toBe(0);
			expect(failed.failed).toBe(1);
			expect(failed.lastResult?.aborted).toBe(abort);
			expect(failed.lastResult?.payout).toBe(0);
			expect(failed.lastResult?.favor).toBe(0);
			expect(roundTrip(failed)).toEqual(failed);
			expect(travelTo(failed, 'borealis').planetId).toBe('borealis');
		}
	});

	test('hostility blocks ordinary work but local dispatch still pays and never changes faction standing', function () {
		const hostile = { ...createCampaign(123), reputation: factionValues(-100), boardReputation: factionValues(-100) };
		const independent = lifelineOffer(hostile);
		if (!independent) throw new Error('Isolated company lost its way back');
		expect(getContracts(hostile).every(function (offer) { return !canAcceptContract(hostile, offer); })).toBe(true);
		const settled = roundTrip(settleContract(acceptContract(hostile, independent.id), true));
		expect(settled.reputation).toEqual(hostile.reputation);
		expect(settled.credits).toBe(hostile.credits + independent.reward);
	});

	test('corrupt storage cannot restore half-paid acceptance or fabricated contract rewards', function () {
		const { campaign, contract: offer } = frontPosting('raid');
		const accepted = acceptContract(campaign, offer.id);
		const contract = accepted.active;
		if (!contract) throw new Error('Acceptance failed');
		const malformed: unknown[] = [
			undefined, [], null, { ...campaign, version: 1 }, { ...campaign, credits: -1 }, { ...campaign, completed: 0.5 },
			{ ...campaign, reputation: { freeholds: 0, combine: 0, accord: 101 } },
			{ ...accepted, reputation: campaign.reputation },
			{ ...accepted, active: { ...contract, reward: contract.reward + 100 } },
			{ ...accepted, active: { ...contract, seed: contract.seed + 1 } },
			{ ...accepted, active: { ...contract, planetId: 'cinder' } },
			{ ...accepted, active: { ...contract, opponent: contract.employer } },
			{ ...accepted, active: { ...contract, briefing: '<script>untrusted contract</script>' } },
			{ ...campaign, lastResult: { contract, won: false, aborted: true, payout: 100, favor: 0, day: 2 } },
		];
		for (const value of malformed) {
			const restored = parseCampaign(JSON.stringify(value) ?? null);
			expect(restored.active).toBeUndefined();
			expect(restored.credits).toBe(STARTING_CREDITS);
			expect(restored.reputation).toEqual({ freeholds: 0, combine: 0, accord: 0, directorate: 0, exchange: 0, covenant: 0 });
			expect(restored.day).toBe(1);
		}
		expect(parseCampaign('{broken').active).toBeUndefined();
		expect(parseCampaign(null).planetId).toBe('meridian');
	});
});

test('an accepted v6 contract is discarded with the rest of the old company', async function () {
	const raw = await Bun.file(new URL('./fixtures/accepted-contract-v6.json', import.meta.url)).text();
	const restored = parseCampaign(raw);
	expect(restored.active).toBeUndefined();
	expect(restored.pilots).toEqual(['player']);
	expect(restored.credits).toBe(STARTING_CREDITS);
});

test('new mission contracts restore and settle their payment exactly once', function () {
	for (const kind of ['raid', 'recovery', 'acquisition'] as const) {
		const { campaign, contract: offer } = frontPosting(kind);
		const accepted = roundTrip(acceptContract(campaign, offer.id));
		expect(accepted.active).toEqual(offer);
		const settled = roundTrip(settleContract(accepted, true));
		expect(settled.credits).toBe(campaign.credits + offer.reward); expect(settled.completed).toBe(1);
		expect(settleContract(settled, true)).toBe(settled);
	}
});

test('hazard pay, forest approaches, field layouts and acquired deadlines stay frozen after acceptance', function () {
	for (const kind of ['defend', 'raid', 'acquisition', 'recovery'] as const) {
		const { campaign, contract } = frontPosting(kind, kind === 'raid');
		expect(contract.fieldLayout).toBe(kind === 'defend' ? 'staged-defense' : 'spread-sites');
		if (kind === 'raid') expect(contract.risk?.hazardPay).toBeGreaterThan(0);
		if (kind === 'acquisition') expect(contract.briefing).toContain('within 8 minutes.');
		if (kind === 'recovery') expect(contract.forestApproach).toBe(true);
		const accepted = acceptContract(campaign, contract.id);
		expect(roundTrip(accepted).active).toEqual(contract);
		for (const active of [{ ...contract, reward: contract.reward + 1 }, { ...contract, briefing: 'Altered deadline' },
			{ ...contract, fieldLayout: undefined }, { ...contract, expiresDay: campaign.day + 99 }]) {
			expect(parseSavedCompany({ ...accepted, active })).toBeUndefined();
		}
	}
});
