import type { Campaign } from './campaign';
import type { Contract, PlanetId } from './campaign-types';
import { FACTION_IDS, getJumpRoute, getPlanet, isPlanetId, mixSeed, PLANETS } from './universe';

export const FIRST_CONTACT = 721;
export const WARNING_DAY = FIRST_CONTACT - 30;
const interval = 21;
const limit = 12;
export interface InfestationSite {
	readonly planetId: PlanetId;
	readonly strength: 1 | 2 | 3;
}
export interface Infestation {
	readonly sites: readonly InfestationSite[];
	readonly clearedDay?: number;
}

export const isContainment = function (contract: Contract) { return contract.id.startsWith('brood:'); };
export const infestationSites = function (campaign: Campaign): readonly InfestationSite[] {
	return campaign.infestation?.sites ?? [];
};
export const nextHatching = function (day: number) {
	return day < FIRST_CONTACT ? FIRST_CONTACT : day + interval - (day - FIRST_CONTACT) % interval;
};
export const isInfestation = function (value: unknown, day: number): value is Infestation {
	if (day < FIRST_CONTACT || !value || typeof value !== 'object' || !('sites' in value) || !Array.isArray(value.sites) || value.sites.length > limit) return false;
	if ('clearedDay' in value) return !value.sites.length && typeof value.clearedDay === 'number' && Number.isSafeInteger(value.clearedDay)
		&& value.clearedDay > FIRST_CONTACT && value.clearedDay <= day;
	const planets = new Set<PlanetId>();
	return value.sites.length > 0 && value.sites.every(function (site: unknown) {
		if (!site || typeof site !== 'object' || !('planetId' in site) || !isPlanetId(site.planetId) || planets.has(site.planetId)
			|| !('strength' in site) || site.strength !== 1 && site.strength !== 2 && site.strength !== 3) return false;
		planets.add(site.planetId);
		return true;
	});
};

const grow = function (site: InfestationSite): InfestationSite {
	return { planetId: site.planetId, strength: site.strength === 1 ? 2 : 3 };
};

const outbreak = function (seed: number): Infestation {
	const rim = PLANETS.filter(function (planet) { return getJumpRoute('meridian', planet.id).distanceLy >= 45; });
	const origin = rim[mixSeed(seed, 729435) % rim.length]?.id ?? 'cinder';
	return { sites: [{ planetId: origin, strength: 2 }] };
};

const hatch = function (seed: number, day: number, { sites }: Infestation): Infestation {
	const occupied = new Set(sites.map(function (site) { return site.planetId; }));
	const next = sites.map(grow);
	const mature = sites.filter(function (site) { return site.strength === 3; });
	const source = mature.length ? mature[mixSeed(seed, day) % mature.length] : undefined;
	if (source && next.length < limit) {
		const nearest = PLANETS.filter(function ({ id }) { return !occupied.has(id); }).sort(function (a, b) {
			return getJumpRoute(source.planetId, a.id).distanceLy - getJumpRoute(source.planetId, b.id).distanceLy;
		})[0];
		if (nearest) next.push({ planetId: nearest.id, strength: 1 });
	}
	return { sites: next };
};

// A saved career already beyond first contact gets an initial nest on loading,
// without retroactively overrunning the map. A cleared sector stays clear.
export const advanceInfestation = function (campaign: Campaign, until: number): Infestation | undefined {
	if (campaign.mode !== 'career' || until < FIRST_CONTACT || !campaign.contractBoards) return;
	let state = campaign.infestation ?? outbreak(campaign.seed);
	if (state.clearedDay) return state;
	for (let day = nextHatching(Math.max(FIRST_CONTACT, campaign.day)); day <= until; day += interval) {
		if (state.sites.length === limit && state.sites.every(function (site) { return site.strength === 3; })) break;
		state = hatch(campaign.seed, day, state);
	}
	return state;
};

export const containmentOffer = function (campaign: Campaign, planetId: PlanetId): Contract | undefined {
	const site = infestationSites(campaign).find(function (entry) { return entry.planetId === planetId; });
	if (!site) return;
	return hunt(campaign, planetId, site.strength);
};

// Repair waits can cross a hatch boundary after the commander has signed.
// Restore the agreed target and rate, even if other nests have since emerged.
export const signedHunt = function (campaign: Campaign, contract: Contract): Contract | undefined {
	const site = infestationSites(campaign).find(function (entry) { return entry.planetId === contract.planetId; });
	const strength = contract.tier === 3 ? 1 : contract.tier === 5 ? 2 : 3;
	return site && site.strength >= strength ? hunt(campaign, contract.planetId, strength) : undefined;
};

const hunt = function (campaign: Campaign, planetId: PlanetId, strength: InfestationSite['strength']): Contract {
	const seed = mixSeed(campaign.seed, PLANETS.findIndex(function (world) { return world.id === planetId; }) + 5791);
	const sponsor = FACTION_IDS[seed % FACTION_IDS.length] ?? 'freeholds';
	// The existing political ledger uses a pair of faction IDs. A civil relief
	// assignment has only its sponsor, no rival, hostility or territorial stake.
	return {
		id: 'brood:' + planetId + ':' + strength, planetId, seed: mixSeed(seed, strength),
		employer: sponsor, opponent: sponsor, hostility: 0, favor: 6, requiredReputation: -100,
		tier: strength === 3 ? 7 : strength === 2 ? 5 : 3, kind: 'assassination',
		title: 'Break the Brood', reward: 2600 + strength * 2100,
		briefing: 'A burrowing swarm has cut the evacuation route on ' + getPlanet(planetId).name + '. Kill the marked matriarch and extract. Drones will rush your squad. Keep moving and leave a clear path back to the pickup zone.',
	};
};

export const resolveContainment = function (campaign: Campaign, contract: Contract, won: boolean): Campaign {
	if (!isContainment(contract) || !campaign.infestation) return campaign;
	const sites = campaign.infestation.sites.flatMap(function (site): InfestationSite[] {
		if (site.planetId !== contract.planetId) return [site];
		if (!won) return [grow(site)];
		return site.strength === 1 ? [] : [{ ...site, strength: site.strength === 3 ? 2 : 1 }];
	});
	return { ...campaign, infestation: sites.length ? { sites } : { sites, clearedDay: campaign.day + 1 } };
};

export const infestationIntel = function (campaign: Campaign, planetId: PlanetId): string {
	const site = infestationSites(campaign).find(function (entry) { return entry.planetId === planetId; });
	if (!site) return '';
	return 'Infestation ' + site.strength + '/3 · Next hatch day ' + nextHatching(campaign.day) + '. Each successful extraction destroys one nest. A failed hunt strengthens the brood.';
};

export const invasionBulletin = function (campaign: Campaign): string {
	if (campaign.mode !== 'career' || campaign.day < WARNING_DAY) return '';
	if (campaign.day < FIRST_CONTACT) return 'Outer survey stations are going silent. The last recording is a chorus of clicks under the bedrock.';
	const first = infestationSites(campaign)[0];
	const count = infestationSites(campaign).length;
	if (first) return 'Brood alert · ' + count + (count === 1 ? ' infested system. Active colony at ' : ' infested systems. Active colony at ') + getPlanet(first.planetId).name + '. Mature colonies spread at the next hatch on day ' + nextHatching(campaign.day) + '.';
	return campaign.infestation?.clearedDay ? 'Brood contained on day ' + campaign.infestation.clearedDay + '. All known nests destroyed.' : '';
};
