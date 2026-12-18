import type { HairColor } from './hair-color';

export const width = 96;
export const height = 112;
export const portraitWidth = width / 2;
export const portraitHeight = height / 2;

export const donors = [0, 1, 2, 3, 4, 5, 6, 7] as const;
export type Donor = typeof donors[number];
export const layerOrder = ['base', 'eyes', 'nose', 'mouth', 'hair', 'facial'] as const;
export type LayerName = typeof layerOrder[number];
export type RGB = readonly [number, number, number];
export type Point = readonly [number, number];
export type Layers = Readonly<Record<LayerName, Uint8ClampedArray>>;

export interface PortraitRecipe {
	readonly base: Donor;
	readonly eyes: Donor;
	readonly nose: Donor;
	readonly mouth: Donor;
	readonly hair: Donor | -1;
	readonly facial: Donor | -1;
	readonly hairColor: HairColor;
}
export interface PortraitLibrary {
	readonly art: readonly Layers[];
	// Red marks a feature's original pixels, green its opacity on another head,
	// and blue how much of its edge takes the receiving head's skin tone.
	readonly masks: readonly Layers[];
	readonly ramps: readonly (readonly RGB[])[];
}

// Registration points in the 96 × 112 source art, in atlas column order.
export const anchors = [
	{ x: 47.5, y: 50.5, s: 1, noseY: 66, mouthY: 75 },
	{ x: 49, y: 50.2, s: 1.025, noseY: 66, mouthY: 75 },
	{ x: 48.2, y: 48, s: 1.055, noseY: 64, mouthY: 73 },
	{ x: 49, y: 50.3, s: 1.045, noseY: 65, mouthY: 74 },
	{ x: 47.5, y: 49, s: 1.06, noseY: 64, mouthY: 73 },
	{ x: 48.5, y: 49, s: .93, noseY: 65, mouthY: 73.5 },
	{ x: 49, y: 50, s: .98, noseY: 68, mouthY: 75 },
	{ x: 49, y: 49, s: .98, noseY: 65, mouthY: 73 },
] as const;
// Left pupil X, right pupil X and the row of the eye opening.
export const pupils = [
	[35, 59, 50], [37, 61, 50], [36, 61, 48], [37, 61, 49],
	[34, 61, 49], [37, 60, 49], [37, 61, 50], [37, 61, 49],
] as const;

export const at = function <T>(values: ArrayLike<T>, index: number): T {
	const value = values[index];
	if (value === undefined) throw new RangeError(`Invalid portrait sample at ${index}`);
	return value;
};
