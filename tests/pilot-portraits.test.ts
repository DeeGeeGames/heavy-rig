import { expect, test } from 'bun:test';
import { composePortrait } from '../src/pilot-portraits/compose';
import { femalePortraitRecipe, portraitRecipe } from '../src/pilot-portraits/identity';
import { at, height, width, type Layers, type RGB } from '../src/pilot-portraits/model';
import { outfitFitFor, outfitFor } from '../src/pilot-portraits/outfits';
import { cachedPortrait, helmetPortrait } from '../src/pilot-portraits/portrait';
import { getPilot } from '../src/pilots';

test('existing recruit registrations keep their civilian and mercenary outfits', function () {
	expect(outfitFor('recruit-v2:0:meridian:0')).toBe('flight');
	expect(outfitFor('recruit-v2:0:meridian:1')).toBe('coveralls');
	expect(outfitFor('recruit-v2:1:meridian:2')).toBe('radio');
	expect(outfitFor('recruit-v2:42:meridian:0')).toBe('bomber');
	expect(outfitFor('recruit-v2:42:meridian:1')).toBe('henley');
	expect(outfitFor('recruit-v2:42:meridian:2')).toBe('scarf');
});

test('returning pilots keep their individual fit even when they wear the same uniform', function () {
	const farah = 'recruit-v2:0:meridian:1';
	const clara = 'recruit-v2:12:meridian:2';
	expect(outfitFor(farah)).toBe('coveralls');
	expect(outfitFor(clara)).toBe('coveralls');
	expect(outfitFitFor(farah, 'female')).toBe('female');
	expect(outfitFitFor(clara, 'female')).toBe('female-small');
	expect(outfitFitFor('flint', 'female')).toBe('female-small');
	expect(outfitFitFor('brace', 'male')).toBe('male');
});

test('authored pilots and registered recruits keep their assigned facial features and hair color', function () {
	expect(portraitRecipe('kite')).toEqual({ base: 5, eyes: 3, nose: 3, mouth: 3, hair: 2, facial: 1, hairColor: 'brown' });
	expect(portraitRecipe('recruit-v2:42:meridian:0')).toEqual({ base: 0, eyes: 5, nose: 4, mouth: 4, hair: 2, facial: 3, hairColor: 'auburn' });
});

test('female portrait recipes stay fixed for authored pilots and registered recruits', function () {
	expect(femalePortraitRecipe('flint')).toEqual({ head: 'F09', eyes: 'F06', nose: 'F13', mouth: 'F01', hair: 'F12', hairColor: 'black' });
	expect(femalePortraitRecipe('recruit-v2:0:meridian:1')).toEqual({ head: 'F03', eyes: 'F05', nose: 'F12', mouth: 'F06', hair: 'F12', hairColor: 'blond' });
});

const emptyLayers = function (): Layers {
	return {
		base: new Uint8ClampedArray(width * height * 4), eyes: new Uint8ClampedArray(width * height * 4),
		nose: new Uint8ClampedArray(width * height * 4), mouth: new Uint8ClampedArray(width * height * 4),
		hair: new Uint8ClampedArray(width * height * 4), facial: new Uint8ClampedArray(width * height * 4),
	};
};

test('one-bit canvas noise on portrait ownership leaves skin and intentional transparent cutouts intact', function () {
	const art = emptyLayers();
	const masks = emptyLayers();
	const skin = [219, 138, 111, 255];
	const cheek = (65 * width + 35) * 4;
	const hairEdge = (28 * width + 24) * 4;
	art.base.set(skin, cheek);
	art.base.set(skin, hairEdge);
	// Both source hair pixels are transparent, but only the edge is owned by the hair layer.
	masks.hair.set([1, 0, 0, 0], cheek);
	masks.hair.set([254, 0, 0, 255], hairEdge);
	const tone: readonly RGB[] = [[70, 30, 35], [219, 138, 111]];
	const portrait = composePortrait({ art: [art], masks: [masks], ramps: [tone] }, {
		base: 0, eyes: 0, nose: 0, mouth: 0, hair: 0, facial: -1, hairColor: 'brown',
	});
	expect([...portrait.subarray(cheek, cheek + 4)]).toEqual(skin);
	expect(at(portrait, hairEdge + 3)).toBe(0);
});

test('a new hair color reaches the brows and moustache without tinting the eyes or recovered forehead', function () {
	const art = emptyLayers();
	const masks = emptyLayers();
	const brow = (44 * width + 35) * 4;
	const pupil = (50 * width + 37) * 4;
	const crown = (22 * width + 46) * 4;
	const forehead = (35 * width + 47) * 4;
	const moustache = (71 * width + 47) * 4;
	const pigment = [92, 85, 82, 255];
	const eye = [40, 57, 66, 255];
	const skin = [219, 138, 111, 255];
	art.eyes.set(pigment, brow);
	art.eyes.set(eye, pupil);
	art.hair.set(pigment, crown);
	art.hair.set(skin, forehead);
	art.hair.set(pigment, brow);
	art.facial.set(pigment, moustache);
	masks.eyes.set([255, 255, 255, 255], brow);
	masks.eyes.set([255, 255, 255, 255], pupil);
	masks.hair.set([255, 255, 0, 255], crown);
	masks.hair.set([255, 0, 230, 255], forehead);
	masks.hair.set([255, 0, 230, 255], brow);
	masks.facial.set([255, 255, 0, 255], moustache);
	const tone: readonly RGB[] = [[70, 30, 35], [219, 138, 111]];
	const library = { art: [art, art], masks: [masks, masks], ramps: [tone, tone] };
	const recipe = { base: 1, eyes: 1, nose: 1, mouth: 1, hair: 1, facial: 1 } as const;
	const black = composePortrait(library, { ...recipe, hairColor: 'black' });
	const silver = composePortrait(library, { ...recipe, hairColor: 'silver' });
	for (const offset of [crown, brow, moustache]) {
		expect(at(silver, offset)).toBeGreaterThan(at(black, offset));
		expect(at(silver, offset + 3)).toBe(255);
	}
	expect([...silver.subarray(pupil, pupil + 4)]).toEqual(eye);
	expect([...silver.subarray(forehead, forehead + 4)]).toEqual(skin);
});

test('the Company Commander keeps the helmet while men and women await their generated portraits', function () {
	expect(cachedPortrait(getPilot('player'))).toBe(helmetPortrait);
	expect(cachedPortrait(getPilot('flint'))).toBeUndefined();
	expect(cachedPortrait(getPilot('kite'))).toBeUndefined();
});
