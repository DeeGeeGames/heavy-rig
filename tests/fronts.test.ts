import { expect, test } from 'bun:test';
import { acceptContract, createCampaign, enableContractBoards, forecastArrival, getContracts, parseSavedCompany, settleContract } from '../src/campaign';
import { advanceDays, forecastCalendar } from '../src/company';
import { contractOutlook, frontNews } from '../src/front-intel';
import { advanceFronts, offensives } from '../src/fronts';
import { GARRISON_DAYS, getSystemIntel, getSystemScores, type TerritoryContext } from '../src/universe';

test('multi-year campaigns keep the same bounded war through travel, daily play and reloads', function () {
	const start = enableContractBoards(createCampaign(3, 'career'));
	const arrival = forecastArrival(start, 'system-11');
	expect(arrival.universe.war?.reports.length).toBeGreaterThan(0);
	const later = forecastCalendar(start, 365 * 5);
	let daily: TerritoryContext = start;
	while (daily.day < later.day) {
		const day = daily.day + 1;
		daily = { seed: daily.seed, day, universe: advanceFronts(daily, day) };
		if (day === arrival.day) expect(daily.universe.war).toEqual(arrival.universe.war);
	}
	expect(daily.universe.war).toEqual(later.universe.war);
	expect(start.universe.war?.reports).toHaveLength(0);
	const war = later.universe.war;
	if (!war) throw new Error('Missing war state');
	expect(war.offensives).toHaveLength(3);
	expect(war.reports.length).toBeLessThanOrEqual(15);
	expect(war.reports.some(function (report) { return report.ownerBefore !== report.ownerAfter; })).toBe(true);
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(later)));
	if (!saved) throw new Error('Campaign failed to restore');
	expect(advanceFronts(saved, saved.day + 45)).toEqual(advanceFronts(later, later.day + 45));
	for (const invalid of [
		{ ...war, offensives: [...war.offensives.slice(1), war.offensives[1]] },
		{ ...war, reports: [{ ...war.reports[0], pressure: 200 }, ...war.reports.slice(1)] },
		{ ...war, reports: [{ ...war.reports[0], deadline: later.day + 1 }] },
	]) expect(parseSavedCompany({ ...later, universe: { ...later.universe, war: invalid } })).toBeUndefined();
});

test('the same scheduled assault can be stopped at the target or cut off at its supply base', function () {
	for (const [seed, planetId, outcome] of [[3, 'galeward', 'repulsed'], [4, 'system-57', 'cut']] as const) {
		const company = enableContractBoards({ ...createCampaign(seed, 'career'), planetId });
		const order = offensives(company)[0];
		if (!order) throw new Error('Missing opening assault');
		expect(outcome === 'cut' ? order.source : order.planetId).toBe(planetId);
		const job = getContracts(company).find(function (offer) { return offer.employer === order.defender; });
		if (!job) throw new Error('No defensive bid');
		expect(contractOutlook(company, job)).toContain('day ' + order.deadline + ' assault');
		const active = acceptContract(company, job.id);
		const victory = settleContract(active, true);
		const defeat = settleContract(active, false);
		expect(offensives(victory)[0]).toEqual(order);
		const held = advanceDays(victory, order.deadline - victory.day);
		const lost = advanceDays(defeat, order.deadline - defeat.day);
		expect(held.universe.war?.reports[0]?.outcome).toBe(outcome);
		expect(getSystemIntel(held, order.planetId).owner).toBe(order.defender);
		expect(getSystemIntel(lost, order.planetId).owner).toBe(order.attacker);
		expect(frontNews(held, order.deadline - 1)).toHaveLength(1);
		expect(frontNews(held, order.deadline)).toHaveLength(0);
	}
});

test('an occupation changes neighboring scores and then fades independently of company influence', function () {
	const start = enableContractBoards(createCampaign(3, 'career'));
	const order = offensives(start)[0];
	if (!order) throw new Error('Missing assault');
	const universe = advanceFronts(start, order.deadline);
	const before = { ...start, day: order.deadline };
	const after = { ...before, universe };
	expect(getSystemScores(after, order.source)[order.attacker]).toBeGreaterThan(getSystemScores(before, order.source)[order.attacker]);
	const day = order.deadline + GARRISON_DAYS;
	expect(getSystemScores({ ...after, day }, order.planetId)).toEqual(getSystemScores({ ...before, day }, order.planetId));
	expect(universe.influence).toEqual(start.universe.influence);
});
