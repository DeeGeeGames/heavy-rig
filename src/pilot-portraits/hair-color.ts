import { at, type RGB } from './model';

export const hairColors = ['black', 'brown', 'auburn', 'blond', 'gray', 'silver'] as const;
export type HairColor = typeof hairColors[number];

export const hairPalettes: Readonly<Record<HairColor, readonly [RGB, RGB, RGB, RGB]>> = {
	black: [[29, 22, 37], [49, 36, 58], [79, 59, 83], [122, 95, 121]],
	brown: [[42, 27, 32], [77, 46, 41], [118, 74, 57], [169, 116, 83]],
	auburn: [[56, 28, 36], [108, 49, 34], [168, 76, 37], [227, 134, 63]],
	blond: [[76, 49, 41], [130, 89, 55], [192, 145, 83], [247, 206, 135]],
	gray: [[48, 39, 52], [81, 68, 81], [131, 118, 125], [181, 167, 164]],
	silver: [[67, 59, 76], [124, 113, 128], [181, 173, 180], [235, 228, 220]],
};

type LightRange = readonly [shadow: number, highlight: number];

const luminance = function ([r, g, b]: RGB): number {
	return 0.29 * r + 0.56 * g + 0.15 * b;
};

export const mixRgb = function (a: RGB, b: RGB, t: number): RGB {
	return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};

// Normalize against each source feature's own lighting. A dark donor must
// still have highlights when rendered blond, and a silver donor can go dark.
export const pigmentLightRange = function (
	pixels: Uint8ClampedArray, isPigment: (offset: number) => boolean,
): LightRange {
	const histogram = new Uint16Array(256);
	let count = 0;
	for (let i = 0; i < pixels.length; i += 4) {
		if (!at(pixels, i + 3) || !isPigment(i)) continue;
		const light = Math.round(luminance([at(pixels, i), at(pixels, i + 1), at(pixels, i + 2)]));
		histogram[light] = at(histogram, light) + 1;
		count++;
	}
	if (!count) return [0, 255];
	const percentile = function (fraction: number): number {
		let seen = 0;
		for (let light = 0; light < histogram.length; light++) {
			seen += at(histogram, light);
			if (seen >= fraction * count) return light;
		}
		return 255;
	};
	return [percentile(0.06), percentile(0.94)];
};

export const shadeHair = function (rgb: RGB, range: LightRange, color: HairColor, lightScale = 1): RGB {
	const [shadow, highlight] = range;
	const light = Math.min(1, Math.max(0, (luminance(rgb) - shadow) / Math.max(12, highlight - shadow)));
	const ramp = hairPalettes[color];
	const shade = (ramp.length - 1) * light * lightScale;
	return mixRgb(at(ramp, Math.floor(shade)), at(ramp, Math.ceil(shade)), shade % 1);
};
