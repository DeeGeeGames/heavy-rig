import type { Biome, Contract, FactionId, PlanetId } from './campaign-types';
import type { FrontWar } from './fronts';

export interface PlanetDefinition {
	id: PlanetId;
	name: string;
	description: string;
	biome: Biome;
	color: string;
	x: number;
	y: number;
}
export const FACTION_IDS: readonly FactionId[] = ['freeholds', 'combine', 'accord'];
export interface TerritoryInfluence { planetId: PlanetId; factionId: FactionId; value: number }
export type DisruptedReserve = Pick<TerritoryInfluence, 'planetId' | 'factionId'>;
export interface UniverseState {
	influence: readonly TerritoryInfluence[];
	disruptedReserves?: readonly DisruptedReserve[];
	war?: FrontWar;
	boardDay: number;
	boardVersion: 1 | 2;
}
export interface TerritoryContext { seed: number; day: number; universe: UniverseState }
export interface SystemIntel {
	owner: FactionId | undefined;
	participants: readonly FactionId[];
	conflict: boolean;
}
export const FACTION_CENTERS: Readonly<Record<FactionId, { x: number; y: number }>> = {
	freeholds: { x: 25, y: 32 }, combine: { x: 74, y: 32 }, accord: { x: 51, y: 76 },
};
const regionalBiomes = ['badlands', 'volcanic', 'tundra'] as const;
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
	const anchors: PlanetDefinition[] = [
		{ id: 'meridian', name: 'Meridian', description: 'Dust plains and relay yards on the contested water routes.', biome: 'badlands', color: COLORS.badlands, x: 40, y: 48 },
		{ id: 'cinder', name: 'Cinder', description: 'Volcanic flats and ore processors at the industrial frontier.', biome: 'volcanic', color: COLORS.volcanic, x: 61, y: 48 },
		{ id: 'borealis', name: 'Borealis', description: 'Frozen basins and listening posts above the southern marches.', biome: 'tundra', color: COLORS.tundra, x: 50, y: 62 },
	];
	const names = ['Ashfall', 'Vesper', 'Harrow', 'Solace', 'Redoubt', 'Kestrel', 'Nacre', 'Orison', 'Ember', 'Drift', 'Talus', 'Haven'];
	const suffixes = ['Reach', 'Gate', 'Crossing', 'Deep', 'Station', 'Fall'];
	const generated = Array.from({ length: 72 }, function (_, index): PlanetDefinition {
		const biome = regionalBiomes[Math.floor(random() * regionalBiomes.length)] ?? 'badlands';
		return {
			id: `system-${index}`, name: `${names[index % names.length]} ${suffixes[Math.floor(index / names.length)]}`,
			description: biome === 'badlands' ? 'Dry settlement belts, aquifers, and overland supply routes.' : biome === 'volcanic' ? 'Ore seams, foundry settlements, and exposed processing plants.' : 'Ice fields, isolated outposts, and long-range relay installations.',
			biome, color: COLORS[biome], x: 5 + index % 12 * 8 + random() * 4, y: 8 + Math.floor(index / 12) * 15 + random() * 6,
		};
	}).filter(function (world) { return !anchors.some(function (anchor) { return Math.hypot(anchor.x - world.x, anchor.y - world.y) < 6; }); });
	// Existing chart positions and indices feed saved contracts and their terrain seeds.
	return [...anchors, ...generated,
		{ id: 'brackwater', name: 'Brackwater', description: 'Levees connect reed islands and pump stations in a tidal delta.', biome: 'wetlands', color: COLORS.wetlands, x: 36, y: 62 },
		{ id: 'elderholt', name: 'Elderholt', description: 'Logging roads run between old-growth stands and isolated timber yards.', biome: 'forest', color: COLORS.forest, x: 18, y: 62 },
		{ id: 'galeward', name: 'Galeward', description: 'Turbine rows cross golden grassland broken by dark stone outcrops.', biome: 'steppe', color: COLORS.steppe, x: 51, y: 20 },
		{ id: 'iolith', name: 'Iolith', description: 'Survey tracks wind between clusters of violet and milky quartz.', biome: 'crystal', color: COLORS.crystal, x: 82, y: 64 },
	];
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
export const JUMP_RANGE_LY = 25;
export const JUMP_FARE_PER_LEG = 250;
export const getJumpRoute = function (origin: PlanetId, destination: PlanetId) {
	const from = getPlanet(origin);
	const to = getPlanet(destination);
	const distanceLy = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y));
	const legs = Math.ceil(distanceLy / JUMP_RANGE_LY);
	return { distanceLy, fare: legs * JUMP_FARE_PER_LEG };
};
export const FLEET_LY_PER_DAY = 3.2;
export const tripDays = function (origin: PlanetId, destination: PlanetId): number {
	return Math.ceil(getJumpRoute(origin, destination).distanceLy / FLEET_LY_PER_DAY);
};
export const createUniverse = function (): UniverseState { return { influence: [], boardDay: 1, boardVersion: 2 }; };

export const GARRISON_DAYS = 90;
export const territoryScores = function (context: TerritoryContext, x: number, y: number): Readonly<Record<FactionId, number>> {
	const phase = context.seed / 0xffffffff * Math.PI * 2;
	const warpedX = x + 2.5 * Math.sin(y * .21 + phase) + 1.2 * Math.sin(y * .61 - x * .13);
	const warpedY = y + 2.5 * Math.sin(x * .19 - phase) + 1.2 * Math.cos(x * .54 + y * .16);
	// Keep the company's lasting local influence separate from the garrisons
	// that withdraw over three months. Both reach across nearby borders.
	const local = { freeholds: 0, combine: 0, accord: 0 };
	const garrisons = { freeholds: 0, combine: 0, accord: 0 };
	const reach = function (id: PlanetId) {
		const world = getPlanet(id);
		return Math.exp(-((x - world.x) ** 2 + (y - world.y) ** 2) / 100);
	};
	for (const entry of context.universe.influence) local[entry.factionId] += entry.value * reach(entry.planetId);
	for (const report of context.universe.war?.reports ?? []) {
		const age = context.day - report.deadline;
		if (age < 0 || age >= GARRISON_DAYS || !report.pressure) continue;
		const effect = report.pressure * (1 - age / GARRISON_DAYS) * reach(report.planetId);
		garrisons[report.attacker] += effect;
		garrisons[report.defender] -= effect;
	}
	const score = function (id: FactionId, index: number) {
		const center = FACTION_CENTERS[id];
		return 35 - Math.hypot(warpedX - center.x, warpedY - center.y)
			+ 3 * Math.sin((context.day - 1) / 12 + phase + index * 2.1)
			+ Math.max(-18, Math.min(18, local[id]))
			+ Math.max(-10, Math.min(10, garrisons[id]));
	};
	return { freeholds: score('freeholds', 0), combine: score('combine', 1), accord: score('accord', 2) };
};
export const getSystemScores = function (context: TerritoryContext, planetId: PlanetId) {
	const world = getPlanet(planetId);
	return territoryScores(context, world.x, world.y);
};
export const systemIntelFromScores = function (scores: Readonly<Record<FactionId, number>>): SystemIntel {
	const ranked = [...FACTION_IDS].sort(function (a, b) { return scores[b] - scores[a]; });
	const first = ranked[0] ?? 'freeholds'; const second = ranked[1] ?? 'combine';
	const owner = scores[first] >= 0 ? first : undefined;
	const conflict = scores[second] > -9 && scores[first] - scores[second] < 18;
	return { owner, conflict, participants: conflict ? [first, second] : owner ? [owner] : [] };
};
export const getSystemIntel = function (context: TerritoryContext, planetId: PlanetId): SystemIntel {
	return systemIntelFromScores(getSystemScores(context, planetId));
};
export const missionInfluenceDelta = function (impact: number | undefined, won: boolean): number {
	// A rated win moves 2–7 points on each side of a front. Older contracts keep their six-point win.
	const win = impact === undefined ? 6 : 2 + Math.round((impact - 10) / 8);
	return won ? win : -Math.floor(win / 2);
};
const localInfluence = function (universe: UniverseState, planetId: PlanetId, factionId: FactionId): number {
	return universe.influence.find(function (entry) { return entry.planetId === planetId && entry.factionId === factionId; })?.value ?? 0;
};
export const applyMissionInfluence = function (universe: UniverseState, planetId: PlanetId, employer: FactionId, opponent: FactionId, won: boolean, impact?: number): UniverseState {
	const delta = missionInfluenceDelta(impact, won);
	const changes = [{ factionId: employer, delta }, { factionId: opponent, delta: -delta }];
	const retained = universe.influence.filter(function (entry) { return entry.planetId !== planetId || !changes.some(function (change) { return change.factionId === entry.factionId; }); });
	return { ...universe, influence: [...retained, ...changes.map(function (change) {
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
