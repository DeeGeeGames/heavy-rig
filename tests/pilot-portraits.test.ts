import { expect, test } from 'bun:test';
import { femalePortraitRecipe, portraitRecipe } from '../src/pilot-portraits/identity';
import { cachedPortrait, helmetPortrait } from '../src/pilot-portraits/portrait';
import { getPilot } from '../src/pilots';

test('authored pilots and both saved recruit registries keep their assigned facial features', function () {
	expect(portraitRecipe('kite')).toEqual({ base: 5, eyes: 3, nose: 3, mouth: 3, hair: 2, facial: 1 });
	expect(portraitRecipe('recruit:42:meridian:0')).toEqual({ base: 7, eyes: 2, nose: 4, mouth: 6, hair: 6, facial: 6 });
	expect(portraitRecipe('recruit-v2:42:meridian:0')).toEqual({ base: 0, eyes: 5, nose: 4, mouth: 4, hair: 2, facial: 3 });
});

test('female portrait recipes stay fixed for authored pilots and both saved recruit registries', function () {
	expect(femalePortraitRecipe('flint')).toEqual({ head: 'F09', eyes: 'F06', nose: 'F13', mouth: 'F01', hair: 'F12' });
	expect(femalePortraitRecipe('recruit:0:meridian:1')).toEqual({ head: 'F05', eyes: 'F08', nose: 'F10', mouth: 'F06', hair: 'F11' });
	expect(femalePortraitRecipe('recruit-v2:0:meridian:1')).toEqual({ head: 'F03', eyes: 'F05', nose: 'F12', mouth: 'F06', hair: 'F12' });
});

test('the Company Commander keeps the helmet while men and women await their generated portraits', function () {
	expect(cachedPortrait(getPilot('player'))).toBe(helmetPortrait);
	expect(cachedPortrait(getPilot('flint'))).toBeUndefined();
	expect(cachedPortrait(getPilot('kite'))).toBeUndefined();
});
