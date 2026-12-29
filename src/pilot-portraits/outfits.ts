import type { LocalPilotId } from '../local-pilots';
import { mixSeed } from '../universe';
import type { PortraitId } from './identity';
import { at, height, width } from './model';

// Column order in portrait-outfits.webp. Keep the independent pool stable
// so a returning recruit keeps their clothes across contracts and hires.
const independent = ['coveralls', 'radio', 'henley', 'flight', 'bomber', 'scarf'] as const;
const columns = ['freeholds', 'combine', 'accord', 'directorate', 'exchange', 'covenant', ...independent, 'director'] as const;
type Outfit = typeof columns[number];

const wardrobeSeed = function (id: PortraitId, seed: number) {
	for (const character of id) seed = mixSeed(seed, character.charCodeAt(0));
	return seed;
};

const recruitOutfit = function (id: LocalPilotId) {
	return at(independent, wardrobeSeed(id, 0x47454152) % independent.length);
};

// The same person can speak for another employer or join the player's roster.
export const outfitFor = function (id: PortraitId): Outfit | undefined {
	switch (id) {
		case 'player': return undefined;
		case 'roe': return 'freeholds';
		case 'pike': return 'combine';
		case 'sen': return 'accord';
		case 'kade': return 'directorate';
		case 'pell': return 'exchange';
		case 'sol': return 'covenant';
		case 'voss': return 'director';
		case 'iona': return 'radio';
		case 'sato': return 'coveralls';
		case 'flint': return 'flight';
		case 'talon': return 'henley';
		case 'brace':
		case 'switch': return 'bomber';
		case 'kite':
		case 'glass': return 'scarf';
		default: return recruitOutfit(id);
	}
};

// Atlas row pairs in order. The smaller fit changes only the front panel (−25%).
const fits = ['female', 'female-small', 'male'] as const;
type Fit = typeof fits[number];

export const outfitFitFor = function (id: PortraitId, gender: 'female' | 'male'): Fit {
	if (gender === 'male') return 'male';
	switch (id) {
		case 'roe':
		case 'kade':
		case 'iona':
		case 'glass': return 'female';
		case 'sol':
		case 'sato':
		case 'flint':
		case 'switch': return 'female-small';
		// Use a separate seed so recruits in the same outfit can have different fits.
		default: return wardrobeSeed(id, 0x46495453) % 2 === 0 ? 'female' : 'female-small';
	}
};

// Each fit has two 96 × 80 tiles aligned to the bottom of the portrait.
// The back of the collar sits behind the hair and the front overlaps the neck.
const tileHeight = 80;
const fitHeight = tileHeight * 2;
const headScale = .61;
const readOutfits = async function () {
	const image = new Image();
	image.src = './assets/pilots/portrait-outfits.webp';
	await image.decode();
	if (image.naturalWidth !== width * columns.length || image.naturalHeight !== fitHeight * fits.length) {
		throw new Error('Unexpected dimensions for the portrait outfit atlas');
	}
	return image;
};

let atlas: Promise<HTMLImageElement | undefined> | undefined;
export const loadOutfits = function () {
	atlas ??= readOutfits().catch(function () {
		// Fall back to the original face and retry when a portrait is next requested.
		atlas = undefined;
		return undefined;
	});
	return atlas;
};

export const dressPortrait = function (
	context: CanvasRenderingContext2D, head: HTMLCanvasElement, clothes: HTMLImageElement, outfit: Outfit, fit: Fit,
) {
	const x = columns.indexOf(outfit) * width;
	const y = fits.indexOf(fit) * fitHeight;
	const layer = function (row: number) {
		context.drawImage(clothes, x, row, width, tileHeight, 0, height - tileHeight, width, tileHeight);
	};
	layer(y);
	context.imageSmoothingQuality = 'high';
	context.drawImage(head, (width - width * headScale) / 2, 2, width * headScale, height * headScale);
	layer(y + tileHeight);
};
