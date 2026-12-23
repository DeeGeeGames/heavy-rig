import { fitFullBeard, headContours } from './beard';
import { browMatte, maleBrows } from './brows';
import { mixRgb as interpolate, pigmentLightRange, shadeHair, type HairColor } from './hair-color';
import { anchors, at, height, layerOrder, pupils, width } from './model';
import type { Donor, LayerName, PortraitLibrary, PortraitRecipe, RGB } from './model';

type Pixels = Uint8ClampedArray;
type Channel = 0 | 1 | 2;
type Bounds = readonly [left: number, right: number];
type EyeGroup = readonly [left: number, right: number, y: number];
type Anchor = (typeof anchors)[number];
type Feature = Exclude<LayerName, 'base'>;
type CentralFeature = 'eyes' | 'nose' | 'mouth';
type Tint = (rgb: RGB, offset: number, under: RGB, weight?: number) => RGB;
const colorChannels: readonly Channel[] = [0, 1, 2];

const clamp = function (value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
};

const smooth = function (value: number): number {
	const t = clamp(value, 0, 1);
	return t * t * (3 - 2 * t);
};

const luminance = function (rgb: RGB): number {
	return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
};

const mapRgb = function (rgb: RGB, map: (value: number, channel: Channel) => number): RGB {
	return [map(rgb[0], 0), map(rgb[1], 1), map(rgb[2], 2)];
};

const skinColor = function (rgb: RGB, source: readonly RGB[], target: readonly RGB[]) {
	const light = luminance(rgb);
	let index = 1;
	while (index < source.length - 1 && light > luminance(at(source, index))) index++;
	const low = at(source, index - 1);
	const high = at(source, index);
	const t = clamp((light - luminance(low)) / Math.max(1, luminance(high) - luminance(low)), -0.48, 1.35);
	const expected = interpolate(low, high, t);
	const destination = interpolate(at(target, index - 1), at(target, index), t);
	return {
		mixed: mapRgb(rgb, function (value, channel) {
			return clamp(destination[channel] + (value - expected[channel]) * 0.76, 0, 255);
		}),
		chroma: Math.hypot(rgb[0] - expected[0], rgb[1] - expected[1], rgb[2] - expected[2]),
	};
};

const pixel = function (pixels: Pixels, offset: number): RGB {
	return [at(pixels, offset), at(pixels, offset + 1), at(pixels, offset + 2)];
};

const browMattes = maleBrows.map(browMatte);
const lightRanges = new WeakMap<Pixels, ReturnType<typeof pigmentLightRange>>();
const pigmentTint = function (part: Feature, donor: Donor, source: Pixels, mask: Pixels, color: HairColor | null): Tint | undefined {
	if (color === null || part === 'nose' || part === 'mouth') return;
	const brows = part === 'eyes' ? at(browMattes, donor) : null;
	let range = lightRanges.get(source);
	if (!range) {
		range = pigmentLightRange(source, function (offset) {
			return brows ? at(brows, offset / 4) >= 160 : at(mask, offset + 1) >= 220 && at(mask, offset + 2) < 32;
		});
		lightRanges.set(source, range);
	}
	const light = range;
	return function (rgb, offset, under, weight = 1) {
		const amount = brows ? at(brows, offset / 4) / 255 : weight;
		return amount ? interpolate(under, shadeHair(rgb, light, color, brows ? 0.66 : 1), amount) : under;
	};
};

const copyPixel = function (output: Pixels, offset: number, source: Pixels, from: number): void {
	for (let channel = 0; channel < 4; channel++) output[offset + channel] = at(source, from + channel);
};

const blendPixel = function (output: Pixels, offset: number, color: RGB, amount: number, divisor = 1): void {
	for (const channel of colorChannels) {
		const previous = at(output, offset + channel);
		output[offset + channel] = Math.round(previous + (color[channel] - previous) * amount / divisor);
	}
	output[offset + 3] = 255;
};

// Translate the eye opening intact so that rescaling the brow cannot erase a one-pixel glint.
const eyeColumn = function (x: number, scaledX: number, source: EyeGroup, target: EyeGroup): number {
	const side = x < (target[0] + target[1]) / 2 ? 0 : 1;
	const distance = Math.abs(x - target[side]);
	const donorX = x - target[side] + source[side];
	return Math.round(donorX + (scaledX - donorX) * smooth((distance - 5) / 6));
};

const eyePigment = function (x: number, y: number, group: EyeGroup, rgb: RGB, under: RGB, chroma: number): number {
	const dx = Math.min(Math.abs(x - group[0]), Math.abs(x - group[1]));
	const dy = y - group[2];
	const aperture = Math.hypot(dx / 6.4, Math.max(0, Math.abs(dy + 0.1) - 0.8) / 1.5);
	const opening = 1 - smooth((aperture - 0.66) / 0.38);
	const brow = (1 - smooth((dx - 6) / 4)) * (1 - smooth((Math.abs(dy + 6.8) - 2.3) / 2.5));
	const dark = 1 - smooth((luminance(rgb) / Math.max(1, luminance(under)) - 0.43) / 0.40);
	return Math.max(opening, brow * Math.max(dark, smooth((chroma - 18) / 32)));
};

const ownsFeaturePixel = function (mask: Pixels, offset: number): boolean {
	// Red stores binary ownership. Canvas privacy noise can turn an unowned 0 into 1.
	return at(mask, offset) >= 128;
};

const restoreNative = function (
	output: Pixels, source: Pixels, mask: Pixels, tint: Tint | undefined,
	editedFeatures: Uint8Array | null = null, underlyingBrows?: Tint,
): void {
	for (let offset = 0; offset < output.length; offset += 4) {
		if (!ownsFeaturePixel(mask, offset)) continue;
		const coverage = at(mask, offset + 1);
		const opaque = Boolean(at(source, offset + 3));
		const rgb = pixel(source, offset);
		const skin = at(mask, offset + 2) / 255;
		const color = tint && opaque ? tint(rgb, offset, rgb, coverage / 255 * (1 - skin)) : rgb;
		if (!editedFeatures || !at(editedFeatures, offset / 4) || !opaque || coverage === 255) {
			copyPixel(output, offset, source, offset);
			if (tint && opaque) {
				// This cut also restores the original skin at the hairline. Its
				// eyebrow pixels still need tinting where scalp hair does not cover them.
				const restored = underlyingBrows && coverage < 255
					? interpolate(color, underlyingBrows(rgb, offset, color), 1 - coverage / 255) : color;
				for (const channel of colorChannels) output[offset + channel] = restored[channel];
			}
			continue;
		}
		// Native hair also owns the recovered forehead. Only its pigment should cover a transplanted feature.
		if (coverage) blendPixel(output, offset, color, coverage / 255);
	}
};

type Scalp = { readonly top: number; readonly sides: readonly Bounds[] };
const scalps = new WeakMap<Pixels, Scalp>();

// Fit to the bald silhouette, keeping the original cut's overhang to preserve waves and curls.
const scalp = function (base: Pixels, anchor: Anchor): Scalp {
	const cached = scalps.get(base);
	if (cached) return cached;
	const middle = Math.round(anchor.x);
	const eye = Math.round(anchor.y);
	let top = 0;
	while (top < eye && !at(base, (top * width + middle) * 4 + 3)) top++;
	const sides: Bounds[] = [];
	for (let y = top; y <= eye; y++) {
		let left = middle;
		let right = middle;
		while (left > 0 && at(base, (y * width + left - 1) * 4 + 3)) left--;
		while (right < width - 1 && at(base, (y * width + right + 1) * 4 + 3)) right++;
		sides.push([left, right]);
	}
	const smoothed = sides.map(function (_, row): Bounds {
		let left = 0;
		let right = 0;
		for (let dy = -2; dy <= 2; dy++) {
			const bounds = at(sides, clamp(row + dy, 0, eye - top));
			const weight = (3 - Math.abs(dy)) / 9;
			left += bounds[0] * weight;
			right += bounds[1] * weight;
		}
		return [left, right];
	});
	const shape = { top, sides: smoothed };
	scalps.set(base, shape);
	return shape;
};

type CapRow = { readonly sy: number; readonly left: number; readonly right: number };

const capRows = function (target: Anchor, source: Anchor, targetBase: Pixels, sourceBase: Pixels): readonly CapRow[] {
	const into = scalp(targetBase, target);
	const from = scalp(sourceBase, source);
	const result: CapRow[] = [];
	const depth = (source.y - from.top) / Math.max(1, target.y - into.top);
	for (let y = 0; y < height; y++) {
		const sy = Math.round(source.y + (y - target.y) * depth);
		// Use the stable forehead width above the crown and temple width near the ears.
		const fraction = clamp((y - into.top) / Math.max(1, target.y - into.top), 0.33, 0.80);
		const targetBounds = at(into.sides, Math.round(into.top + fraction * (target.y - into.top)) - into.top);
		const sourceBounds = at(from.sides, Math.round(from.top + fraction * (source.y - from.top)) - from.top);
		result.push({
			sy,
			left: (source.x - sourceBounds[0]) / Math.max(1, target.x - targetBounds[0]),
			right: (sourceBounds[1] - source.x) / Math.max(1, targetBounds[1] - target.x),
		});
	}
	return result;
};

const fullBeardDonor = 3;
const beardFits = new WeakMap<PortraitLibrary, { readonly native: Pixels; readonly layers: Map<string, Pixels> }>();

const fittedBeard = function (lib: PortraitLibrary, target: Donor, hairColor: HairColor | null, tint: Tint | undefined): Pixels {
	let cache = beardFits.get(lib);
	if (!cache) {
		const native = compose(lib, {
			base: fullBeardDonor, eyes: fullBeardDonor, nose: fullBeardDonor, mouth: fullBeardDonor,
			hair: fullBeardDonor, facial: fullBeardDonor,
		}, null);
		cache = { native, layers: new Map() };
		beardFits.set(lib, cache);
	}
	const key = `${target}/${hairColor ?? 'native'}`;
	const cached = cache.layers.get(key);
	if (cached) return cached;
	const sourceRamp = at(lib.ramps, fullBeardDonor);
	const targetRamp = at(lib.ramps, target);
	const beardColor = function (rgb: RGB, offset: number, skin: number): RGB {
		const hair = tint ? tint(rgb, offset, rgb) : rgb;
		return skin ? interpolate(hair, skinColor(rgb, sourceRamp, targetRamp).mixed, skin) : hair;
	};
	const layer = fitFullBeard(cache.native, at(lib.masks, fullBeardDonor).facial, target, beardColor);
	cache.layers.set(key, layer);
	return layer;
};

const paintFittedBeard = function (output: Pixels, layer: Pixels): void {
	for (let offset = 0; offset < layer.length; offset += 4) {
		const alpha = at(layer, offset + 3);
		if (!alpha) continue;
		if (alpha === 255 || !at(output, offset + 3)) {
			if (alpha >= 128) {
				copyPixel(output, offset, layer, offset);
				output[offset + 3] = 255;
			}
			continue;
		}
		blendPixel(output, offset, pixel(layer, offset), alpha, 255);
	}
};

const hasStyle = function (part: Feature, donor: Donor): boolean {
	if (part === 'hair') return donor !== 4;
	if (part === 'facial') return donor === 1 || donor === fullBeardDonor || donor === 6;
	return true;
};

const isCentral = function (part: Feature): part is CentralFeature {
	return part === 'eyes' || part === 'nose' || part === 'mouth';
};

const crossesAtlasSets = function (target: Donor, donor: Donor): boolean {
	// The four added faces use per-feature landmarks and local tinting, including when mixed with each other.
	return target >= 4 || donor >= 4;
};

type LocalSkin = {
	readonly under: RGB;
	readonly destination: RGB;
	readonly eyes: { readonly group: EyeGroup; readonly x: number; readonly y: number } | null;
};

const tintFeature = function (
	part: CentralFeature, rgb: RGB, sourceRamp: readonly RGB[], targetRamp: readonly RGB[],
	y: number, target: Anchor, localSkin: LocalSkin | null,
): RGB {
	const changed = skinColor(rgb, sourceRamp, targetRamp);
	if (localSkin) {
		// Match the local skin gradients under the cut while retaining the donor feature's contrast.
		const { under, destination, eyes } = localSkin;
		const baseline = skinColor(under, sourceRamp, targetRamp).mixed;
		const tint = mapRgb(changed.mixed, function (value, channel) {
			return clamp(value + 0.70 * clamp(destination[channel] - baseline[channel], -52, 52), 0, 255);
		});
		const skin = eyes ? 1 - eyePigment(eyes.x, eyes.y, eyes.group, rgb, under, changed.chroma) :
			0.95 * smooth((luminance(rgb) - 12) / 25);
		return interpolate(rgb, tint, skin);
	}
	if (part === 'eyes') {
		const skin = y < target.y - 2 && changed.chroma > 42 ? 0 :
			(1 - smooth((changed.chroma - 20) / 40)) * smooth((luminance(rgb) - 23) / 29);
		return interpolate(rgb, changed.mixed, skin);
	}
	return interpolate(rgb, changed.mixed, 0.94 * smooth((luminance(rgb) - 16) / 25));
};

const compose = function (lib: PortraitLibrary, recipe: Omit<PortraitRecipe, 'hairColor'>, hairColor: HairColor | null): Uint8ClampedArray<ArrayBuffer> {
	const target = recipe.base;
	const targetAnchor = at(anchors, target);
	const targetArt = at(lib.art, target);
	const targetMasks = at(lib.masks, target);
	const targetRamp = at(lib.ramps, target);
	const output = new Uint8ClampedArray(targetArt.base);
	const mixesWithNative = function (donor: Donor): boolean {
		return donor !== target && crossesAtlasSets(target, donor);
	};
	const mixedUnderNativeHair = recipe.hair === target && hasStyle('hair', target) &&
		[recipe.eyes, recipe.nose, recipe.mouth].some(mixesWithNative);
	const editedFeatures = mixedUnderNativeHair ? new Uint8Array(width * height) : null;
	for (const part of layerOrder) {
		if (part === 'base') continue;
		const donor = recipe[part];
		if (donor === -1) continue;
		const donorArt = at(lib.art, donor);
		const source = donorArt[part];
		const mask = at(lib.masks, donor)[part];
		const local = targetArt[part];
		const localMask = targetMasks[part];
		const tint = pigmentTint(part, donor, source, mask, hairColor);
		const central = isCentral(part);
		const crossSet = crossesAtlasSets(target, donor);
		// Native facial ownership includes hidden skin. Use the pigment matte instead when that skin was edited.
		const mixedNativeFacial = part === 'facial' && target === donor &&
			(mixesWithNative(recipe.mouth) || mixesWithNative(recipe.nose));
		if (target === donor && !mixedNativeFacial) {
			const brows = part === 'hair' ? pigmentTint('eyes', donor, donorArt.eyes, targetMasks.eyes, hairColor) : undefined;
			restoreNative(output, local, localMask, tint, part === 'hair' ? editedFeatures : null, brows);
			continue;
		}
		if (part === 'facial' && donor === fullBeardDonor) {
			paintFittedBeard(output, fittedBeard(lib, target, hairColor, tint));
			continue;
		}
		if (!hasStyle(part, donor)) continue;
		if (central) restoreNative(output, local, localMask, pigmentTint(part, target, local, localMask, hairColor));

		const donorAnchor = at(anchors, donor);
		const ratio = donorAnchor.s / targetAnchor.s;
		const sourceRamp = at(lib.ramps, donor);
		const transferEyes = crossSet && part === 'eyes';
		const donorEyes = at(pupils, donor);
		const targetEyes = at(pupils, target);
		const lip = crossSet && (part === 'mouth' || part === 'facial');
		const nose = crossSet && part === 'nose';
		const sourceY = transferEyes ? donorEyes[2] : lip ? donorAnchor.mouthY : nose ? donorAnchor.noseY : donorAnchor.y;
		const targetY = transferEyes ? targetEyes[2] : lip ? targetAnchor.mouthY : nose ? targetAnchor.noseY : targetAnchor.y;
		const hair = crossSet && part === 'hair' ? capRows(targetAnchor, donorAnchor, targetArt.base, donorArt.base) : null;
		const temples = hair ? at(headContours, target).temples : null;
		for (let y = 0; y < height; y++) {
			const cap = hair ? at(hair, y) : null;
			const sy = cap ? cap.sy : Math.round(sourceY + (y - targetY) * (central ? 1 : ratio));
			if (sy < 0 || sy >= height) continue;
			for (let x = 0; x < width; x++) {
				const scaleX = cap ? (x < targetAnchor.x ? cap.left : cap.right) : ratio;
				const alignedX = donorAnchor.x + (x - targetAnchor.x) * scaleX;
				const sx = transferEyes ? eyeColumn(x, alignedX, donorEyes, targetEyes) : Math.round(alignedX);
				if (sx < 0 || sx >= width) continue;
				const from = (sy * width + sx) * 4;
				const to = (y * width + x) * 4;
				if (!ownsFeaturePixel(mask, from) || !at(source, from + 3)) continue;
				const amount = at(mask, from + 1) / 255;
				if (!amount) continue;
				const occupied = Boolean(at(output, to + 3));
				if (!occupied && amount < 0.52) continue;
				const fromCenter = Math.abs(x - targetAnchor.x);
				if (part === 'facial' && (!occupied || (y < targetAnchor.y + 17 && fromCenter > 25 * targetAnchor.s))) continue;
				if (temples) {
					const [left, right] = temples;
					const margin = Math.max(1, (targetAnchor.y + 1 - y) * 1.6 + 1);
					if (y > targetAnchor.y - 5 && (x < left - margin || x > right + margin)) continue;
				} else if (part === 'hair' && y > targetAnchor.y - 1 && fromCenter > 27 * targetAnchor.s) continue;

				const rgb = pixel(source, from);
				let wanted = rgb;
				if (central) {
					const localSkin = crossSet ? {
						under: pixel(donorArt.base, from),
						destination: pixel(targetArt.base, to),
						eyes: transferEyes ? { group: donorEyes, x: sx, y: sy } : null,
					} : null;
					wanted = tintFeature(part, rgb, sourceRamp, targetRamp, y, targetAnchor, localSkin);
					if (tint) wanted = tint(rgb, from, wanted);
				} else {
					const skinCoverage = at(mask, from + 2);
					if (tint) wanted = tint(rgb, from, rgb);
					if (skinCoverage) wanted = interpolate(wanted, skinColor(rgb, sourceRamp, targetRamp).mixed, skinCoverage / 255);
				}
				blendPixel(output, to, wanted, occupied ? amount : 1);
				if (central && editedFeatures) editedFeatures[to / 4] = 1;
			}
		}
	}
	return output;
};

export const composePortrait = function (lib: PortraitLibrary, recipe: PortraitRecipe): Uint8ClampedArray<ArrayBuffer> {
	return compose(lib, recipe, recipe.hairColor);
};
