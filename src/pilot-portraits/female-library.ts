import {
	createFemalePortraitLibrary, femaleDonors, type FemalePortraitLibrary, type FemalePortraitSource,
} from './female';
import { femaleLandmarks } from './female-landmarks';
import { height, portraitHeight, portraitWidth, width } from './model';

const readFemaleAtlas = async function (): Promise<FemalePortraitLibrary> {
	const image = new Image();
	image.src = './assets/pilots/female-portrait-atlas.png';
	await image.decode();
	if (image.naturalWidth !== width * femaleDonors.length || image.naturalHeight !== height + portraitHeight) {
		throw new Error('Unexpected dimensions for the female pilot portrait atlas');
	}
	const canvas = document.createElement('canvas');
	canvas.width = image.naturalWidth;
	canvas.height = image.naturalHeight;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('Female pilot portrait atlas canvas unavailable');
	context.drawImage(image, 0, 0);
	return createFemalePortraitLibrary(femaleDonors.map(function (id, column): FemalePortraitSource {
		const x = column * width;
		return {
			id,
			marks: femaleLandmarks[id],
			master: context.getImageData(x, 0, width, height).data,
			native: context.getImageData(x, height, portraitWidth, portraitHeight).data,
		};
	}));
};

let library: Promise<FemalePortraitLibrary> | undefined;
export const loadFemalePortraitLibrary = function (): Promise<FemalePortraitLibrary> {
	library ??= readFemaleAtlas().catch(function (error: unknown) { library = undefined; throw error; });
	return library;
};
