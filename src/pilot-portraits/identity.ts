import type { ContactId } from '../mission-contacts';
import type { PilotId } from '../pilots';
import { mixSeed, randomSource } from '../universe';
import { femaleDonors, femaleHairStyles, type FemalePortraitRecipe } from './female';
import { hairColors } from './hair-color';
import { at, donors, type PortraitRecipe } from './model';

export type PortraitId = PilotId | ContactId;

// Preserve the selected recruit faces while contact IDs determine faction outfits.
const faceRegistration = function (id: PortraitId): PortraitId {
	switch (id) {
		case 'abadi': return 'recruit-v2:3435266214:meridian:0';
		case 'ortiz': return 'recruit-v2:981317139:meridian:0';
		case 'quinn': return 'recruit-v2:4118973538:meridian:3';
		default: return id;
	}
};

const hair = [-1, 0, 1, 2, 3, 5, 6, 7] as const;
const facialHair = [-1, 1, 3, 6] as const;

// The registration is already saved. Keep these pools and this draw order stable
// so a returning pilot keeps his face, independently of the recruitment RNG.
export const portraitRecipe = function (id: PortraitId): PortraitRecipe {
	let seed = 0x46414345;
	for (const character of faceRegistration(id)) seed = mixSeed(seed, character.charCodeAt(0));
	const random = randomSource(seed);
	const pick = function <T>(pool: readonly T[]): T {
		return at(pool, Math.floor(random() * pool.length));
	};
	return {
		base: pick(donors), eyes: pick(donors), nose: pick(donors), mouth: pick(donors), hair: pick(hair),
		facial: pick(facialHair), hairColor: pick(hairColors),
	};
};

// An independent seed and stable feature pools preserve the first female
// portraits without changing any of the existing male portrait recipes.
export const femalePortraitRecipe = function (id: PortraitId): FemalePortraitRecipe {
	let seed = 0x46454d31;
	for (const character of faceRegistration(id)) seed = mixSeed(seed, character.charCodeAt(0));
	const random = randomSource(seed);
	const pick = function <T>(pool: readonly T[]): T {
		return at(pool, Math.floor(random() * pool.length));
	};
	return {
		head: pick(femaleDonors), eyes: pick(femaleDonors), nose: pick(femaleDonors),
		mouth: pick(femaleDonors), hair: pick(femaleHairStyles), hairColor: pick(hairColors),
	};
};
