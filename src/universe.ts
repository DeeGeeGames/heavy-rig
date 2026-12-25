import type { Biome, Contract, FactionId, PlanetId } from './campaign-types';
import type { FrontWar, Garrison, Relation } from './fronts';
import type { MissionTier } from './reputation';

export type Economy = 'industry' | 'trade' | 'resource' | 'settlement' | 'relay' | 'remote';

export interface PlanetDefinition {
	economy: Economy;
	id: PlanetId;
	name: string;
	description: string;
	biome: Biome;
	color: string;
	x: number;
	y: number;
}
export const FACTION_IDS: readonly FactionId[] = ['freeholds', 'combine', 'accord', 'directorate', 'exchange', 'covenant'];
export const isFactionId = function (value: unknown): value is FactionId { return FACTION_IDS.some(function (id) { return value === id; }); };
export const factionValues = function (value = 0): Record<FactionId, number> {
	return { freeholds: value, combine: value, accord: value, directorate: value, exchange: value, covenant: value };
};
export interface TerritoryInfluence { planetId: PlanetId; factionId: FactionId; value: number }
export type DisruptedReserve = Pick<TerritoryInfluence, 'planetId' | 'factionId'>;
export interface UniverseState {
	influence: readonly TerritoryInfluence[];
	disruptedReserves?: readonly DisruptedReserve[];
	war?: FrontWar;
	boardDay: number;
	boardVersion: 2;
}
export interface TerritoryContext { seed: number; day: number; universe: UniverseState }
export interface SystemIntel {
	owner: FactionId;
	intensity: number;
	trend: 'rising' | 'stable' | 'falling';
	danger: string;
	tiers: readonly MissionTier[];
	resistance?: FactionId;
	participants: readonly FactionId[];
	conflict: boolean;
}
// Campaigns saved before home ports were recorded used these fixed regions.
export const FACTION_CENTERS: Readonly<Record<FactionId, { x: number; y: number }>> = {
	freeholds: { x: 16, y: 25 }, combine: { x: 50, y: 25 }, accord: { x: 50, y: 75 },
	directorate: { x: 84, y: 25 }, exchange: { x: 16, y: 75 }, covenant: { x: 84, y: 75 },
};
const regionalBiomes = ['badlands', 'volcanic', 'tundra', 'forest', 'steppe', 'crystal', 'wetlands'] as const;
const COLORS: Readonly<Record<Biome, string>> = {
	badlands: '#d9ac78', volcanic: '#e77b5d', tundra: '#9bd6e6', wetlands: '#6bc5b6',
	forest: '#94b979', steppe: '#dec36c', crystal: '#c3a0e2',
};
export const mixSeed = function (seed: number, value: number) {
	const mixed = Math.imul(seed ^ value, 0x45d9f3b);
	return (mixed ^ (mixed >>> 16)) >>> 0;
};
export const randomSource = function (seed: number) {
	let value = seed >>> 0;
	return function () { value = (Math.imul(value, 1664525) + 1013904223) >>> 0; return value / 4294967296; };
};
const generateSystems = function (): readonly PlanetDefinition[] {
	const random = randomSource(0x48455659);
	const anchors = new Map<number, PlanetDefinition>([
		[34, { id: 'meridian', name: 'Meridian', description: 'Dust plains and relay yards along the old water routes.', economy: 'settlement', biome: 'badlands', color: COLORS.badlands, x: 15, y: 25 }],
		[36, { id: 'cinder', name: 'Cinder', description: 'Volcanic flats and ore processors at the industrial frontier.', economy: 'industry', biome: 'volcanic', color: COLORS.volcanic, x: 29, y: 25 }],
		[51, { id: 'borealis', name: 'Borealis', description: 'Frozen basins and listening posts above the southern marches.', economy: 'relay', biome: 'tundra', color: COLORS.tundra, x: 22, y: 37 }],
		[69, { id: 'brackwater', name: 'Brackwater', description: 'Levees connect reed islands and pump stations in a tidal delta.', economy: 'settlement', biome: 'wetlands', color: COLORS.wetlands, x: 34, y: 45 }],
		[81, { id: 'elderholt', name: 'Elderholt', description: 'Logging roads run between old-growth stands and isolated timber yards.', economy: 'resource', biome: 'forest', color: COLORS.forest, x: 9, y: 55 }],
		[40, { id: 'galeward', name: 'Galeward', description: 'Turbine rows cross golden grassland broken by dark stone outcrops.', economy: 'trade', biome: 'steppe', color: COLORS.steppe, x: 53, y: 25 }],
		[109, { id: 'iolith', name: 'Iolith', description: 'Survey tracks wind between clusters of violet and milky quartz.', economy: 'resource', biome: 'crystal', color: COLORS.crystal, x: 84, y: 65 }],
	]);
	const names = ['Ashfall', 'Vesper', 'Harrow', 'Solace', 'Redoubt', 'Kestrel', 'Nacre', 'Orison', 'Ember', 'Drift', 'Talus', 'Haven', 'Iskra', 'Viridian', 'Aeon', 'Linden'];
	const suffixes = ['Reach', 'Gate', 'Crossing', 'Deep', 'Station', 'Fall', 'Vale', 'Spire', 'Sound', 'Pass'];
	const economies = ['resource', 'settlement', 'relay', 'industry', 'remote', 'settlement', 'resource', 'industry'] as const;
	const descriptions: Record<Economy, string> = {
		trade: 'Freight exchanges and bonded warehouses on the interstellar trade corridor.',
		resource: 'Processing outposts export minerals and fuel to the nearest industrial belt.',
		industry: 'Assembly halls, component foundries and military repair yards.',
		relay: 'A deep-space communications relay and navigation observatory.',
		remote: 'An isolated refueling outpost at the edge of regular supply.',
		settlement: 'Water reclamation, greenhouses and an agricultural cooperative.',
	};
	const generated: PlanetDefinition[] = [];
	for (let cell = 0; cell < 160; cell++) {
		if (anchors.has(cell)) continue;
		const index = generated.length, column = cell % 16, row = Math.floor(cell / 16);
		const biome = regionalBiomes[Math.floor(random() * regionalBiomes.length)] ?? 'badlands';
		const economy = row === 7 || column === 7 || row === 2 ? 'trade' : economies[Math.floor(random() * economies.length)] ?? 'settlement';
		generated.push({
			id: `system-${index}`, name: `${names[index % names.length]} ${suffixes[Math.floor(index / names.length)]}`,
			description: descriptions[economy], economy, biome, color: COLORS[biome],
			x: 3.5 + column * 6.2 + (random() - .5) * 2.4, y: 5 + row * 10 + (random() - .5) * 4,
		});
	}
	return [...anchors.values(), ...generated];
};
// A shared seeded chart keeps names and surface biomes stable across companies.
// Each company's seed, calendar, and mission influence determine its frontiers.
export const PLANETS = generateSystems();
const planets = new Map(PLANETS.map(function (world) { return [world.id, world]; }));
export const isPlanetId = function (value: unknown): value is PlanetId { return typeof value === 'string' && PLANETS.some(function (world) { return world.id === value; }); };
export const getPlanet = function (id: PlanetId): PlanetDefinition {
	const planet = planets.get(id);
	if (!planet) throw new Error(`Unknown system: ${id}`);
	return planet;
};
// Chart coordinates are percentages. The expanded physical chart spans 150 × 120 light-years.
const distance = function (a: { x: number; y: number }, b: { x: number; y: number }) {
	return Math.hypot((a.x - b.x) * 1.5, (a.y - b.y) * 1.2);
};
export const JUMP_RANGE_LY = 25;
export const JUMP_FARE_PER_LEG = 250;
export const getJumpRoute = function (origin: PlanetId, destination: PlanetId) {
	const from = getPlanet(origin);
	const to = getPlanet(destination);
	const distanceLy = Math.ceil(distance(from, to));
	const legs = Math.ceil(distanceLy / JUMP_RANGE_LY);
	return { distanceLy, fare: legs * JUMP_FARE_PER_LEG };
};
export const FLEET_LY_PER_DAY = 3.2;
export const tripDays = function (origin: PlanetId, destination: PlanetId): number {
	return Math.ceil(getJumpRoute(origin, destination).distanceLy / FLEET_LY_PER_DAY);
};
export const createUniverse = function (): UniverseState { return { influence: [], boardDay: 1, boardVersion: 2 }; };

export const GARRISON_DAYS = 90;
export const FRONT_RANGE_LY = 16;

// One table for border planning, supply reach and the system detail panel.
// Values use the same rounded light-year units as the ship's jump quote.
const routes = new Map(PLANETS.map(function (world) {
	const row = PLANETS.map(function (other, index) {
		const range = distance(world, other);
		return { id: other.id, index, range, distanceLy: Math.ceil(range) };
	}).sort(function (a, b) { return a.range - b.range; });
	return [world.id, row.filter(function (entry) { return entry.distanceLy <= JUMP_RANGE_LY; })];
}));
export const localRoutes = function (id: PlanetId) { return routes.get(id) ?? []; };

export interface FactionHome {
	readonly owner: FactionId;
	readonly planetId: PlanetId;
}

// Keep assaults and spillover away from starter jobs, whoever controls Meridian.
// Other homes need six neighboring supply ports. An interior site works too.
// With this spacing even the last faction has at least three sites on this chart.
const starter = getPlanet('meridian');
const starterRadius = 30;
const homeCandidates = PLANETS.filter(function (port) {
	return distance(port, starter) > starterRadius + FRONT_RANGE_LY
		&& localRoutes(port.id).filter(function (route) { return route.distanceLy <= FRONT_RANGE_LY; }).length >= 7;
});

export const openingHomes = function (seed: number): readonly FactionHome[] {
	const draw = randomSource(mixSeed(seed, 0x484f4d45));
	const sites = [starter];
	let candidates = homeCandidates;
	while (sites.length < FACTION_IDS.length) {
		const site = candidates[Math.floor(draw() * candidates.length)];
		if (!site) throw new Error('No room for another faction home');
		sites.push(site);
		candidates = candidates.filter(function (port) { return distance(site, port) > 2 * FRONT_RANGE_LY; });
	}
	const remaining = [...FACTION_IDS];
	return sites.map(function (site) {
		const [owner] = remaining.splice(Math.floor(draw() * remaining.length), 1);
		if (!owner) throw new Error('No faction for home port');
		return { owner, planetId: site.id };
	});
};

interface Homeland {
	owner: FactionId;
	origin?: PlanetDefinition;
	ports: readonly PlanetDefinition[];
}
const legacyHomelands = FACTION_IDS.map(function (owner) {
	const center = owner === 'freeholds' ? starter : FACTION_CENTERS[owner];
	const radius = owner === 'freeholds' ? starterRadius : 17;
	return { owner, ports: PLANETS.filter(function (world) { return distance(world, center) <= radius; }) };
});

interface Claim { planetId: PlanetId; owner: FactionId; cost: number }

const expandTerritories = function (seed: number, day: number, homelands: readonly Homeland[]): readonly Garrison[] {
	const homePorts = new Set<PlanetId>();
	const random = randomSource(mixSeed(seed, 0x53494d));
	const frontier = new Map<PlanetId, Claim>();
	const owners = new Map<PlanetId, FactionId>();
	// Each power starts its expansion from a different port, up to one
	// jump ahead of its rivals. The first arrival controls the onward routes.
	for (const { owner, ports, origin: home } of homelands) {
		const origin = home ?? ports[Math.floor(random() * ports.length)];
		if (!origin) throw new Error(`No home ports for ${owner}`);
		const delay = random() * JUMP_RANGE_LY;
		for (const port of ports) {
			homePorts.add(port.id);
			frontier.set(port.id, { planetId: port.id, owner, cost: distance(origin, port) + delay });
		}
	}
	while (frontier.size) {
		let first: Claim | undefined;
		for (const claim of frontier.values()) if (!first || claim.cost < first.cost) first = claim;
		if (!first) break;
		frontier.delete(first.planetId);
		owners.set(first.planetId, first.owner);
		for (const route of localRoutes(first.planetId)) {
			if (route.distanceLy > FRONT_RANGE_LY) break;
			if (owners.has(route.id) || homePorts.has(route.id)) continue;
			// Local resistance varies along each supply route, bending the frontier.
			const cost = first.cost + route.distanceLy * (.25 + random() * 1.5);
			if (cost < (frontier.get(route.id)?.cost ?? Infinity)) frontier.set(route.id, { planetId: route.id, owner: first.owner, cost });
		}
	}
	return PLANETS.map(function ({ id }) {
		const owner = owners.get(id);
		if (!owner) throw new Error(`No supply route to ${id}`);
		return { planetId: id, owner, since: day };
	});
};

export const openingTerritories = function (seed: number, day: number, homes = openingHomes(seed)) {
	const homelands = homes.map(function ({ owner, planetId }) {
		const origin = getPlanet(planetId);
		const radius = origin === starter ? starterRadius : FRONT_RANGE_LY;
		const ports = PLANETS.filter(function (world) { return distance(world, origin) <= radius; });
		return { owner, origin, ports };
	});
	return expandTerritories(seed, day, homelands);
};

export const legacyTerritories = function (seed: number) { return expandTerritories(seed, 1, legacyHomelands); };

const initialTerritories = new WeakMap<UniverseState, { seed: number; holdings: readonly Garrison[] }>();
const holdings = function (context: TerritoryContext) {
	if (context.universe.war) return context.universe.war.territories;
	const stored = initialTerritories.get(context.universe);
	if (stored?.seed === context.seed) return stored.holdings;
	const initial = openingTerritories(context.seed, 1);
	initialTerritories.set(context.universe, { seed: context.seed, holdings: initial });
	return initial;
};

// Contours use continuous distance. Bin nearby ports once to keep the cost of
// a redraw independent of the number of distant garrisons on the chart.
const sectors = Array.from({ length: 100 }, function (_, index) {
	const center = { x: (index % 10) * 10 + 5, y: Math.floor(index / 10) * 10 + 5 };
	return PLANETS.flatMap(function (planet, slot) { return distance(center, planet) < 35 ? [{ planet, slot }] : []; });
});
// Mission pressure reaches 20 LY. The garrison bins include every such
// source (plus the corner distance of each sector). Preserve ledger order.
const nearbyPorts = sectors.map(function (sector) { return new Set(sector.map(function ({ planet }) { return planet.id; })); });
const influenceBySector = new WeakMap<readonly TerritoryInfluence[], Map<number, readonly TerritoryInfluence[]>>();
const nearbyInfluence = function (ledger: readonly TerritoryInfluence[], point: { x: number; y: number }) {
	if (ledger.length < 12) return ledger;
	const sector = Math.min(9, Math.floor(point.x / 10)) + 10 * Math.min(9, Math.floor(point.y / 10));
	const ports = nearbyPorts[sector];
	if (!ports) return ledger;
	let indexed = influenceBySector.get(ledger);
	if (!indexed) {
		indexed = new Map();
		influenceBySector.set(ledger, indexed);
	}
	const cached = indexed.get(sector);
	if (cached) return cached;
	const local = ledger.filter(function (entry) { return ports.has(entry.planetId); });
	indexed.set(sector, local);
	return local;
};
const applyPressure = function (scores: Record<FactionId, number>, context: TerritoryContext, point: { x: number; y: number }) {
	const reach = function (planetId: PlanetId, nearestSquared = 400) {
		const planet = getPlanet(planetId);
		const d2 = ((point.x - planet.x) * 1.5) ** 2 + ((point.y - planet.y) * 1.2) ** 2;
		if (d2 >= 400) return 0;
		return Math.exp(-d2 / 100) * (d2 <= nearestSquared ? 1 : nearestSquared / d2);
	};
	const influence = nearbyInfluence(context.universe.influence, point);
	if (influence.length) {
		// Mission influence extends into the border, tapering toward the next
		// garrison. Stacked missions elsewhere cannot reverse a local liberation.
		let nearest = JUMP_RANGE_LY;
		for (const faction of FACTION_IDS) nearest = Math.min(nearest, JUMP_RANGE_LY - scores[faction]);
		for (const entry of influence) scores[entry.factionId] += entry.value * reach(entry.planetId, nearest ** 2);
	}
	for (const report of context.universe.war?.reports ?? []) {
		const age = context.day - report.deadline;
		if (age < 0 || age >= GARRISON_DAYS || !report.pressure) continue;
		const effect = report.pressure * .4 * (1 - age / GARRISON_DAYS) * reach(report.planetId);
		scores[report.attacker] += effect;
		scores[report.defender] -= effect;
	}
	return scores;
};
export const territoryScores = function (context: TerritoryContext, x: number, y: number): Readonly<Record<FactionId, number>> {
	const scores = factionValues(), garrisons = holdings(context);
	const sector = Math.min(9, Math.floor(x / 10)) + 10 * Math.min(9, Math.floor(y / 10));
	for (const { planet, slot } of sectors[sector] ?? []) {
		const owner = garrisons[slot]?.owner;
		if (owner) scores[owner] = Math.max(scores[owner], JUMP_RANGE_LY - distance({ x, y }, planet));
	}
	return applyPressure(scores, context, { x, y });
};
export const getSystemScores = function (context: TerritoryContext, planetId: PlanetId): Readonly<Record<FactionId, number>> {
	const scores = factionValues(), garrisons = holdings(context);
	const point = getPlanet(planetId);
	for (const { range, index } of localRoutes(planetId)) {
		const owner = garrisons[index]?.owner;
		if (owner && scores[owner] === 0) scores[owner] = JUMP_RANGE_LY - range;
	}
	return applyPressure(scores, context, point);
};
export const leadingFaction = function (scores: Readonly<Record<FactionId, number>>) {
	return FACTION_IDS.reduce(function (best, faction) { return scores[faction] > scores[best] ? faction : best; });
};
export const relationBetween = function (relations: readonly Relation[], a: FactionId, b: FactionId) {
	return relations.find(function (pair) { return pair.a === a && pair.b === b || pair.a === b && pair.b === a; });
};
const dangerBands: readonly { floor: number; danger: string; tiers: readonly MissionTier[] }[] = [
	{ floor: 85, danger: 'Major hotspot', tiers: [8, 9, 10] },
	{ floor: 70, danger: 'High conflict', tiers: [7, 8, 9] },
	{ floor: 50, danger: 'Moderate conflict', tiers: [5, 6, 7] },
	{ floor: 30, danger: 'Low conflict', tiers: [4, 5, 6] },
	{ floor: 20, danger: 'Outskirts', tiers: [3, 4] },
	{ floor: 10, danger: 'Outer settlement', tiers: [2, 3] },
];
const interior = { danger: 'Secure interior', tiers: [1, 2] } as const;
export const getSystemIntel = function (context: TerritoryContext, planetId: PlanetId): SystemIntel {
	const { war } = context.universe;
	const scores = getSystemScores(context, planetId);
	const owner = leadingFaction(scores);
	// Portions of the same border mobilize at different rates. Local supply
	// districts span a few neighboring ports, independent of their economies.
	const port = getPlanet(planetId);
	const district = Math.floor(port.x / 16) + 7 * Math.floor(port.y / 20);
	const exposure = .1 + (mixSeed(context.seed, district + 1) % 91) / 100;
	const remnant = war?.resistance.find(function (cell) { return cell.planetId === planetId && cell.faction !== owner; });
	let peak = 0, secondary = 0, opponent: FactionId | undefined, trend: SystemIntel['trend'] = 'stable';
	const danger = function (rival: FactionId, value: number, direction: SystemIntel['trend']) {
		if (value <= 0 || rival === owner) return;
		if (value > peak) {
			secondary = peak;
			peak = value;
			opponent = rival;
			trend = direction;
		} else secondary = Math.max(secondary, value);
	};
	for (const rival of FACTION_IDS) {
		if (rival === owner || scores[rival] <= 0) continue;
		const margin = scores[owner] - scores[rival];
		const relation = war && relationBetween(war.relations, owner, rival);
		const border = Math.max(0, 32 - margin);
		let pressure = 0;
		if (relation && !relation.agreement) pressure = Math.max(0, relation.hostility - 35) * .45 * exposure;
		const direction = relation?.phase === 'buildup' ? 'rising' : relation?.phase === 'decline' ? 'falling' : 'stable';
		const quiet = relation?.phase === 'peace' || relation?.phase === 'recovery';
		danger(rival, quiet ? Math.min(24, border) : border + pressure, direction);
	}
	if (war) {
		// The strongest local front determines attribution. Spillover adds at
		// most eight points; overlapping minor disputes cannot create a major war.
		const hot = function (attacker: FactionId, defender: FactionId, target: PlanetId, heat: number, direction: SystemIntel['trend']) {
			if (owner !== attacker && owner !== defender) return;
			const d = getJumpRoute(planetId, target).distanceLy;
			if (d >= JUMP_RANGE_LY) return;
			const rival = attacker === owner ? defender : attacker;
			const phase = relationBetween(war.relations, owner, rival)?.phase;
			if (phase === 'peace' || phase === 'recovery') return;
			const shield = Math.max(0, scores[owner] - scores[rival] - 10);
			danger(rival, heat - d * 4 - shield, direction);
		};
		for (const order of war.offensives) {
			hot(order.attacker, order.defender, order.planetId, 42 + order.strength * 7, 'rising');
			hot(order.attacker, order.defender, order.source, 27 + order.strength * 5, 'rising');
		}
		for (const report of war.reports) {
			const age = context.day - report.deadline;
			if (age >= 21) break;
			hot(report.attacker, report.defender, report.planetId, 74 - age * 3, 'falling');
		}
	}
	if (remnant) {
		opponent = remnant.faction;
		peak = Math.max(peak, 32 + remnant.strength / 3);
		trend = 'rising';
	}
	const intensity = Math.min(100, Math.round(peak + Math.min(8, secondary * .2)));
	const band = dangerBands.find(function (entry) { return intensity >= entry.floor; }) ?? interior;
	const conflict = Boolean(opponent && intensity >= 30);
	return { owner, conflict, intensity, trend, danger: band.danger, tiers: band.tiers,
		participants: conflict && opponent ? [owner, opponent] : [owner], ...(remnant ? { resistance: remnant.faction } : {}) };
};
export const missionInfluenceDelta = function (impact: number | undefined, won: boolean): number {
	// Rated work ranges from a local skirmish to a critical strike. Authored
	// story objectives carry a fixed six-point swing.
	const win = impact === undefined ? 6 : 2 + Math.round((impact - 10) / 8);
	return won ? win : -Math.floor(win / 2);
};
const localInfluence = function (universe: UniverseState, planetId: PlanetId, factionId: FactionId): number {
	return universe.influence.find(function (entry) { return entry.planetId === planetId && entry.factionId === factionId; })?.value ?? 0;
};
export const applyMissionInfluence = function (universe: UniverseState, planetId: PlanetId, employer: FactionId, opponent: FactionId, won: boolean, impact?: number): UniverseState {
	if (employer === opponent) return universe;
	const delta = missionInfluenceDelta(impact, won);
	const war = universe.war;
	const relation = war && relationBetween(war.relations, employer, opponent);
	const conflict = war && {
		...war,
		relations: war.relations.map(function (pair) {
			if (pair !== relation) return pair;
			const cost = pair.phase === 'war' && won && (impact ?? 0) >= 40 ? 2 * delta : 0;
			return { ...pair, hostility: Math.min(100, pair.hostility + Math.abs(delta)), exhaustion: Math.min(100, pair.exhaustion + cost) };
		}),
		resistance: war.resistance.map(function (cell) {
			if (cell.planetId !== planetId || cell.faction !== employer && cell.faction !== opponent) return cell;
			const change = (cell.faction === employer ? 3 : -3) * delta;
			return { ...cell, strength: Math.max(0, Math.min(100, cell.strength + change)) };
		}),
	};
	const changes = [{ factionId: employer, delta }, { factionId: opponent, delta: -delta }];
	const retained = universe.influence.filter(function (entry) { return entry.planetId !== planetId || !changes.some(function (change) { return change.factionId === entry.factionId; }); });
	return { ...universe, ...(conflict ? { war: conflict } : {}), influence: [...retained, ...changes.map(function (change) {
		const prior = localInfluence(universe, planetId, change.factionId);
		return { planetId, factionId: change.factionId, value: Math.max(-18, Math.min(18, prior + change.delta)) };
	})] };
};
export interface TerritoryResult {
	employerDelta: number;
	opponentDelta: number;
}
export interface FrontChange {
	ownerBefore: FactionId | null;
	ownerAfter: FactionId | null;
	wentQuiet: boolean;
}
export const settleMissionTerritory = function (previous: UniverseState, contract: Contract, won: boolean): { universe: UniverseState; territory: TerritoryResult } {
	const { planetId, employer, opponent } = contract;
	const universe = applyMissionInfluence(previous, planetId, employer, opponent, won, contract.strategy?.impact);
	const delta = function (id: FactionId) { return localInfluence(universe, planetId, id) - localInfluence(previous, planetId, id); };
	return { universe, territory: { employerDelta: delta(employer), opponentDelta: delta(opponent) } };
};
export const dayFrontChange = function (departure: TerritoryContext, returned: TerritoryContext, planetId: PlanetId): FrontChange | undefined {
	const before = getSystemIntel(departure, planetId);
	const after = getSystemIntel(returned, planetId);
	const wentQuiet = before.conflict && !after.conflict;
	return before.owner !== after.owner || wentQuiet
		? { ownerBefore: before.owner ?? null, ownerAfter: after.owner ?? null, wentQuiet } : undefined;
};
