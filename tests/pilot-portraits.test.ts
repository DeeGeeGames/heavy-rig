import { expect, test } from 'bun:test';
import { portraitRecipe } from '../src/pilot-portraits/identity';
import { cachedPortrait, helmetPortrait } from '../src/pilot-portraits/portrait';
import { getPilot } from '../src/pilots';

test('authored pilots and both saved recruit registries keep their assigned facial features', function () {
	expect(portraitRecipe('kite')).toEqual({ base: 5, eyes: 3, nose: 3, mouth: 3, hair: 2, facial: 1 });
	expect(portraitRecipe('recruit:42:meridian:0')).toEqual({ base: 7, eyes: 2, nose: 4, mouth: 6, hair: 6, facial: 6 });
	expect(portraitRecipe('recruit-v2:42:meridian:0')).toEqual({ base: 0, eyes: 5, nose: 4, mouth: 4, hair: 2, facial: 3 });
});

test('the commander and female pilots retain their helmet portrait without loading the male atlas', function () {
	expect(cachedPortrait(getPilot('player'))).toBe(helmetPortrait);
	expect(cachedPortrait(getPilot('flint'))).toBe(helmetPortrait);
});
