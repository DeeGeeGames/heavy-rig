import type { FactionId, PlanetId } from './campaign-types';
import { FACTION_IDS, GARRISON_DAYS, getJumpRoute, getSystemIntel, getSystemScores, isPlanetId, mixSeed, PLANETS, randomSource, systemIntelFromScores, type TerritoryContext, type UniverseState } from './universe';

export interface Offensive {
	readonly attacker: FactionId;
	readonly defender: FactionId;
	readonly source: PlanetId;
	readonly planetId: PlanetId;
	readonly deadline: number;
	readonly strength: number;
}

export interface FrontReport extends Offensive {
	readonly outcome: 'advanced' | 'repulsed' | 'cut' | 'diverted' | 'reinforced';
	readonly pressure: number;
	readonly ownerBefore: FactionId | null;
	readonly ownerAfter: FactionId | null;
}

export interface FrontWar {
	readonly offensives: readonly Offensive[];
	readonly reports: readonly FrontReport[];
}

// Factions commit in rotation. Once announced, each operation has a fixed
// objective and supply base, even if they change hands while the fleet travels.
const interval = 6;
const mobilization = interval * FACTION_IDS.length;
const initialLead = 12;
const maxReports = Math.ceil(GARRISON_DAYS / interval);

const planOffensive = function (context: TerritoryContext, attacker: FactionId, deadline: number, others: readonly Offensive[]): Offensive | undefined {
	const random = randomSource(mixSeed(mixSeed(context.seed, deadline), FACTION_IDS.indexOf(attacker) + 1));
	const worlds = PLANETS.map(function ({ id }) {
		const scores = getSystemScores(context, id);
		return { id, scores, ...systemIntelFromScores(scores) };
	});
	const bases = worlds.filter(function (world) { return world.owner === attacker; });
	if (!bases.length) return;
	let best: Offensive | undefined;
	let bestScore = -Infinity;
	for (const { id, owner, participants, conflict, scores } of worlds) {
		if (!owner || owner === attacker || others.some(function (plan) { return plan.planetId === id; })) continue;
		let source: PlanetId | undefined;
		let distance = Infinity;
		for (const base of bases) {
			const range = getJumpRoute(base.id, id).distanceLy;
			if (range >= distance) continue;
			source = base.id;
			distance = range;
		}
		if (!source) continue;
		const recent = context.universe.war?.reports.find(function (report) { return report.planetId === id; });
		const counterattack = recent?.ownerBefore === attacker && recent.ownerAfter === owner;
		// Favor reachable contested worlds and counterattacks. Freshly repulsed
		// armies regroup elsewhere rather than revisiting the same two planets.
		const priority = conflict && participants.includes(attacker) ? 50 : 0;
		const regroup = !recent ? 0 : counterattack ? 7 : -16;
		const rank = priority + regroup + 22 * random() - distance * .4 - (scores[owner] - scores[attacker]) * .55;
		if (rank <= bestScore) continue;
		bestScore = rank;
		best = { attacker, defender: owner, source, planetId: id, deadline, strength: 4 + Math.floor(random() * 3) };
	}
	return best;
};

const openingOrders = function (context: TerritoryContext): FrontWar {
	const orders: Offensive[] = [];
	const offset = mixSeed(context.seed, context.day) % FACTION_IDS.length;
	for (let index = 0; index < FACTION_IDS.length; index++) {
		const faction = FACTION_IDS[(offset + index) % FACTION_IDS.length];
		if (!faction) continue;
		const plan = planOffensive(context, faction, context.day + initialLead + index * interval, orders);
		if (plan) orders.push(plan);
	}
	return { offensives: orders, reports: [] };
};

export const offensives = function (context: TerritoryContext): readonly Offensive[] {
	return context.universe.war?.offensives ?? [];
};

const resolveOffensive = function (context: TerritoryContext, order: Offensive): Pick<FrontReport, 'outcome' | 'pressure'> {
	const { attacker, defender, planetId, source, strength } = order;
	const scores = getSystemScores(context, planetId);
	const { owner } = systemIntelFromScores(scores);
	if (owner && owner !== attacker && owner !== defender) return { outcome: 'diverted', pressure: 0 };
	if (getSystemIntel(context, source).owner !== attacker) return { outcome: 'cut', pressure: -2 };
	if (owner === attacker) return { outcome: 'reinforced', pressure: 2 };
	// Each side feels the shift. A 5-point advance can overcome a lead
	// of up to 10. A strong defense forces the attackers into retreat.
	return scores[defender] - scores[attacker] < strength * 2
		? { outcome: 'advanced', pressure: strength }
		: { outcome: 'repulsed', pressure: -2 };
};

export const advanceFronts = function (context: TerritoryContext, untilDay: number): UniverseState {
	let war = context.universe.war ?? openingOrders(context);
	let due = war.offensives[0];
	// Jump directly to the next deadline, so travel and engineering forecasts
	// have the same effects as passing one day at a time.
	while (due && due.deadline <= untilDay) {
		const day = due.deadline;
		const atDeadline = { seed: context.seed, day, universe: { ...context.universe, war } };
		const ownerBefore = getSystemIntel(atDeadline, due.planetId).owner ?? null;
		const result = resolveOffensive(atDeadline, due);
		const report = { ...due, ...result, ownerBefore, ownerAfter: ownerBefore };
		const reports = [report, ...war.reports.filter(function (entry) { return day - entry.deadline < GARRISON_DAYS; })];
		const remaining = war.offensives.slice(1);
		const after = { ...atDeadline, universe: { ...atDeadline.universe, war: { offensives: remaining, reports } } };
		report.ownerAfter = getSystemIntel(after, due.planetId).owner ?? null;
		const next = planOffensive(after, due.attacker, day + mobilization, remaining);
		war = { offensives: next ? [...remaining, next] : remaining, reports };
		due = war.offensives[0];
	}
	return war === context.universe.war ? context.universe : { ...context.universe, war };
};

const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
};
const faction = function (value: unknown): value is FactionId {
	return FACTION_IDS.some(function (id) { return id === value; });
};
const isOffensive = function (value: unknown): value is Offensive {
	return record(value) && faction(value['attacker']) && faction(value['defender']) && value['attacker'] !== value['defender']
		&& isPlanetId(value['source']) && isPlanetId(value['planetId']) && value['source'] !== value['planetId']
		&& typeof value['deadline'] === 'number' && Number.isSafeInteger(value['deadline']) && value['deadline'] > 0
		&& typeof value['strength'] === 'number' && Number.isInteger(value['strength']) && value['strength'] >= 4 && value['strength'] <= 6;
};
const isReport = function (value: unknown): value is FrontReport {
	if (!record(value) || !isOffensive(value)) return false;
	const { outcome, pressure, ownerBefore, ownerAfter } = value;
	return (ownerBefore === null || faction(ownerBefore)) && (ownerAfter === null || faction(ownerAfter))
		&& (outcome === 'advanced' && pressure === value.strength || outcome === 'reinforced' && pressure === 2
			|| (outcome === 'repulsed' || outcome === 'cut') && pressure === -2 || outcome === 'diverted' && pressure === 0);
};
export const isFrontWar = function (value: unknown, day: number): value is FrontWar {
	if (!record(value)) return false;
	const { offensives, reports } = value;
	if (!Array.isArray(offensives) || !offensives.length || offensives.length > FACTION_IDS.length || !offensives.every(isOffensive)
		|| !Array.isArray(reports) || reports.length > maxReports || !reports.every(isReport)) return false;
	const attacks = new Set<FactionId>(), targets = new Set<PlanetId>();
	const first = offensives[0];
	if (!first || first.deadline <= day || first.deadline > day + initialLead + mobilization - interval) return false;
	let previous = first.deadline - interval;
	for (const plan of offensives) {
		if (attacks.has(plan.attacker) || targets.has(plan.planetId)
			|| plan.deadline <= previous || plan.deadline >= first.deadline + mobilization
			|| (plan.deadline - previous) % interval !== 0 || plan.deadline > day + initialLead + mobilization - interval) return false;
		attacks.add(plan.attacker);
		targets.add(plan.planetId);
		previous = plan.deadline;
	}
	previous = first.deadline;
	for (const report of reports) {
		if (report.deadline > day || report.deadline >= previous || (previous - report.deadline) % interval !== 0
			|| day - report.deadline >= GARRISON_DAYS + mobilization) return false;
		previous = report.deadline;
	}
	return true;
};
