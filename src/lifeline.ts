import type { Contract, PlanetId } from './campaign-types';
import { isContainment } from './infestation';
import { mixSeed, PLANETS } from './universe';

export const isLifeline = function (contract: Contract) { return contract.id.startsWith('lifeline:'); };
export const isMeridianPatrol = function (contract: Contract) { return contract.id.startsWith('mission:security:'); };
export const isLocalDispatch = function (contract: Contract) { return isLifeline(contract) || isMeridianPatrol(contract); };
export const isCivilRelief = function (contract: Contract) { return isLocalDispatch(contract) || isContainment(contract); };

// Local dispatch keeps the same site and terms across retries. Like containment,
// equal ledger entries mean there is no opposing faction. Neither side earns
// standing or influence on this independent civilian job.
export const lifelineContract = function (seed: number, planetId: PlanetId): Contract {
	const site = PLANETS.findIndex(function (planet) { return planet.id === planetId; });
	return {
		id: 'lifeline:' + planetId, planetId, seed: mixSeed(seed, 0x4c494645 + site),
		kind: 'recovery', tier: 1, title: 'Lifeline', reward: 800,
		employer: 'freeholds', opponent: 'freeholds', favor: 0, hostility: 0, requiredReputation: -100,
		briefing: 'A relief convoy lost its route data. Recover the cache and extract. Take out the helicopters or sprint for pickup once the data is secure.',
	};
};

// A new cache each day. This is regular paid work, separate from emergency relief.
export const meridianPatrol = function (seed: number, day: number): Contract {
	return {
		id: 'mission:security:' + day, planetId: 'meridian', seed: mixSeed(seed, 0x504154 + day),
		kind: 'recovery', fieldLayout: 'spread-sites', tier: 1, title: 'Meridian patrol', reward: 1200,
		employer: 'freeholds', opponent: 'freeholds', nonState: 'Smugglers', favor: 0, hostility: 0, requiredReputation: -100,
		briefing: 'Independent security work for new companies until rank 2. Recover a stolen manifest from the smugglers. Hold the marked cache for five uninterrupted seconds, then extract. Fighting is optional.',
	};
};
