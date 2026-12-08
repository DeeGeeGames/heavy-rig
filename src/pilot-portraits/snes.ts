import { at, height, portraitHeight, portraitWidth, pupils, width } from './model';
import type { Donor, PortraitRecipe, RGB } from './model';

type ColorSpace = readonly [lightness: number, warmth: number, coolness: number];

interface PaletteColor {
	readonly rgb: RGB;
	readonly space: ColorSpace;
}

interface ToneBin {
	readonly space: ColorSpace;
	count: number;
}

const maxColors = 15;
const pixelCount = portraitWidth * portraitHeight;

// The skin ramp follows the head. The hair, brows and eyes keep their donor colors.
const skinRamps = [
	['422532', '633239', '844035', 'a65034', 'c36b44', 'e2915c', 'fac084'],
	['4c2c39', '733846', '994d51', 'c56353', 'e98163', 'f9a77c', 'ffd2a6'],
	['432a33', '6a393c', '944f40', 'bd653f', 'e1844b', 'f5a366', 'ffcc91'],
	['4f2b3a', '783d49', 'a15250', 'ca6957', 'ec8a68', 'fcad83', 'ffd3ac'],
	['3b2231', '5b2e37', '7c3c32', '9b4b30', 'b9633c', 'd98654', 'f5b57d'],
	['50343b', '794645', 'a45b44', 'c97549', 'e9945d', 'fcb079', 'ffd4a2'],
	['462b38', '693741', '91483f', 'b55b43', 'd1734b', 'eb9260', 'fcbf8a'],
	['58333e', '80434a', 'a65751', 'cc705b', 'eb8e6c', 'fcb087', 'ffd1aa'],
] as const;
const ink = '191321';
const swatches = {
	black: ['2c2235', '4b364d', '684d64', '907186'],
	silver: ['655363', '95818b', 'c1aab0', 'eeddda'],
	copper: ['4a282d', '773a26', 'ae542a', 'd9803b', 'e9a057'],
	graying: ['322732', '57434c', '816c76', 'b19a9e'],
	sand: ['704530', 'a26836', 'ce8c46', 'f1bb70'],
} as const;
type HairFamily = keyof typeof swatches;
const hairFamily = ['black', 'silver', 'black', 'copper', null, 'black', 'graying', 'sand'] as const;
const facialFamily: Readonly<Partial<Record<Donor, HairFamily>>> = { 1: 'silver', 3: 'copper', 6: 'black' };
const irises = ['49302e', '646775', '442f2c', '557069', '452e2b', '352a36', '775335', '526451'] as const;
const lightIrises: ReadonlySet<Donor> = new Set<Donor>([1, 3, 6, 7]);
const eyeWhites = ['d8b8a6', 'e5cdbe', 'e1c5ac', 'e5cbbb', 'ceb5a6', 'e8ccba', 'd8bba5', 'e5ccbb'] as const;
const skinAccents = ['372433', '684557', 'a76166', 'd78379', 'efab8e'];

const clamp = function (value: number, low: number, high: number): number {
	return Math.max(low, Math.min(high, value));
};

const rgb5 = function (value: number): number {
	return Math.round(Math.round(value * 31 / 255) * 255 / 31);
};

const luminance = function (red: number, green: number, blue: number): number {
	return 0.29 * red + 0.56 * green + 0.15 * blue;
};

const colorSpace = function (red: number, green: number, blue: number): ColorSpace {
	return [luminance(red, green, blue), red - green, blue - green];
};

const colorDistance = function (a: ColorSpace, b: ColorSpace): number {
	const light = a[0] - b[0];
	const warm = a[1] - b[1];
	const cool = a[2] - b[2];
	return 2.4 * light * light + 0.70 * warm * warm + 0.92 * cool * cool;
};

const rgb555Color = function (hex: string): PaletteColor {
	const packed = Number.parseInt(hex, 16);
	const rgb: RGB = [rgb5(packed >> 16), rgb5(packed >> 8 & 255), rgb5(packed & 255)];
	return { rgb, space: colorSpace(...rgb) };
};

const nearestColorIndex = function (space: ColorSpace, palette: readonly PaletteColor[]): number {
	let chosen = 0;
	let minimum = Infinity;
	for (let index = 0; index < palette.length; index++) {
		const cost = colorDistance(space, at(palette, index).space);
		if (cost < minimum) {
			minimum = cost;
			chosen = index;
		}
	}
	return chosen;
};

const choosePalette = function (bins: ReadonlyMap<number, ToneBin>, recipe: PortraitRecipe): PaletteColor[] {
	const hair = recipe.hair === -1 ? null : hairFamily[recipe.hair];
	const facial = recipe.facial === -1 ? null : facialFamily[recipe.facial];
	const brows: HairFamily | null = recipe.eyes === 1 ? 'silver' : recipe.eyes === 7 ? 'sand' : null;
	const families = [...new Set([hair, facial, brows].filter(function (family) { return family != null; }))];
	const midtones = families.map(function (family) {
		return swatches[family][family === 'silver' || family === 'sand' ? 2 : 1];
	});
	// Guarantee a midtone even for a very small contrasting moustache.
	const fixed = new Set<string>([ink, ...skinRamps[recipe.base], eyeWhites[recipe.base], ...midtones]);
	if (lightIrises.has(recipe.eyes)) fixed.add(irises[recipe.eyes]);
	const palette = Array.from(fixed, rgb555Color);
	const candidates = [
		...families.flatMap(function (family) { return swatches[family]; }),
		...skinAccents, irises[recipe.eyes], 'efc6a6',
	];
	const extras = [...new Set(candidates)].filter(function (hex) { return !fixed.has(hex); }).map(rgb555Color);
	const samples = [...bins.values()];
	const costs = samples.map(function (bin) {
		let cost = Infinity;
		for (const entry of palette) cost = Math.min(cost, colorDistance(bin.space, entry.space));
		return cost;
	});
	// Spend the remaining slots on the largest weighted reduction in color error.
	while (palette.length < maxColors && extras.length > 0) {
		let best = -1;
		let benefit = 0;
		for (let index = 0; index < extras.length; index++) {
			const entry = at(extras, index);
			let saved = 0;
			for (let sample = 0; sample < samples.length; sample++) {
				const bin = at(samples, sample);
				saved += bin.count * Math.max(0, at(costs, sample) - colorDistance(bin.space, entry.space));
			}
			if (saved > benefit) {
				benefit = saved;
				best = index;
			}
		}
		if (best < 0) break;
		const chosen = at(extras, best);
		extras.splice(best, 1);
		palette.push(chosen);
		for (let sample = 0; sample < samples.length; sample++) {
			costs[sample] = Math.min(at(costs, sample), colorDistance(at(samples, sample).space, chosen.space));
		}
	}
	return palette;
};

const halfSize = function (master: Uint8ClampedArray): Uint8ClampedArray {
	const low = new Uint8ClampedArray(pixelCount * 4);
	const blockOffsets = [0, 4, width * 4, width * 4 + 4];
	for (let y = 0; y < portraitHeight; y++) {
		for (let x = 0; x < portraitWidth; x++) {
			let red = 0;
			let green = 0;
			let blue = 0;
			let coverage = 0;
			const start = (y * 2 * width + x * 2) * 4;
			for (const offset of blockOffsets) {
				const source = start + offset;
				const weight = at(master, source + 3) / 255;
				coverage += weight;
				red += at(master, source) * weight;
				green += at(master, source + 1) * weight;
				blue += at(master, source + 2) * weight;
			}
			if (coverage < 2) continue;
			const target = (y * portraitWidth + x) * 4;
			low[target] = red / coverage;
			low[target + 1] = green / coverage;
			low[target + 2] = blue / coverage;
			low[target + 3] = 255;
		}
	}
	return low;
};

const sharpenTone = function (original: number, total: number, neighbors: number, shadedEdge: boolean): number {
	const detail = neighbors ? 0.32 * (original - total / neighbors) : 0;
	const value = 104 + 1.10 * (original - 104) + detail;
	return clamp(shadedEdge ? value * 0.78 : value, 0, 255);
};

const collectTones = function (low: Uint8ClampedArray) {
	const bins = new Map<number, ToneBin>();
	const spaces = new Array<ColorSpace | undefined>(pixelCount);
	const neighbors = [0, 0, 0, 0];
	for (let pixel = 0; pixel < spaces.length; pixel++) {
		const offset = pixel * 4;
		if (!at(low, offset + 3)) continue;
		const x = pixel % portraitWidth;
		const y = Math.floor(pixel / portraitWidth);
		const right = x + 1 < portraitWidth ? pixel + 1 : -1;
		const below = y + 1 < portraitHeight ? pixel + portraitWidth : -1;
		neighbors[0] = x > 0 ? pixel - 1 : -1;
		neighbors[1] = right;
		neighbors[2] = y > 0 ? pixel - portraitWidth : -1;
		neighbors[3] = below;
		let count = 0;
		let totalRed = 0;
		let totalGreen = 0;
		let totalBlue = 0;
		for (const neighbor of neighbors) {
			const nearby = neighbor * 4;
			if (neighbor < 0 || !at(low, nearby + 3)) continue;
			totalRed += at(low, nearby);
			totalGreen += at(low, nearby + 1);
			totalBlue += at(low, nearby + 2);
			count++;
		}
		// Darken only the unlit lower/right contour, leaving the lit edge open.
		const shadedEdge = right < 0 || below < 0 || !at(low, right * 4 + 3) || !at(low, below * 4 + 3);
		const red = sharpenTone(at(low, offset), totalRed, count, shadedEdge);
		const green = sharpenTone(at(low, offset + 1), totalGreen, count, shadedEdge);
		const blue = sharpenTone(at(low, offset + 2), totalBlue, count, shadedEdge);
		const space = colorSpace(red, green, blue);
		spaces[pixel] = space;
		const key = (Math.round(red / 8) * 33 + Math.round(green / 8)) * 33 + Math.round(blue / 8);
		const bin = bins.get(key);
		if (bin) bin.count++;
		else bins.set(key, { space, count: 1 });
	}
	return { spaces, bins };
};

const eyeSample = function (master: Uint8ClampedArray, x: number, y: number, side: -1 | 1): number {
	let best = -Infinity;
	for (let dx = 2; dx <= 5; dx++) {
		for (let sampleY = y; sampleY <= y + 1; sampleY++) {
			const offset = (sampleY * width + x + dx * side) * 4;
			const red = at(master, offset);
			const green = at(master, offset + 1);
			const blue = at(master, offset + 2);
			const score = luminance(red, green, blue) - 0.60 * Math.max(0, red - blue - 30) - dx;
			best = Math.max(best, score);
		}
	}
	return best;
};

const preserveEyes = function (
	master: Uint8ClampedArray, recipe: PortraitRecipe, indices: Int8Array, palette: readonly PaletteColor[],
): void {
	const [left, right, y] = at(pupils, recipe.base);
	const white = rgb555Color(eyeWhites[recipe.base]).space;
	const pigment = rgb555Color(irises[recipe.eyes]).space;
	const pupil = lightIrises.has(recipe.eyes) ? 0.52 : 0.70;
	for (const x of [left, right]) {
		const center = Math.floor(y / 2) * portraitWidth + Math.floor(x / 2);
		if (at(indices, center) < 0) continue;
		const leftLight = eyeSample(master, x, y, -1);
		const rightLight = eyeSample(master, x, y, 1);
		const bright = Math.max(leftLight, rightLight);
		if (bright < 75) continue;
		const litSide = rightLight > leftLight + 14 ? 1 : -1;
		// The eye opening is one pixel tall. Keep its darkest point between
		// a lit sclera and a quieter highlight on the shaded side.
		const quiet = Math.min(leftLight, rightLight);
		const lit = Math.min(white[0], bright + 25);
		indices[center] = nearestColorIndex([pigment[0] * pupil, pigment[1], pigment[2]], palette);
		indices[center + litSide] = nearestColorIndex([lit, white[1], white[2]], palette);
		if (quiet > 75) {
			const shade = clamp(0.70 * quiet + 14, 72, lit - 35);
			indices[center - litSide] = nearestColorIndex([shade, white[1] * 0.70, white[2] * 0.70], palette);
		}
	}
};

// Apply the native pixel finish after all features and facial hair are composited.
export const finishPortrait = function (master: Uint8ClampedArray, recipe: PortraitRecipe): Uint8ClampedArray<ArrayBuffer> {
	if (!recipe || !Number.isInteger(recipe.base) || !skinRamps[recipe.base] ||
		!Number.isInteger(recipe.eyes) || !irises[recipe.eyes]) throw new RangeError('Unknown pilot face or eyes');
	if (master.length !== width * height * 4) throw new RangeError('Expected one 96 by 112 RGBA portrait');
	const { spaces, bins } = collectTones(halfSize(master));
	const palette = choosePalette(bins, recipe);
	const indices = new Int8Array(pixelCount).fill(-1);
	for (let pixel = 0; pixel < spaces.length; pixel++) {
		const space = spaces[pixel];
		if (space) indices[pixel] = nearestColorIndex(space, palette);
	}
	preserveEyes(master, recipe, indices, palette);
	const pixels = new Uint8ClampedArray(pixelCount * 4);
	for (let pixel = 0; pixel < indices.length; pixel++) {
		const index = at(indices, pixel);
		if (index < 0) continue;
		const offset = pixel * 4;
		const [red, green, blue] = at(palette, index).rgb;
		pixels[offset] = red;
		pixels[offset + 1] = green;
		pixels[offset + 2] = blue;
		pixels[offset + 3] = 255;
	}
	return pixels;
};
