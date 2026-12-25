import type { FactionId, PlanetId } from './campaign-types';
import { DOCTRINES } from './doctrine';
import { involves, openingRelations, politicalMap, support, updateRelations, type Agreement } from './diplomacy';
import { FACTION_CENTERS, FACTION_IDS, FRONT_RANGE_LY, GARRISON_DAYS, getPlanet, getSystemIntel, getSystemScores, isFactionId, isPlanetId, legacyTerritories, localRoutes, mixSeed, openingHomes, openingTerritories, PLANETS, randomSource, relationBetween, leadingFaction, type FactionHome, type TerritoryContext, type UniverseState } from './universe';
export { diplomaticStanding } from './diplomacy';

export interface Offensive {
	readonly attacker: FactionId;
	readonly defender: FactionId;
	readonly source: PlanetId;
	readonly planetId: PlanetId;
	readonly deadline: number;
	readonly strength: number;
	readonly sponsor?: FactionId;
}

export interface FrontReport extends Offensive {
	readonly outcome: 'advanced' | 'repulsed' | 'cut' | 'diverted' | 'reinforced' | 'liberated' | 'suppressed';
	readonly pressure: number;
	readonly ownerBefore: FactionId;
	readonly ownerAfter: FactionId;
}

export interface Garrison {
	readonly planetId: PlanetId;
	readonly owner: FactionId;
	readonly since: number;
}
export interface Relation {
	readonly a: FactionId;
	readonly b: FactionId;
	readonly hostility: number;
	readonly exhaustion: number;
	readonly phase: 'peace' | 'buildup' | 'war' | 'decline' | 'recovery';
	readonly since: number;
	readonly agreement?: Agreement;
}
interface Resistance {
	readonly faction: FactionId;
	readonly planetId: PlanetId;
	readonly strength: number;
}
export interface FrontWar {
	readonly homes?: readonly FactionHome[];
	readonly territories: readonly Garrison[];
	readonly relations: readonly Relation[];
	readonly resistance: readonly Resistance[];
	readonly offensives: readonly Offensive[];
	readonly reports: readonly FrontReport[];
	readonly nextDay: number;
}

// Six alternating turns retain the eighteen-day mobilization cycle. Even a
// landless power or a peaceful one takes its turn, keeping the clock alive.
const interval = 3;
const mobilization = interval * FACTION_IDS.length;
const maxReports = GARRISON_DAYS / interval;
const actor = function (seed: number, date: number) {
	return FACTION_IDS[(seed + Math.floor(date / interval)) % FACTION_IDS.length] ?? 'freeholds';
};
const plan = function (war: FrontWar, attacker: FactionId, deadline: number, random: () => number): Offensive | undefined {
	const doctrine = DOCTRINES[attacker];
	let best: Offensive | undefined;
	let highest = -Infinity;
	for (const pair of war.relations) {
		if (pair.phase !== 'war' || !involves(pair, attacker)) continue;
		const defender = pair.a === attacker ? pair.b : pair.a;
		const allies = support(war.relations, attacker, defender, true);
		const defenses = support(war.relations, defender, attacker, false);
		for (const { planetId, owner } of war.territories) {
			if (owner !== defender || war.offensives.some(function (order) { return order.planetId === planetId; })) continue;
			const base = localRoutes(planetId).find(function (route) { return war.territories[route.index]?.owner === attacker; });
			if (!base || base.distanceLy > FRONT_RANGE_LY) continue;
			const recent = war.reports.find(function (report) { return report.planetId === planetId; });
			const counter = recent?.ownerBefore === attacker && recent.ownerAfter === defender;
			const retaliate = attacker === 'covenant' || attacker === 'freeholds';
			const value = getPlanet(planetId).economy === doctrine.objective ? 12 : 0;
			const history = counter ? (retaliate ? 19 : 9) : recent ? -14 : 0;
			const rank = value + history + 20 * random() + pair.hostility / 5 + 4 * allies.boost - base.distanceLy;
			if (rank <= highest) continue;
			highest = rank;
			const strength = 4 + Math.floor(random() * 4) + allies.boost - defenses.boost
				+ (retaliate && counter ? 1 : 0) - (pair.exhaustion > 75 ? 1 : 0);
			best = { attacker, defender, source: base.id, planetId, deadline, strength: Math.min(8, Math.max(3, strength)),
				...(allies.sponsor ? { sponsor: allies.sponsor } : {}) };
		}
	}
	return best;
};

const openingOrders = function (context: TerritoryContext): FrontWar {
	const homes = openingHomes(context.seed);
	const territories = openingTerritories(context.seed, context.day, homes);
	const random = randomSource(mixSeed(context.seed, context.day));
	const map = politicalMap(territories);
	// A small power caught between several opening wars can have no civilian
	// work at all. Try other mobilizations without changing anyone's holdings.
	for (let attempt = 1; ; attempt++) {
		const relations = openingRelations(map, context.day, random);
		const offensives: Offensive[] = [];
		const war: FrontWar = { homes, territories, relations, offensives, nextDay: context.day + interval, reports: [], resistance: [] };
		for (let deadline = war.nextDay; deadline <= context.day + mobilization; deadline += interval) {
			const order = plan(war, actor(context.seed, deadline), deadline, random);
			if (order) offensives.push(order);
		}
		const start = { ...context, universe: { ...context.universe, war } };
		if (attempt >= 8 || FACTION_IDS.every(function (id) {
			return territories.some(function (base) { return base.owner === id && !getSystemIntel(start, base.planetId).conflict; });
		})) return war;
	}
};

// The troops raised at mobilization stay in the field. Political backing
// follows the current treaties until the assault becomes a historical report.
const liveOrder = function (relations: readonly Relation[], order: Offensive): Offensive {
	const { sponsor } = support(relations, order.attacker, order.defender, true);
	if (sponsor === order.sponsor) return order;
	const { sponsor: _old, ...mobilized } = order;
	return sponsor ? { ...mobilized, sponsor } : mobilized;
};
export const offensives = function (context: TerritoryContext): readonly Offensive[] {
	const { war } = context.universe;
	return war?.offensives.map(function (order) { return liveOrder(war.relations, order); }) ?? [];
};

const controller = function (context: TerritoryContext, id: PlanetId) {
	return leadingFaction(getSystemScores(context, id));
};
const resolveOffensive = function (context: TerritoryContext, order: Offensive): FrontReport {
	const { attacker, defender, planetId, source, strength } = order;
	const scores = getSystemScores(context, planetId);
	const owner = leadingFaction(scores);
	const report = function (outcome: FrontReport['outcome'], pressure: number): FrontReport {
		return { ...order, outcome, pressure, ownerBefore: owner, ownerAfter: outcome === 'advanced' ? attacker : owner };
	};
	if (owner !== attacker && owner !== defender) return report('diverted', 0);
	if (controller(context, source) !== attacker) return report('cut', -2);
	if (owner === attacker) return report('reinforced', 2);
	return scores[defender] - scores[attacker] < strength * 2 ? report('advanced', strength) : report('repulsed', -2);
};

const newCell = function (seed: number, faction: FactionId, war: FrontWar) {
	const home = (war.homes ?? legacyTerritories(seed)).find(function (territory) {
		return territory.owner === faction
			&& !war.resistance.some(function (cell) { return cell.planetId === territory.planetId; });
	});
	if (!home) return;
	return { planetId: home.planetId, faction, strength: faction === 'freeholds' ? 35 : 20 };
};
const uprising = function (war: FrontWar, cell: Resistance, day: number, random: () => number) {
	const { planetId, faction } = cell;
	const base = war.territories.find(function (entry) { return entry.planetId === planetId; });
	if (!base || base.owner === faction) return;
	const { owner } = base;
	const exhausted = war.relations.reduce(function (max, link) {
		return involves(link, owner) ? Math.max(max, link.exhaustion) : max;
	}, 0);
	const home = war.homes?.find(function (site) { return site.owner === owner; });
	const port = getPlanet(planetId), center = home ? getPlanet(home.planetId) : FACTION_CENTERS[owner];
	const isolation = Math.hypot(center.x - port.x, center.y - port.y);
	const entrenched = Math.min(18, (day - base.since) / 8);
	const odds = Math.max(2, cell.strength + isolation * .25 + exhausted * .2 - entrenched - 25);
	const success = 100 * random() < odds;
	const report: FrontReport = {
		planetId, source: planetId, attacker: faction, defender: owner, deadline: day, strength: 4,
		ownerBefore: owner, ownerAfter: success ? faction : owner, outcome: success ? 'liberated' : 'suppressed',
		pressure: success ? 4 : -2,
	};
	return report;
};

const turn = function (context: TerritoryContext, war: FrontWar) {
	const day = war.nextDay, faction = actor(context.seed, day);
	const random = randomSource(mixSeed(context.seed, day));
	const due = war.offensives.find(function (order) { return order.deadline === day; });
	const cell = war.resistance.find(function (entry) { return entry.faction === faction; });
	const report = due ? resolveOffensive(context, liveOrder(war.relations, due)) : cell ? uprising(war, cell, day, random) : undefined;
	// A mission may have flipped the target before the assault arrived. Even
	// a reinforcement or diversion must install its actual owner before planning.
	const territories = war.territories.map(function (base) {
		const target = base.planetId === report?.planetId;
		if (!target && !context.universe.influence.some(function (entry) { return entry.planetId === base.planetId; })) return base;
		const owner = target ? report.ownerAfter : controller(context, base.planetId);
		return owner === base.owner ? base : { ...base, owner, since: day };
	});
	const map = politicalMap(territories);
	const resistance: Resistance[] = [];
	for (const power of FACTION_IDS) {
		if (map.size[power]) continue;
		const prior = war.resistance.find(function (entry) { return entry.faction === power; });
		// A saved cell can predate the current opening map. Reserve its port
		// even when its faction comes later in the turn order.
		const local = prior ?? newCell(context.seed, power, war);
		if (local) resistance.push({ ...local, strength: Math.min(100, local.strength + (faction === power ? 8 : 1)) });
	}
	const relations = updateRelations(war.relations, map, day, report, random);
	const reports = war.reports.filter(function (entry) { return day - entry.deadline < GARRISON_DAYS; });
	if (report) reports.unshift(report);
	const offensives = war.offensives.filter(function (order) {
		return order.deadline > day && map.size[order.attacker] && map.size[order.defender]
			&& relationBetween(relations, order.attacker, order.defender)?.phase === 'war';
	}).map(function (order) { return liveOrder(relations, order); });
	const result = { ...war, territories, resistance, relations, reports, offensives, nextDay: day + interval };
	const next = plan(result, faction, day + mobilization, random);
	if (next) offensives.push(next);
	// Once the occupying administration falls, its local collaborators stop
	// supplying it. Otherwise old suppression could immediately recapture the
	// liberated port without a single counterattack.
	const influence = report?.outcome === 'liberated'
		? context.universe.influence.filter(function (entry) {
			return entry.planetId !== report.planetId || !(entry.factionId === report.defender && entry.value > 0 || entry.factionId === report.attacker && entry.value < 0);
		}) : context.universe.influence;
	return { ...context.universe, war: result, influence };
};

export const advanceFronts = function (context: TerritoryContext, untilDay: number): UniverseState {
	let universe = context.universe;
	let war = universe.war ?? openingOrders(context);
	while (war.nextDay <= untilDay) {
		const next = turn({ seed: context.seed, day: war.nextDay, universe: { ...universe, war } }, war);
		universe = next;
		war = next.war;
	}
	return war === universe.war ? universe : { ...universe, war };
};

const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
};
const within = function (value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
};
const isOrder = function (value: unknown): value is Offensive {
	if (!record(value)) return false;
	const { attacker, defender, source, planetId, deadline, strength, sponsor } = value;
	return isFactionId(attacker) && isFactionId(defender) && attacker !== defender && isPlanetId(source) && isPlanetId(planetId)
		&& within(deadline, 1, Number.MAX_SAFE_INTEGER) && within(strength, 3, 8)
		&& (sponsor === undefined || isFactionId(sponsor) && sponsor !== attacker && sponsor !== defender);
};
const isReport = function (value: unknown): value is FrontReport {
	if (!record(value) || !isOrder(value)) return false;
	const { outcome, pressure, ownerBefore, ownerAfter, attacker, defender } = value;
	if (!isFactionId(ownerBefore) || !isFactionId(ownerAfter)) return false;
	if (value.source === value.planetId) {
		return ownerBefore === defender && (outcome === 'liberated' && pressure === 4 && ownerAfter === attacker
			|| outcome === 'suppressed' && pressure === -2 && ownerAfter === defender);
	}
	if (outcome === 'advanced') return pressure === value.strength && ownerBefore === defender && ownerAfter === attacker;
	return ownerBefore === ownerAfter && (outcome === 'reinforced' && pressure === 2 && ownerBefore === attacker
		|| (outcome === 'repulsed' || outcome === 'cut') && pressure === -2 || outcome === 'diverted' && pressure === 0);
};
const isRelation = function (value: unknown, day: number): value is Relation {
	if (!record(value)) return false;
	const { a, b, hostility, exhaustion, phase, since, agreement } = value;
	if (!isFactionId(a) || !isFactionId(b) || FACTION_IDS.indexOf(a) >= FACTION_IDS.indexOf(b)
		|| !within(since, 1, day) || !within(hostility, 0, 100) || !within(exhaustion, 0, 100)
		|| phase !== 'peace' && phase !== 'buildup' && phase !== 'war' && phase !== 'decline' && phase !== 'recovery') return false;
	if (agreement === undefined) return true;
	if (phase !== 'peace' || !record(agreement) || !within(agreement['until'], day + 1, day + 90)) return false;
	const { kind, enemy, sponsor } = agreement;
	if (kind === 'trade' || kind === 'defense' || kind === 'non-aggression') return enemy === undefined && sponsor === undefined;
	return isFactionId(enemy) && enemy !== a && enemy !== b && (kind === 'coalition' && sponsor === undefined
		|| kind === 'proxy' && (sponsor === a || sponsor === b));
};
export const isFrontWar = function (value: unknown, day: number): value is FrontWar {
	if (!record(value)) return false;
	const { nextDay, homes, territories, relations, resistance, offensives, reports } = value;
	const homePorts = new Map<FactionId, PlanetId>();
	if (homes !== undefined) {
		if (!Array.isArray(homes) || homes.length !== FACTION_IDS.length) return false;
		const ports = new Set<PlanetId>();
		for (const home of homes) {
			if (!record(home) || !isFactionId(home['owner']) || !isPlanetId(home['planetId'])
				|| homePorts.has(home['owner']) || ports.has(home['planetId'])) return false;
			homePorts.set(home['owner'], home['planetId']);
			ports.add(home['planetId']);
		}
	}
	if (!within(nextDay, day + 1, day + interval) || !Array.isArray(territories) || territories.length !== PLANETS.length
		|| !Array.isArray(relations) || relations.length !== FACTION_IDS.length * (FACTION_IDS.length - 1) / 2
		|| !Array.isArray(resistance) || resistance.length >= FACTION_IDS.length) return false;
	const active = new Set<FactionId>();
	for (const [index, entry] of territories.entries()) {
		if (!record(entry) || entry['planetId'] !== PLANETS[index]?.id || !isFactionId(entry['owner']) || !within(entry['since'], 1, day)) return false;
		active.add(entry['owner']);
	}
	const remnants = new Set<FactionId>(), bases = new Set<PlanetId>();
	for (const cell of resistance) {
		if (!record(cell) || !isFactionId(cell['faction']) || active.has(cell['faction']) || remnants.has(cell['faction'])
			|| !isPlanetId(cell['planetId']) || bases.has(cell['planetId']) || !within(cell['strength'], 0, 100)) return false;
		if (homes !== undefined && homePorts.get(cell['faction']) !== cell['planetId']) return false;
		remnants.add(cell['faction']);
		bases.add(cell['planetId']);
	}
	if (remnants.size + active.size !== FACTION_IDS.length) return false;
	const pairs: Relation[] = [];
	for (const pair of relations) {
		if (!isRelation(pair, day) || relationBetween(pairs, pair.a, pair.b)) return false;
		pairs.push(pair);
	}
	for (const pair of pairs) {
		const pact = pair.agreement;
		if (pact && 'enemy' in pact && (relationBetween(pairs, pair.a, pact.enemy)?.agreement || relationBetween(pairs, pair.b, pact.enemy)?.agreement)) return false;
	}
	if (!Array.isArray(offensives) || offensives.length > FACTION_IDS.length || !offensives.every(isOrder)
		|| !Array.isArray(reports) || reports.length > maxReports || !reports.every(isReport)) return false;
	const attacks = new Set<FactionId>(), targets = new Set<PlanetId>();
	let previous = nextDay - interval;
	for (const order of offensives) {
		if (!active.has(order.attacker) || !active.has(order.defender) || order.planetId === order.source
			|| relationBetween(pairs, order.attacker, order.defender)?.phase !== 'war'
			|| attacks.has(order.attacker) || targets.has(order.planetId)
			|| order.deadline <= previous || order.deadline > day + mobilization || (order.deadline - previous) % interval !== 0) return false;
		attacks.add(order.attacker);
		targets.add(order.planetId);
		previous = order.deadline;
	}
	previous = nextDay;
	for (const report of reports) {
		if (report.deadline >= previous || (previous - report.deadline) % interval !== 0 || day - report.deadline >= GARRISON_DAYS) return false;
		previous = report.deadline;
	}
	return true;
};
