import { mixSeed } from './universe';

export type FissureBiome = 'volcanic' | 'badlands' | 'tundra';
export type FissureTreatment = 'fracture' | 'strata' | 'industrial';

// Roll once per field and feature family. Revisiting a contract reproduces
// its art without consuming the map, spawn, or scenery random streams.
const percentile = function (seed: number, salt: number) {
	return mixSeed(mixSeed(seed, salt), seed >>> 16) / 0x100000000 * 100;
};
export const fissureTreatment = function (seed: number, biome: FissureBiome): FissureTreatment {
	const roll = percentile(seed, 0x63ad70e5);
	if (biome === 'volcanic') return roll < 55 ? 'fracture' : roll < 80 ? 'strata' : 'industrial';
	if (biome === 'badlands') return roll < 70 ? 'strata' : 'fracture';
	return roll < 70 ? 'fracture' : 'strata';
};
export const channelTreatment = function (seed: number) {
	return percentile(seed, 0x8bc76391) < 65 ? 'tidal' : 'sluice';
};
export const gullyTreatment = function (seed: number) {
	return percentile(seed, 0x49bc012d) < 55 ? 'relief' : 'wash';
};

const profile = function (stops: readonly (readonly [number, number])[]) {
	return stops.map(function ([across, depth]) { return { across, depth }; });
};
const profiles = {
	fracture: profile([[0, 0], [.07, .055], [.18, .42], [.38, .84], [.47, 1], [.56, .99], [.76, .73], [.93, .10], [1, 0]]),
	strata: profile([[0, 0], [.07, .035], [.13, .33], [.28, .34], [.36, .72], [.44, .91], [.64, .94], [.77, .73], [.82, .47], [.94, .46], [1, 0]]),
	industrial: profile([[0, 0], [.055, 0], [.08, .12], [.17, .82], [.22, .92], [.78, .92], [.83, .82], [.92, .12], [.945, 0], [1, 0]]),
};
export const fissureProfile = function (style: FissureTreatment) { return profiles[style]; };
