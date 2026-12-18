import { hairPalettes, type HairColor } from './hair-color';
import { at, portraitHeight, portraitWidth, pupils, width, type PortraitRecipe, type RGB } from './model';

const ink: RGB = [25, 16, 33];
const light: RGB = [214, 189, 173];
const lip: RGB = [145, 66, 63];
type Eyes = readonly [left: number, right: number, y: number];

const luminance = function (r: number, g: number, b: number) {
	return .29 * r + .56 * g + .15 * b;
};

const nearest = function (r: number, g: number, b: number, palette: readonly RGB[]) {
	let best = ink, distance = Infinity;
	for (const swatch of palette) {
		const dr = r - swatch[0], dg = g - swatch[1], db = b - swatch[2];
		const value = luminance(dr, dg, db), warm = dr - dg, cool = db - dg;
		const cost = 2.1 * value * value + .8 * warm * warm + .95 * cool * cool;
		if (cost < distance) { best = swatch; distance = cost; }
	}
	return best;
};

const eyeOpening = function (master: Uint8ClampedArray, x: number, y: number, side: -1 | 1) {
	let bright = 0;
	for (let dx = 2; dx <= 5; dx++) {
		for (let dy = -1; dy <= 1; dy++) {
			const offset = ((y + dy) * width + x + dx * side) * 4;
			const r = at(master, offset), g = at(master, offset + 1), b = at(master, offset + 2);
			bright = Math.max(bright, luminance(r, g, b) - .6 * Math.max(0, r - b - 30) - dx);
		}
	}
	return bright;
};

// Preserve a one-pixel pupil in each eye. Place both highlights on the
// stronger shared side so mixed donors keep a consistent gaze.
const finishEyes = function (sprite: Uint8ClampedArray, master: Uint8ClampedArray, [left, right, row]: Eyes, iris: RGB) {
	const opening = function (side: -1 | 1) {
		return Math.min(eyeOpening(master, left, row, side), eyeOpening(master, right, row, side));
	};
	const leftLight = opening(-1), rightLight = opening(1);
	const highlight = rightLight > leftLight + 5 ? 4 : -4;
	const white: RGB = Math.max(leftLight, rightLight) >= 108 ? light : [181, 156, 148];
	for (const x of [left, right]) {
		const center = (Math.floor(row / 2) * portraitWidth + Math.floor(x / 2)) * 4;
		sprite.set(ink, center);
		sprite.set(iris, center - highlight);
		sprite.set(white, center + highlight);
	}
};

// Fit all features in the 96 × 112 master before resolving each 2 × 2 block
// into one opaque or transparent pixel. Weight edges by covered area.
export const finishPortrait = function (
	master: Uint8ClampedArray, skin: readonly RGB[], hair: HairColor, eyes: Eyes, iris: RGB,
) {
	const palette = [ink, light, lip, ...skin, ...hairPalettes[hair]];
	const sprite = new Uint8ClampedArray(portraitWidth * portraitHeight * 4);
	const block = [0, 4, width * 4, width * 4 + 4];
	for (let y = 0; y < portraitHeight; y++) {
		for (let x = 0; x < portraitWidth; x++) {
			const source = (2 * y * width + 2 * x) * 4;
			let r = 0, g = 0, b = 0, alpha = 0;
			for (const offset of block) {
				const i = source + offset, a = at(master, i + 3);
				r += at(master, i) * a;
				g += at(master, i + 1) * a;
				b += at(master, i + 2) * a;
				alpha += a;
			}
			if (alpha < 2 * 255) continue;
			const target = (y * portraitWidth + x) * 4;
			// Give the unlit lower and right edge a line of darker ink.
			const edge = x === portraitWidth - 1 || y === portraitHeight - 1 ||
				at(master, source + 8 + 3) < 128 || at(master, source + 8 * width + 3) < 128;
			const scale = (edge ? .76 : 1.09) / alpha;
			sprite.set(nearest(r * scale - 9, g * scale - 9, b * scale - 9, palette), target);
			sprite[target + 3] = 255;
		}
	}
	finishEyes(sprite, master, eyes, iris);
	return sprite;
};

// Compact skin and iris palettes in donor order.
const skinRamps = [
	[[66,37,50], [99,50,57], [132,64,53], [166,80,52], [195,107,68], [226,145,92], [250,192,132]],
	[[76,44,57], [115,56,70], [153,77,81], [197,99,83], [233,129,99], [249,167,124], [255,210,166]],
	[[67,42,51], [106,57,60], [148,79,64], [189,101,63], [225,132,75], [245,163,102], [255,204,145]],
	[[79,43,58], [120,61,73], [161,82,80], [202,105,87], [236,138,104], [252,173,131], [255,211,172]],
	[[59,34,49], [91,46,55], [124,60,50], [155,75,48], [185,99,60], [217,134,84], [245,181,125]],
	[[80,52,59], [121,70,69], [164,91,68], [201,117,73], [233,148,93], [252,176,121], [255,212,162]],
	[[70,43,56], [105,55,65], [145,72,63], [181,91,67], [209,115,75], [235,146,96], [252,191,138]],
	[[88,51,62], [128,67,74], [166,87,81], [204,112,91], [235,142,108], [252,176,135], [255,209,170]],
] as const;
const irises = [
	[73, 48, 46], [100, 103, 117], [68, 47, 44], [85, 112, 105],
	[69, 46, 43], [53, 42, 54], [119, 83, 53], [82, 100, 81],
] as const satisfies readonly RGB[];

export const finishMalePortrait = function (master: Uint8ClampedArray, recipe: PortraitRecipe) {
	return finishPortrait(master, skinRamps[recipe.base], recipe.hairColor, pupils[recipe.base], irises[recipe.eyes]);
};
