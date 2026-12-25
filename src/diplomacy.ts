import type { Contract, FactionId } from './campaign-types';
import { DOCTRINES } from './doctrine';
import type { FrontReport, Garrison, Relation } from './fronts';
import { FACTION_IDS, FRONT_RANGE_LY, factionValues, localRoutes, relationBetween, type UniverseState } from './universe';

export type Agreement = {
	readonly until: number;
} & ({ readonly kind: 'trade' | 'non-aggression' | 'defense' }
	| { readonly kind: 'coalition'; readonly enemy: FactionId }
	| { readonly kind: 'proxy'; readonly enemy: FactionId; readonly sponsor: FactionId });

export const involves = function (pair: Relation, id: FactionId) { return pair.a === id || pair.b === id; };
const other = function (pair: Relation, id: FactionId) { return pair.a === id ? pair.b : pair.a; };

export const politicalMap = function (territories: readonly Garrison[]) {
	const size = factionValues(), neighbors = new Map<FactionId, Set<FactionId>>();
	for (const id of FACTION_IDS) neighbors.set(id, new Set());
	for (const { owner, planetId } of territories) {
		size[owner]++;
		const adjacent = neighbors.get(owner);
		for (const route of localRoutes(planetId)) {
			const rival = territories[route.index]?.owner;
			if (route.distanceLy <= FRONT_RANGE_LY && rival && rival !== owner) adjacent?.add(rival);
		}
	}
	return { size, neighbors };
};

type PoliticalMap = ReturnType<typeof politicalMap>;
export const openingRelations = function (map: PoliticalMap, day: number, random: () => number): readonly Relation[] {
	const pairs = FACTION_IDS.flatMap(function (a, index) {
		return FACTION_IDS.slice(index + 1).map(function (b) {
			return { a, b, tension: map.neighbors.get(a)?.has(b) ? random() + (DOCTRINES[a].ambition + DOCTRINES[b].ambition) * .02 : -1 };
		});
	});
	const hottest = [...pairs].sort(function (a, b) { return b.tension - a.tension; }).slice(0, 3);
	return pairs.map(function (pair) {
		const active = hottest.includes(pair);
		return { a: pair.a, b: pair.b, hostility: active ? 72 + Math.floor(26 * random()) : Math.floor(40 * random()),
			exhaustion: active ? Math.floor(random() * 40) : 0, phase: active ? 'war' : 'peace', since: day };
	});
};

const negotiate = function (pair: Relation, relations: readonly Relation[], map: PoliticalMap, day: number, random: () => number): Agreement | undefined {
	const { a, b } = pair;
	const until = day + 30 + 3 * Math.floor(random() * 21);
	const threatened = function (id: FactionId, enemy: FactionId) {
		return relationBetween(relations, id, enemy)?.phase === 'war' || (map.size[enemy] >= 36 && map.neighbors.get(id)?.has(enemy));
	};
	// Neither member can take the field against an existing treaty partner.
	const common = FACTION_IDS.find(function (enemy) {
		if (enemy === a || enemy === b || !map.size[enemy]) return false;
		return threatened(a, enemy) && threatened(b, enemy)
			&& !relationBetween(relations, a, enemy)?.agreement && !relationBetween(relations, b, enemy)?.agreement;
	});
	if (common && (map.size[common] >= 36 || random() < .5)) return { kind: 'coalition', enemy: common, until };
	const sponsor = a === 'exchange' || b !== 'exchange' && map.size[a] > map.size[b] ? a : b;
	const proxy = other(pair, sponsor);
	const war = relations.find(function (link) { return link.phase === 'war' && involves(link, proxy); });
	if (war && random() < (sponsor === 'exchange' ? .8 : .28)) {
		const enemy = other(war, proxy);
		if (!relationBetween(relations, enemy, sponsor)?.agreement) return { kind: 'proxy', enemy, sponsor, until };
	}
	if (common || war) return { kind: 'defense', until };
	const commercial = involves(pair, 'exchange') || involves(pair, 'combine');
	return { kind: random() < (commercial ? .75 : .4) ? 'trade' : 'non-aggression', until };
};

const hasConflict = function (relations: readonly Relation[], pair: Relation) {
	return relations.some(function (link) {
		const deal = link.agreement;
		return deal && 'enemy' in deal && involves(pair, deal.enemy) && involves(link, other(pair, deal.enemy));
	});
};

export const updateRelations = function (relations: readonly Relation[], map: PoliticalMap, day: number, report: FrontReport | undefined, random: () => number) {
	const wars = relations.filter(function (link) { return link.phase === 'war'; }).length;
	const next = [...relations];
	for (const [i, pair] of relations.entries()) {
		const { a, b } = pair;
		let { phase, hostility, exhaustion, agreement } = pair;
		const neighbors = map.neighbors.get(a)?.has(b);
		const battle = report && involves(pair, report.attacker) && involves(pair, report.defender);
		const incident = random() < .022;
		if (agreement && (day >= agreement.until || incident || !map.size[a] || !map.size[b]
			|| 'enemy' in agreement && !map.size[agreement.enemy])) agreement = undefined;
		if (agreement && 'enemy' in agreement) {
			const enemy = agreement.enemy;
			if (map.size[enemy] < 36 && !relations.some(function (link) {
				return link.phase === 'war' && involves(link, enemy) && involves(pair, other(link, enemy));
			})) agreement = undefined;
		}
		const ambition = DOCTRINES[a].ambition + DOCTRINES[b].ambition;
		if (phase === 'war') {
			hostility += battle ? 9 : random() < .55 ? 2 : -2;
			exhaustion += 2 + Math.floor(random() * 3) + Math.floor(wars / 3) + (battle ? 7 : 0);
			if (!neighbors || exhaustion >= 100 || hostility < 45) phase = 'decline';
		} else if (phase === 'decline') {
			hostility -= 12 + Math.floor(9 * random());
			if (hostility <= 15) { phase = 'recovery'; exhaustion = Math.max(exhaustion, 68); }
		} else if (phase === 'recovery') {
			hostility = Math.max(0, hostility - 2);
			exhaustion -= 5 + Math.floor(5 * random());
			if (exhaustion <= 0) phase = 'peace';
		} else if (phase === 'buildup') {
			hostility += 4 + Math.floor(random() * 6);
			if (!neighbors) phase = 'decline';
			else if (hostility >= 75) phase = 'war';
		} else if (agreement) {
			hostility -= 3;
		} else {
			const commitment = hasConflict(next, pair);
			const agitation = (incident ? 24 : 0) + (battle ? 12 : 0) + (commitment ? 8 : 0);
			hostility += agitation + (neighbors ? Math.round(random() * 5 + ambition * .4 - wars * .85) : -2);
			if (neighbors && hostility >= 44) phase = 'buildup';
			else if (!commitment && map.size[a] && map.size[b] && hostility <= 32 && random() < .06) {
				// Resolve negotiations sequentially, so a deal signed earlier this
				// turn cannot also become the target of a new offensive coalition.
				agreement = negotiate(pair, next, map, day, random);
			}
		}
		next[i] = { a, b, phase, hostility: Math.min(100, Math.max(0, hostility)), exhaustion: Math.min(100, Math.max(0, exhaustion)),
			since: phase === pair.phase ? pair.since : day, ...(agreement ? { agreement } : {}) };
	}
	return next;
};

export const support = function (relations: readonly Relation[], faction: FactionId, enemy: FactionId, attacking: boolean) {
	let boost = 0;
	let sponsor: FactionId | undefined;
	for (const pair of relations) {
		const deal = pair.agreement;
		if (!deal || !involves(pair, faction)) continue;
		if (deal.kind === 'defense' && !attacking && !relationBetween(relations, other(pair, faction), enemy)?.agreement) boost++;
		if (deal.kind === 'coalition' && deal.enemy === enemy) boost++;
		if (deal.kind === 'proxy' && deal.sponsor !== faction && deal.enemy === enemy) { boost++; sponsor = deal.sponsor; }
	}
	return { boost: Math.min(2, boost), ...(sponsor ? { sponsor } : {}) };
};

export const diplomaticStanding = function (universe: UniverseState, contract: Contract, won: boolean) {
	const changes: Partial<Record<FactionId, number>> = {};
	const impact = contract.strategy?.impact ?? 0;
	if (!universe.war || contract.nonState || impact < 25) return changes;
	for (const third of FACTION_IDS) {
		if (third === contract.employer || third === contract.opponent) continue;
		const stake = function (ally: FactionId, rival: FactionId) {
			const pact = relationBetween(universe.war?.relations ?? [], third, ally)?.agreement;
			if (!pact || pact.kind === 'non-aggression') return 0;
			if (pact.kind === 'trade') return impact >= 40 ? 1 : 0;
			if (pact.kind === 'defense') return impact >= 40 ? 2 : 1;
			if (!('enemy' in pact) || pact.enemy !== rival) return 0;
			if (pact.kind === 'proxy' && pact.sponsor !== third) return 0;
			return impact >= 40 ? 3 : 1;
		};
		const net = stake(contract.employer, contract.opponent) - stake(contract.opponent, contract.employer);
		const delta = won ? net : -Math.trunc(net / 2);
		if (delta) changes[third] = delta;
	}
	return changes;
};
