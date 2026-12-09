import { browMatte, femaleBrows } from './brows';
import { hairPalettes, mixRgb, pigmentLightRange, shadeHair, type HairColor } from './hair-color';
import { at as get, height, portraitHeight as nativeHeight, portraitWidth as nativeWidth, width, type Point, type RGB as Color } from './model';

export const femaleDonors = ['F01', 'F03', 'F05', 'F06', 'F07', 'F08', 'F09', 'F10', 'F11', 'F12', 'F13'] as const;
export type FemaleDonor = typeof femaleDonors[number];
export const femaleHairStyles = ['F03', 'F06', 'F08', 'F09', 'F10', 'F11', 'F12', 'F13'] as const;
export type FemaleHair = typeof femaleHairStyles[number];
const originalHair: Readonly<Record<FemaleDonor, FemaleHair>> = {
	F01: 'F09',
	F03: 'F03',
	F05: 'F03',
	F06: 'F06',
	F07: 'F11',
	F08: 'F08',
	F09: 'F09',
	F10: 'F10',
	F11: 'F11',
	F12: 'F12',
	F13: 'F13',
};
export interface FemalePortraitRecipe {
	readonly head: FemaleDonor;
	readonly eyes: FemaleDonor;
	readonly nose: FemaleDonor;
	readonly mouth: FemaleDonor;
	readonly hair: FemaleHair;
	readonly hairColor: HairColor;
}
type PixelBuffer = Uint8ClampedArray<ArrayBuffer>;
type Eyes = readonly [leftX: number, rightX: number, y: number];
type Bounds = readonly [left: number, right: number];
export interface FemalePortraitLandmarks {
	readonly eyes: Eyes;
	readonly nose: Point;
	readonly mouth: Point;
	readonly chin: number;
	readonly neck: number;
	readonly skin: readonly Point[];
}
export interface FemalePortraitSource {
	readonly id: FemaleDonor;
	readonly marks: FemalePortraitLandmarks;
	readonly master: PixelBuffer;
}
interface Entry extends FemalePortraitSource {
	readonly mask: Uint8Array;
	readonly outlines: readonly (Bounds | undefined)[];
	readonly tone: readonly Color[];
	readonly skinPalette: readonly Color[];
	readonly brows: Uint8Array;
	readonly hairLight: ReturnType<typeof pigmentLightRange>;
	readonly browLight: ReturnType<typeof pigmentLightRange>;
}
export type FemalePortraitLibrary = ReadonlyMap<FemaleDonor, Entry>;
const skinFair: readonly Color[] = [
	[99, 41, 41],
	[115, 66, 66],
	[165, 82, 74],
	[206, 115, 90],
	[239, 140, 107],
	[255, 165, 115],
	[247, 181, 148],
];
const iris: Readonly<Record<FemaleDonor, Color>> = {
	F01: [98, 57, 45],
	F03: [84, 54, 57],
	F05: [58, 82, 132],
	F06: [99, 115, 66],
	F07: [98, 57, 45],
	F08: [80, 54, 49],
	F09: [82, 49, 49],
	F10: [132, 99, 54],
	F11: [90, 49, 41],
	F12: [82, 91, 123],
	F13: [99, 116, 106],
};
const accentedEyes = new Set<FemaleDonor>(['F05', 'F06', 'F10', 'F12', 'F13']);
const eyeInk: Color = [25, 16, 33];
const eyeWhite: Color = [214, 189, 173];
const quietEyeWhite: Color = [181, 156, 148];
const requireEntry = function (library: FemalePortraitLibrary, id: FemaleDonor): Entry {
	const value = library.get(id);
	if (!value)
		throw new RangeError('Unknown portrait ' + id);
	return value;
};
const clamp = function (v: number, a: number, b: number): number { return Math.min(b, Math.max(a, v)); };
const smooth = function (v: number): number { const t = clamp(v, 0, 1); return t * t * (3 - 2 * t); };
const mix = function (a: number, b: number, v: number): number { return a + (b - a) * v; };
const color = function (p: PixelBuffer, i: number): Color { return [get(p, i), get(p, i + 1), get(p, i + 2)]; };
const luminance = function ([r, g, b]: Color): number { return 0.29 * r + 0.56 * g + 0.15 * b; };
const rgb5 = function (v: number): number { return Math.round(Math.round(clamp(v, 0, 255) * 31 / 255) * 255 / 31); };
const rounded = function ([r, g, b]: Color): Color { return [rgb5(r), rgb5(g), rgb5(b)]; };
const setColor = function (p: PixelBuffer, index: number, c: Color): void {
	p[index] = c[0];
	p[index + 1] = c[1];
	p[index + 2] = c[2];
	p[index + 3] = 255;
};
const copy = function (p: PixelBuffer, out: number, q: PixelBuffer, i: number): void {
	p[out] = get(q, i);
	p[out + 1] = get(q, i + 1);
	p[out + 2] = get(q, i + 2);
	p[out + 3] = get(q, i + 3);
};
const center = function (e: Eyes): number { return (e[0] + e[1]) / 2; };
const span = function (e: Eyes): number { return e[1] - e[0]; };
const inPolygon = function (points: readonly Point[], x: number, y: number): boolean {
	let inside = false;
	for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
		const [ax, ay] = get(points, i);
		const [bx, by] = get(points, j);
		if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax)
			inside = !inside;
	}
	return inside;
};
const rowsFor = function (source: FemalePortraitSource): {
	mask: Uint8Array;
	outlines: (Bounds | undefined)[];
} {
	const mask = new Uint8Array(width * height);
	const outlines: (Bounds | undefined)[] = [];
	for (let y = 0; y < height; y++) {
		let left = width, right = -1;
		for (let x = 0; x < width; x++) {
			const index = y * width + x;
			if (get(source.master, 4 * index + 3) < 125 || !inPolygon(source.marks.skin, x + 0.015, y + 0.015))
				continue;
			mask[index] = 1;
			left = Math.min(left, x);
			right = Math.max(right, x);
		}
		outlines.push(left <= right ? [left, right] : undefined);
	}
	return { mask, outlines };
};
const colorRamp = function (samples: Color[], levels: readonly number[]): Color[] {
	const ordered = [...samples].sort(function (a, b) { return luminance(a) - luminance(b); });
	return levels.map(function (q) { return get(ordered, Math.round(q * (ordered.length - 1))); });
};
const prepare = function (source: FemalePortraitSource): Entry {
	const { mask, outlines } = rowsFor(source);
	const skin: Color[] = [];
	let hair = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = y * width + x;
			if (get(source.master, i * 4 + 3) < 245)
				continue;
			const rgb = color(source.master, i * 4);
			if (get(mask, i)) {
				const [l, r, ey] = source.marks.eyes;
				const eyes = Math.abs(y - ey + 3) < 10 && Math.min(Math.abs(x - l), Math.abs(x - r)) < 10;
				const mouth = Math.abs(y - source.marks.mouth[1]) < 5 && Math.abs(x - source.marks.mouth[0]) < 12;
				if (!eyes && !mouth && rgb[0] > rgb[1] + 15 && rgb[0] > rgb[2] + 18)
					skin.push(rgb);
			}
			else
				hair++;
		}
	}
	if (skin.length < 85 || hair < 70)
		throw new Error('Insufficient registered layers for ' + source.id);
	const tone = colorRamp(skin, [0.04, 0.17, 0.33, 0.52, 0.68, 0.84, 0.97]);
	const brows = browMatte(femaleBrows[source.id]);
	const hairLight = pigmentLightRange(source.master, function (offset) { return !get(mask, offset / 4) && get(source.master, offset + 3) >= 245; });
	const browLight = pigmentLightRange(source.master, function (offset) { return Boolean(get(mask, offset / 4)) && get(brows, offset / 4) >= 160; });
	return { ...source, mask, outlines, tone, skinPalette: tone.map(rounded), brows, hairLight, browLight };
};
export const createFemalePortraitLibrary = function (sources: readonly FemalePortraitSource[]): FemalePortraitLibrary {
	const library = new Map<FemaleDonor, Entry>();
	for (const source of sources) {
		if (library.has(source.id) || source.master.length !== width * height * 4) {
			throw new Error('Invalid working sprite ' + source.id);
		}
		library.set(source.id, prepare(source));
	}
	for (const id of femaleDonors)
		requireEntry(library, id);
	return library;
};
const isOriginal = function (recipe: FemalePortraitRecipe): boolean {
	const { head, eyes, nose, mouth, hair } = recipe;
	return head === eyes && head === nose && head === mouth && hair === originalHair[head];
};
const anchorRow = function (entry: Entry, y: number): Bounds {
	const row = clamp(Math.round(y), 0, height - 1);
	for (let d = 0; d < height; d++) {
		const near = entry.outlines[row - d] ?? entry.outlines[row + d];
		if (near)
			return near;
	}
	throw new Error('No skin contour for ' + entry.id);
};
const warpY = function (a: FemalePortraitLandmarks, b: FemalePortraitLandmarks, y: number): number {
	if (y <= a.eyes[2])
		return b.eyes[2] + y - a.eyes[2];
	const from = [a.eyes[2], a.nose[1], a.mouth[1], a.chin, a.neck];
	const to = [b.eyes[2], b.nose[1], b.mouth[1], b.chin, b.neck];
	for (let k = 1; k < from.length; k++) {
		const end = get(from, k), start = get(from, k - 1);
		if (y <= end) {
			const t = (y - start) / Math.max(1, end - start);
			return mix(get(to, k - 1), get(to, k), t);
		}
	}
	return b.neck + y - a.neck;
};
const mappedTone = function (rgb: Color, src: readonly Color[], dst: readonly Color[]): Color {
	const y = luminance(rgb);
	let i = 1;
	while (i < src.length - 1 && y > luminance(get(src, i)))
		i++;
	const a = get(src, i - 1), b = get(src, i), c = get(dst, i - 1), d = get(dst, i);
	const t = clamp((y - luminance(a)) / Math.max(1, luminance(b) - luminance(a)), -0.42, 1.42);
	const channel = function (k: 0 | 1 | 2): number { return clamp(mix(c[k], d[k], t) + 0.5 * (rgb[k] - mix(a[k], b[k], t)), 0, 255); };
	return [channel(0), channel(1), channel(2)];
};
const toneFor = function (library: FemalePortraitLibrary, entry: Entry): readonly Color[] {
	return entry.id === 'F05' ? requireEntry(library, 'F06').tone : entry.tone;
};
type Layout = {
	readonly pixels: PixelBuffer;
	readonly skin: Uint8Array;
};
type Side = -1 | 1;
type HairBand = {
	readonly outer: number;
	readonly inner: number;
};
const isHairPixel = function (entry: Entry, y: number, x: number): boolean {
	const i = y * width + x;
	return !get(entry.mask, i) && get(entry.master, 4 * i + 3) >= 125;
};
const hairBand = function (entry: Entry, y: number, edge: number, side: Side): HairBand | undefined {
	const start = side === -1 ? 0 : width - 1;
	let outer: number | undefined, inner: number | undefined;
	for (let x = start; side === -1 ? x < edge : x > edge; x -= side) {
		if (!isHairPixel(entry, y, x))
			continue;
		outer ??= x;
		inner = x;
	}
	return outer === undefined || inner === undefined ? undefined : { outer, inner };
};
const nearestBandPixel = function (entry: Entry, y: number, x: number, band: HairBand): number {
	const low = Math.min(band.outer, band.inner), high = Math.max(band.outer, band.inner);
	const sample = clamp(Math.round(x), low, high);
	for (let d = 0; d <= high - low; d++) {
		if (sample - d >= low && isHairPixel(entry, y, sample - d))
			return sample - d;
		if (sample + d <= high && isHairPixel(entry, y, sample + d))
			return sample + d;
	}
	return band.inner;
};
const paintFlank = function (pixels: PixelBuffer, y: number, hair: Entry, hairRow: number, donorEdge: number, receiverEdge: number, ratio: number, ax: number, bx: number, side: Side): void {
	const band = hairBand(hair, hairRow, donorEdge, side);
	if (!band)
		return;
	const outer = clamp(Math.round(ax + (band.outer - bx) / ratio), 0, width - 1);
	const donorAir = Math.max(0, side * (band.inner - donorEdge) - 1);
	// Close the donor's ear opening at the temple, but keep the natural open space
	// between a hanging lock or braid and the receiving neck.
	const air = hairRow <= hair.marks.eyes[2] + 5 ? 0 : Math.round(donorAir / ratio);
	const inner = receiverEdge + side * (1 + air);
	const span = side * (outer - inner);
	if (span < 0)
		return;
	for (let x = inner; side * (x - outer) <= 0; x += side) {
		const progress = span === 0 ? 0 : side * (x - inner) / span;
		const sx = nearestBandPixel(hair, hairRow, mix(band.inner, band.outer, progress), band);
		copy(pixels, 4 * (y * width + x), hair.master, 4 * (hairRow * width + sx));
	}
};
const smoothRow = function (entry: Entry, y: number): Bounds {
	let left = 0, right = 0;
	for (let dy = -2; dy <= 2; dy++) {
		const weight = (3 - Math.abs(dy)) / 9;
		const [l, r] = anchorRow(entry, y + dy);
		left += l * weight;
		right += r * weight;
	}
	return [left, right];
};
const layHair = function (library: FemalePortraitLibrary, base: Entry, hair: Entry, hairColor: HairColor): Layout {
	if (base.id === hair.id)
		return { pixels: new Uint8ClampedArray(base.master), skin: base.mask.slice() };
	const pixels = new Uint8ClampedArray(width * height * 4);
	const skin = new Uint8Array(width * height);
	const a = base.marks, b = hair.marks;
	const ax = center(a.eyes), bx = center(b.eyes);
	const ratio = clamp(span(b.eyes) / span(a.eyes), 0.85, 1.18);
	const tone = toneFor(library, base);
	const globalX = function (x: number) { return bx + (x - ax) * ratio; };
	for (let y = 0; y < height; y++) {
		const upper = y < a.eyes[2] - 3;
		const hairRow = Math.round(warpY(a, b, y));
		const hasDonorRow = hairRow >= 0 && hairRow < height;
		const receiver = base.outlines[y];
		const donor = hasDonorRow ? hair.outlines[hairRow] : undefined;
		if (!upper) {
			// Paint whole donor bands between the new face edge and the outer strand.
			// Sampling the old face opening here used to leave exposed pixels at the ears.
			if (receiver && donor) {
				paintFlank(pixels, y, hair, hairRow, donor[0], receiver[0], ratio, ax, bx, -1);
				paintFlank(pixels, y, hair, hairRow, donor[1], receiver[1], ratio, ax, bx, 1);
			}
			for (let x = 0; x < width; x++) {
				const i = y * width + x, off = i * 4;
				if (get(base.mask, i)) {
					copy(pixels, off, base.master, off);
					skin[i] = 1;
				}
				else if (hasDonorRow && (!receiver || !donor)) {
					const sx = Math.round(globalX(x));
					if (sx >= 0 && sx < width && isHairPixel(hair, hairRow, sx)) {
						copy(pixels, off, hair.master, 4 * (hairRow * width + sx));
					}
				}
			}
			continue;
		}
		if (!hasDonorRow)
			continue;
		const yFit = smooth((y - a.eyes[2] + 9) / 14);
		const [aLeft, aRight] = smoothRow(base, y);
		const [bLeft, bRight] = smoothRow(hair, hairRow);
		const leftFit = bLeft - globalX(aLeft), rightFit = bRight - globalX(aRight);
		for (let x = 0; x < width; x++) {
			const i = y * width + x, off = i * 4;
			const owned = Boolean(get(base.mask, i));
			const distance = Math.max(aLeft - x, x - aRight, 0);
			const sideMix = clamp((x - aLeft) / Math.max(1, aRight - aLeft), 0, 1);
			const fit = yFit * (1 - smooth((distance - 1) / 11));
			const sx = Math.round(globalX(x) + fit * mix(leftFit, rightFit, sideMix));
			if (sx < 0 || sx >= width)
				continue;
			const si = hairRow * width + sx, so = si * 4;
			if (get(hair.master, so + 3) < 125) {
				if (owned && y >= a.eyes[2] - 11) {
					copy(pixels, off, base.master, off);
					skin[i] = 1;
				}
				continue;
			}
			if (!get(hair.mask, si)) {
				copy(pixels, off, hair.master, so);
				continue;
			}
			// Use the donor's forehead only where the receiving source had hair coverage.
			if (owned)
				copy(pixels, off, base.master, off);
			else {
				const original = color(hair.master, so);
				setColor(pixels, off, shadeBrow(hair, si, original, mappedTone(original, hair.tone, tone), hairColor));
			}
			skin[i] = 1;
		}
	}
	return { pixels, skin };
};
const sealTempleJoins = function (layout: Layout, marks: FemalePortraitLandmarks): void {
	const { pixels, skin } = layout;
	const first = Math.max(0, marks.eyes[2] - 4);
	const last = Math.min(height - 1, marks.eyes[2] + 9);
	for (let y = first; y <= last; y++) {
		const row = y * width;
		for (let x = 1; x < width - 1; x++) {
			const empty = row + x;
			if (!get(pixels, 4 * (empty - 1) + 3) || get(pixels, 4 * empty + 3))
				continue;
			let end = x + 1;
			while (end < width && !get(pixels, 4 * (row + end) + 3))
				end++;
			const span = end - x;
			if (end >= width || span > 6) {
				x = end - 1;
				continue;
			}
			const left = empty - 1, right = row + end;
			const skinLeft = Boolean(get(skin, left)), skinRight = Boolean(get(skin, right));
			if (!skinLeft && !skinRight) {
				x = end;
				continue;
			}
			if (skinLeft && skinRight) {
				const a = color(pixels, 4 * left), b = color(pixels, 4 * right);
				for (let i = 0; i < span; i++) {
					const t = (i + 1) / (span + 1);
					setColor(pixels, 4 * (empty + i), [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
					skin[empty + i] = 1;
				}
			}
			else {
				// A narrow template join borrows the strand color, not bare skin.
				const pigment = color(pixels, 4 * (skinLeft ? right : left));
				for (let i = 0; i < span; i++)
					setColor(pixels, 4 * (empty + i), pigment);
			}
			x = end;
		}
	}
};
const shadeBrow = function (source: Entry, index: number, original: Color, under: Color, hairColor: HairColor): Color {
	const amount = get(source.brows, index);
	return amount ? mixRgb(under, shadeHair(original, source.browLight, hairColor, 0.66), amount / 255) : under;
};
const tintHairLayout = function (layout: Layout, base: Entry, hair: Entry, hairColor: HairColor): void {
	const { pixels, skin } = layout;
	for (let i = 0; i < skin.length; i++) {
		const offset = i * 4;
		if (!get(pixels, offset + 3)) continue;
		const rgb = color(pixels, offset);
		if (!get(skin, i)) {
			const tinted = shadeHair(rgb, hair.hairLight, hairColor);
			pixels.set(tinted, offset);
		} else if (get(base.mask, i) && get(base.brows, i)) {
			pixels.set(shadeBrow(base, i, rgb, rgb, hairColor), offset);
		}
	}
};
type Donatable = 'eyes' | 'nose' | 'mouth';
const mixFeature = function (library: FemalePortraitLibrary, out: Layout, target: Entry, source: Entry, feat: Donatable, hairColor: HairColor): void {
	if (target.id === source.id)
		return;
	const a = target.marks, b = source.marks;
	const aEye = feat === 'eyes', origin = aEye ? [center(a.eyes), a.eyes[2]] : a[feat], from = aEye ? [center(b.eyes), b.eyes[2]] : b[feat];
	const [tx, ty] = origin, [sx, sy] = from;
	if (tx === undefined || ty === undefined || sx === undefined || sy === undefined)
		throw new Error('Invalid part anchors');
	const radiusX = feat === 'eyes' ? 13 : feat === 'nose' ? 9.8 : 14;
	const radiusY = feat === 'eyes' ? 11 : feat === 'nose' ? 7.7 : 8.5;
	const arr = out.pixels;
	const tone = toneFor(library, target);
	for (let y = Math.max(0, Math.floor(ty - radiusY - 4)); y <= Math.min(height - 1, Math.ceil(ty + radiusY)); y++) {
		const dy = y - ty;
		for (let x = Math.max(0, Math.floor(tx - radiusX - 17)); x <= Math.min(width - 1, Math.ceil(tx + radiusX + 17)); x++) {
			const i = y * width + x;
			if (!get(out.skin, i))
				continue;
			const side = x < center(a.eyes) ? 0 : 1;
			const ex = aEye ? a.eyes[side] : tx;
			const dx = x - ex;
			const norm = Math.hypot(dx / radiusX, (dy + (aEye ? 3.8 : 0)) / radiusY);
			const weight = 1 - smooth((norm - 0.66) / 0.35);
			if (weight < 0.02)
				continue;
			const fx = Math.round(aEye ? b.eyes[side] + dx : sx + dx * clamp(span(b.eyes) / span(a.eyes), 0.87, 1.16));
			const fy = Math.round(sy + dy);
			if (fx < 0 || fx >= width || fy < 0 || fy >= height)
				continue;
			const j = fy * width + fx;
			if (!get(source.mask, j))
				continue;
			const original = color(source.master, 4 * j), dest = color(arr, 4 * i);
			const retint = mappedTone(original, source.tone, tone);
			const aperture = aEye ? (1 - smooth((Math.abs(dx) - 4.6) / 2.3)) * (1 - smooth((Math.abs(dy) - 1.9) / 2)) : 0;
			const ink = 1 - smooth((luminance(original) - 20) / 31);
			const preserve = Math.max(aperture, ink * 0.84);
			const tinted = mixRgb(retint, original, preserve);
			const feature = aEye ? shadeBrow(source, j, original, tinted, hairColor) : tinted;
			setColor(arr, 4 * i, mixRgb(dest, feature, weight));
		}
	}
};
// Limit exposed neck to seven pixels on generated game-size sprites.
const fittedNeckRows = 14;
const fitNeck = function (pixels: PixelBuffer, marks: FemalePortraitLandmarks): PixelBuffer {
	const neckRows = marks.neck - marks.chin;
	if (neckRows <= fittedNeckRows)
		return pixels;
	const fit = new Uint8ClampedArray(pixels.length);
	const stride = width * 4;
	const neckStart = (marks.chin + 1) * stride;
	fit.set(pixels.subarray(0, neckStart));
	for (let y = marks.chin + 1; y < height; y++) {
		const sourceY = marks.chin + Math.round((y - marks.chin) * neckRows / fittedNeckRows);
		if (sourceY >= height)
			break;
		fit.set(pixels.subarray(sourceY * stride, (sourceY + 1) * stride), y * stride);
	}
	return fit;
};
const compose = function (library: FemalePortraitLibrary, recipe: FemalePortraitRecipe): PixelBuffer {
	const base = requireEntry(library, recipe.head);
	const fittedHair = requireEntry(library, recipe.hair === originalHair[base.id] ? base.id : recipe.hair);
	const out = layHair(library, base, fittedHair, recipe.hairColor);
	if (base.id !== fittedHair.id)
		sealTempleJoins(out, base.marks);
	tintHairLayout(out, base, fittedHair, recipe.hairColor);
	for (const part of ['eyes', 'nose', 'mouth'] as const)
		mixFeature(library, out, base, requireEntry(library, recipe[part]), part, recipe.hairColor);
	return isOriginal(recipe) ? out.pixels : fitNeck(out.pixels, base.marks);
};
type EyeLayout = {
	readonly litSide: Side;
	readonly white: Color;
};
const paletteFor = function (base: Entry, recipe: FemalePortraitRecipe, eyes: EyeLayout | undefined) {
	const skin = base.id === 'F05' || base.id === 'F06' ? skinFair : base.skinPalette;
	// Reserve tinted iris pigments for the aperture instead of letting the
	// nearest-color pass map an entire row of eye pixels to the iris color.
	const eyeColors = eyes
		? [eyes.white]
		: [[231, 205, 192] as const, iris[recipe.eyes]];
	const swatches = new Map<number, Color>();
	const add = function (raw: Color) {
		const rgb = rounded(raw);
		const k = (rgb[0] << 16) | (rgb[1] << 8) | rgb[2];
		swatches.set(k, rgb);
	};
	[eyeInk, ...skin, ...eyeColors, [145, 66, 63] as const].forEach(add);
	const face = [...swatches.values()];
	hairPalettes[recipe.hairColor].forEach(add);
	const reserved = eyes ? 1 : 0;
	if (swatches.size + reserved > 15)
		throw new Error('Palette overflow');
	return { palette: [...swatches.values()], face };
};
const closest = function (rgb: Color, colors: readonly Color[]): Color {
	let best = get(colors, 0), lowest = Infinity;
	const l = luminance(rgb), w = rgb[0] - rgb[1], c = rgb[2] - rgb[1];
	for (const p of colors) {
		const dl = l - luminance(p), dw = w - (p[0] - p[1]), dc = c - (p[2] - p[1]);
		const d = 2.1 * dl * dl + 0.8 * dw * dw + 0.95 * dc * dc;
		if (d < lowest) {
			best = p;
			lowest = d;
		}
	}
	return best;
};
const downsample = function (pixels: PixelBuffer): PixelBuffer {
	const result = new Uint8ClampedArray(nativeWidth * nativeHeight * 4);
	for (let y = 0; y < nativeHeight; y++)
		for (let x = 0; x < nativeWidth; x++) {
			let r = 0, g = 0, b = 0, a = 0;
			for (let dy = 0; dy < 2; dy++)
				for (let dx = 0; dx < 2; dx++) {
					const i = ((2 * y + dy) * width + 2 * x + dx) * 4, weight = get(pixels, i + 3);
					r += get(pixels, i) * weight;
					g += get(pixels, i + 1) * weight;
					b += get(pixels, i + 2) * weight;
					a += weight;
				}
			if (a >= 510)
				setColor(result, (y * nativeWidth + x) * 4, [r / a, g / a, b / a]);
		}
	return result;
};
const openingLight = function (master: PixelBuffer, x: number, y: number, side: Side): number {
	let bright = 0;
	for (let dx = 2; dx <= 5; dx++)
		for (let dy = -1; dy <= 1; dy++) {
			const offset = 4 * ((y + dy) * width + x + dx * side);
			if (!get(master, offset + 3))
				continue;
			const rgb = color(master, offset);
			bright = Math.max(bright, luminance(rgb) - 0.6 * Math.max(0, rgb[0] - rgb[2] - 30) - dx);
		}
	return bright;
};
const pairOpening = function (donor: Entry, side: Side): number {
	const [left, right, y] = donor.marks.eyes;
	// Choose the stronger shared opening, not the brighter side of each eye.
	// Mirroring the white/iris order makes centered pupils appear divergent.
	return Math.min(openingLight(donor.master, left, y, side), openingLight(donor.master, right, y, side));
};
const pairedEyeLayout = function (donor: Entry): EyeLayout | undefined {
	if (!accentedEyes.has(donor.id))
		return undefined;
	const left = pairOpening(donor, -1), right = pairOpening(donor, 1);
	return { litSide: right > left + 5 ? 1 : -1, white: Math.max(left, right) >= 108 ? eyeWhite : quietEyeWhite };
};
const restoreEyeOpening = function (
	output: PixelBuffer, raw: PixelBuffer, anchors: Eyes, eyeId: FemaleDonor,
	layout: EyeLayout | undefined, facePalette: readonly Color[],
): void {
	const y = Math.floor(anchors[2] / 2);
	for (const centerX of [anchors[0], anchors[1]]) {
		const x = Math.floor(centerX / 2);
		const center = (y * nativeWidth + x) * 4;
		if (!get(output, center + 3))
			continue;
		if (!layout) {
			for (const i of [center - 4, center, center + 4]) {
				if (get(raw, i + 3)) setColor(output, i, closest(color(raw, i), facePalette));
			}
			continue;
		}
		const { litSide, white } = layout;
		const light = center + 4 * litSide, accent = center - 4 * litSide;
		setColor(output, center, rounded(eyeInk));
		if (get(output, accent + 3))
			setColor(output, accent, rounded(iris[eyeId]));
		if (get(output, light + 3))
			setColor(output, light, rounded(white));
	}
};
export const renderFemalePortrait = function (library: FemalePortraitLibrary, recipe: FemalePortraitRecipe): PixelBuffer {
	const base = requireEntry(library, recipe.head);
	const master = compose(library, recipe);
	const raw = downsample(master);
	const eyes = pairedEyeLayout(requireEntry(library, recipe.eyes));
	const { palette, face } = paletteFor(base, recipe, eyes);
	const output = new Uint8ClampedArray(raw.length);
	for (let i = 0; i < raw.length; i += 4)
		if (get(raw, i + 3))
			setColor(output, i, closest(color(raw, i), palette));
	restoreEyeOpening(output, raw, base.marks.eyes, recipe.eyes, eyes, face);
	return output;
};
