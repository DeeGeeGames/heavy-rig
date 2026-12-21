import type { Contract, PlanetId } from './campaign-types';
import { isContainment } from './infestation';
import { mixSeed, PLANETS } from './universe';

export const isLifeline = function (contract: Contract) { return contract.id.startsWith('lifeline:'); };
export const isCivilRelief = function (contract: Contract) { return isLifeline(contract) || isContainment(contract); };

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
