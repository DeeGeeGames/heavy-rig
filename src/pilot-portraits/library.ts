import { donors, height, layerOrder, width, type LayerName, type Layers, type PortraitLibrary, type RGB } from './model';

const skinRamps = [
	[[66,32,32], [104,51,52], [145,66,41], [173,79,47], [188,92,56], [227,140,97], [251,192,142]],
	[[109,50,51], [155,76,76], [193,98,76], [229,119,86], [244,139,104], [252,168,132], [253,209,172]],
	[[101,50,42], [156,82,75], [209,115,70], [233,135,80], [244,152,95], [252,190,137], [253,205,153]],
	[[114,52,50], [174,91,92], [221,120,89], [247,144,105], [251,156,115], [253,187,146], [254,193,152]],
	[[69,34,40], [95,49,55], [130,60,43], [158,73,46], [182,89,56], [226,135,90], [251,182,132]],
	[[116,63,58], [161,92,76], [204,119,80], [234,146,93], [246,163,109], [248,186,138], [248,201,160]],
	[[110,55,58], [145,71,65], [184,91,65], [205,106,73], [226,125,86], [245,160,117], [247,181,143]],
	[[129,65,63], [171,89,86], [211,111,81], [232,129,93], [243,145,106], [250,168,130], [250,188,153]],
] as const satisfies readonly (readonly RGB[])[];

const readAtlas = async function (name: string): Promise<readonly Layers[]> {
	const image = new Image();
	image.src = `./assets/pilots/${name}.png`;
	await image.decode();
	if (image.naturalWidth !== width * donors.length || image.naturalHeight !== height * layerOrder.length) {
		throw new Error(`Unexpected dimensions for the ${name} pilot portrait atlas`);
	}
	const canvas = document.createElement('canvas');
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('Pilot portrait atlas canvas unavailable');
	context.drawImage(image, 0, 0);
	return donors.map(function (donor): Layers {
		const tile = function (part: LayerName) {
			return context.getImageData(donor * width, layerOrder.indexOf(part) * height, width, height).data;
		};
		return { base: tile('base'), eyes: tile('eyes'), nose: tile('nose'), mouth: tile('mouth'), hair: tile('hair'), facial: tile('facial') };
	});
};

let library: Promise<PortraitLibrary> | undefined;
export const loadPortraitLibrary = function (): Promise<PortraitLibrary> {
	library ??= Promise.all([readAtlas('portrait-layers'), readAtlas('portrait-coverage')])
		.then(function ([art, masks]) { return { art, masks, ramps: skinRamps }; })
		.catch(function (error: unknown) { library = undefined; throw error; });
	return library;
};
