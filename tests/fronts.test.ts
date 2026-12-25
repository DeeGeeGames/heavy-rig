import { expect, test } from 'bun:test';
import { acceptContract, createCampaign, enableContractBoards, ensureContractBoard, forecastArrival, getContracts, parseSavedCompany, settleContract } from '../src/campaign';
import { advanceDays, forecastCalendar } from '../src/company';
import { contractOutlook, frontNews } from '../src/front-intel';
import { advanceFronts, diplomaticStanding, isFrontWar, offensives } from '../src/fronts';
import { FACTION_IDS, GARRISON_DAYS, applyMissionInfluence, getSystemIntel, getSystemScores, legacyTerritories, localRoutes, type TerritoryContext } from '../src/universe';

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
	if (!war?.homes) throw new Error('Missing faction homes');
	expect(start.universe.war?.homes).toEqual(war.homes);
	expect(war.offensives.length).toBeLessThanOrEqual(FACTION_IDS.length);
	expect(war.relations).toHaveLength(15);
	expect(war.reports.length).toBeLessThanOrEqual(30);
	expect(war.reports.some(function (report) { return report.ownerBefore !== report.ownerAfter; })).toBe(true);
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(later)));
	if (!saved) throw new Error('Campaign failed to restore');
	expect(saved.universe.war?.homes).toEqual(war.homes);
	expect(advanceFronts(saved, saved.day + 45)).toEqual(advanceFronts(later, later.day + 45));
	const [first, second, ...others] = war.homes;
	if (!first || !second) throw new Error('Missing rival home ports');
	for (const invalid of [
		{ ...war, homes: [first, ...others] },
		{ ...war, homes: [first, { ...second, owner: first.owner }, ...others] },
		{ ...war, homes: [first, { ...second, planetId: first.planetId }, ...others] },
		{ ...war, homes: [first, { ...second, planetId: 'unknown' }, ...others] },
		{ ...war, offensives: [...war.offensives, war.offensives[0]] },
		{ ...war, relations: [...war.relations.slice(1), war.relations[1]] },
		{ ...war, territories: [...war.territories.slice(1), war.territories[1]] },
		{ ...war, relations: [{ ...war.relations[0], hostility: 120 }, ...war.relations.slice(1)] },
		{ ...war, reports: [{ ...war.reports[0], pressure: 200 }, ...war.reports.slice(1)] },
		{ ...war, reports: [{ ...war.reports[0], deadline: later.day + 1 }] },
	]) expect(parseSavedCompany({ ...later, universe: { ...later.universe, war: invalid } })).toBeUndefined();
});

test('the same scheduled assault can be stopped at the target or cut off at its supply base', function () {
	const start = createCampaign(2, 'career');
	const order = offensives(start)[0];
	if (!order) throw new Error('Missing opening assault');
	for (const [planetId, outcome] of [[order.planetId, 'repulsed'], [order.source, 'cut']] as const) {
		const company = enableContractBoards({ ...start, planetId, companyReputation: 400_000, credits: 20_000 });
		const job = getContracts(company).find(function (offer) { return offer.employer === order.defender && offer.opponent === order.attacker; });
		if (!job) throw new Error('No defensive bid');
		expect(job.planetId).toBe(planetId);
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

test('after reinforcements withdraw an unchallenged capture holds without company intervention', function () {
	const start = enableContractBoards(createCampaign(3, 'career'));
	const order = offensives(start)[0];
	if (!order) throw new Error('Missing assault');
	const universe = advanceFronts(start, order.deadline);
	const before = { ...start, day: order.deadline };
	const after = { ...before, universe };
	expect(getSystemScores(after, order.source)[order.attacker]).toBeGreaterThan(getSystemScores(before, order.source)[order.attacker]);
	const day = order.deadline + GARRISON_DAYS;
	expect(getSystemScores({ ...after, day }, order.source)[order.attacker]).toEqual(getSystemScores({ ...before, day }, order.source)[order.attacker]);
	expect(getSystemIntel({ ...after, day }, order.planetId).owner).toBe(order.attacker);
	expect(getSystemIntel({ ...before, day }, order.planetId).owner).toBe(order.defender);
	expect(universe.influence).toEqual(start.universe.influence);
});

test('loss of the last port leaves a playable resistance that can be suppressed or win back a foothold', function () {
	const start = createCampaign(0, 'career');
	const war = start.universe.war, order = offensives(start)[0];
	if (!war?.homes || !order) throw new Error('Missing opening assault or home ports');
	// The saved home differs from what today's generator assigns this seed.
	const homes = war.homes.map(function (home) {
		return home.owner === order.defender ? { ...home, planetId: 'system-95' as const } : home;
	});
	const attackerHome = homes.find(function (home) { return home.owner === order.attacker; });
	if (!attackerHome) throw new Error('Missing occupying faction home');
	const territories = war.territories.map(function (base) {
		return base.owner === order.defender && base.planetId !== order.planetId ? { ...base, owner: order.attacker } : base;
	});
	const last = parseSavedCompany({ ...start, universe: { ...start.universe, war: { ...war, homes, territories, offensives: [order] } } });
	if (!last) throw new Error('Unable to reload the last port');
	const occupied = { ...last, day: order.deadline, universe: advanceFronts(last, order.deadline) };
	const occupation = occupied.universe.war;
	const cell = occupation?.resistance[0];
	if (!occupation || !cell) throw new Error('Lost power has no resistance');
	expect(cell.faction).toBe(order.defender);
	expect(cell.planetId).toBe('system-95');
	const displaced = { ...cell, planetId: attackerHome.planetId };
	expect(isFrontWar({ ...occupation, resistance: [displaced] }, occupied.day)).toBe(false);
	expect(offensives(occupied).some(function (plan) { return plan.attacker === cell.faction || plan.defender === cell.faction; })).toBe(false);
	expect(getContracts(occupied, cell.planetId).map(function (job) { return job.employer; })).toContain(cell.faction);
	const branch = function (won: boolean) {
		return applyMissionInfluence(occupied.universe, cell.planetId, cell.faction, order.attacker, won, 35);
	};
	const supported = branch(true), suppressed = branch(false);
	expect(supported.war?.resistance[0]?.strength).toBeGreaterThan(cell.strength);
	expect(suppressed.war?.resistance[0]?.strength).toBeLessThan(cell.strength);
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(occupied)));
	if (!restored) throw new Error('Unable to reload occupied chart');
	const day = restored.day + 90;
	const liberated = advanceFronts(restored, day);
	expect(isFrontWar(liberated.war, day)).toBe(true);
	expect(liberated.war?.reports.some(function (entry) { return entry.attacker === cell.faction && entry.outcome === 'suppressed'; })).toBe(true);
	expect(liberated.war?.reports.some(function (entry) { return entry.attacker === cell.faction && entry.outcome === 'liberated'; })).toBe(true);
	expect(getSystemIntel({ ...restored, day, universe: liberated }, cell.planetId).owner).toBe(cell.faction);
	// Previous wins at neighboring ports must not immediately undo liberation.
	const influence = localRoutes(cell.planetId).slice(1, 3).flatMap(function (port) {
		return [{ planetId: port.id, factionId: order.attacker, value: 18 }, { planetId: port.id, factionId: cell.faction, value: -18 }];
	});
	const surrounded = { ...restored, day, universe: { ...liberated, influence } };
	expect(getSystemIntel(surrounded, cell.planetId).owner).toBe(cell.faction);
});

test('an earlier campaign keeps its resistance base when another power loses its last port', function () {
	const start = createCampaign(106, 'career');
	if (!start.universe.war) throw new Error('Missing starting garrisons');
	const { homes: _homes, ...war } = start.universe.war;
	// A saved Exchange cell at Elderholt already occupies the Accord's
	// first choice on the pre-shuffle map.
	const territories = legacyTerritories(start.seed).map(function (port) {
		if (port.planetId === 'system-80') return { ...port, owner: 'accord' as const };
		return port.owner === 'exchange' || port.owner === 'accord' ? { ...port, owner: 'freeholds' as const } : port;
	});
	const resistance = [{ planetId: 'elderholt', faction: 'exchange', strength: 20 }] as const;
	const influence = [
		{ planetId: 'system-80', factionId: 'freeholds', value: 18 },
		{ planetId: 'system-80', factionId: 'accord', value: -18 },
	] as const;
	const saved = parseSavedCompany({ ...start, universe: { ...start.universe, influence, war: { ...war, territories, resistance, offensives: [] } } });
	if (!saved) throw new Error('Unable to restore the earlier front');
	expect(saved.universe.war?.homes).toBeUndefined();
	const after = forecastCalendar(saved, war.nextDay - saved.day);
	const cells = after.universe.war?.resistance;
	expect(cells?.find(function (cell) { return cell.faction === 'exchange'; })?.planetId).toBe('elderholt');
	expect(cells?.find(function (cell) { return cell.faction === 'accord'; })?.planetId).toBe('system-64');
	expect(cells).toHaveLength(2);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(after)))?.universe).toEqual(after.universe);
});

test('reinforcing a port taken by the player changes its garrison before planning the next assault', function () {
	const start = createCampaign(1, 'career');
	const order = offensives(start)[0];
	if (!order) throw new Error('Missing opening assault');
	const company = ensureContractBoard({ ...start, planetId: order.planetId, companyReputation: 400_000, credits: 40_000 }, order.planetId);
	const job = getContracts(company).find(function (offer) { return offer.employer === order.attacker; });
	if (!job) throw new Error('Missing intervention at the target');
	const won = settleContract(acceptContract(company, job.id), true);
	const after = forecastCalendar(won, order.deadline - won.day);
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(after)));
	if (!restored) throw new Error('Failed to restore reinforced garrison');
	expect(restored.universe.war?.reports[0]?.outcome).toBe('reinforced');
	expect(getSystemIntel(restored, order.planetId).owner).toBe(order.attacker);
	expect(restored.universe.war?.territories.find(function (base) { return base.planetId === order.planetId; })?.owner).toBe(order.attacker);
	expect(offensives(restored).some(function (next) { return next.attacker === order.attacker && next.planetId === order.planetId; })).toBe(false);
});

test('a proxy switching to the defender drops off the live assault and the eventual report', function () {
	const before = forecastCalendar(createCampaign(34_110, 'career'), 12);
	const prior = offensives(before).find(function (plan) { return plan.attacker === 'accord'; });
	if (!prior) throw new Error('Missing Accord assault');
	const target = prior.planetId;
	expect(prior.sponsor).toBe('exchange');
	const after = forecastCalendar(before, 3);
	const order = offensives(after).find(function (plan) { return plan.planetId === target; });
	const job = getContracts(after, target).find(function (offer) { return offer.employer === order?.attacker; });
	if (!order || !job) throw new Error('Expected the Accord assault still to be pending');
	expect(order.sponsor).toBeUndefined();
	expect(offensives(after).find(function (plan) { return plan.attacker === prior.defender && plan.defender === prior.attacker; })?.sponsor).toBe('exchange');
	expect(diplomaticStanding(after.universe, job, true).exchange).toBeLessThan(0);
	const resolved = forecastCalendar(after, order.deadline - after.day);
	expect(resolved.universe.war?.reports[0]?.planetId).toBe(target);
	expect(resolved.universe.war?.reports[0]?.sponsor).toBeUndefined();
});

test('a proxy sponsor reacts to a strategic win once, including across a save and reload', function () {
	const later = forecastCalendar(createCampaign(104, 'career'), 6);
	const order = offensives(later).find(function (plan) { return plan.sponsor === 'exchange'; });
	if (!order) throw new Error('Expected an Exchange-backed offensive');
	const company = ensureContractBoard({ ...later, planetId: order.planetId, companyReputation: 400_000, credits: 20_000 }, order.planetId);
	const job = getContracts(company).find(function (offer) { return offer.employer === order.attacker && offer.opponent === order.defender; });
	if (!job?.strategy) throw new Error('Missing strategic target');
	const routine = { ...job, strategy: { ...job.strategy, impact: 20 } };
	expect(diplomaticStanding(company.universe, routine, true)).toEqual({});
	const predicted = diplomaticStanding(company.universe, job, true);
	expect(predicted).toEqual({ exchange: 3 });
	const settled = settleContract(acceptContract(company, job.id), true);
	expect(settled.lastResult?.diplomaticChanges).toEqual(predicted);
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(settled)));
	if (!saved) throw new Error('Failed to restore proxy contract');
	expect(saved.reputation.exchange).toBe(3);
	expect(settleContract(saved, true)).toBe(saved);
});
