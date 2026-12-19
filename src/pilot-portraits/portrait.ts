import type { Pilot } from '../pilots';
import { ref } from 'lit-html/directives/ref.js';
import { composePortrait } from './compose';
import { renderFemalePortrait } from './female';
import { loadFemalePortraitLibrary } from './female-library';
import { femalePortraitRecipe, portraitRecipe, type PortraitId } from './identity';
import { loadPortraitLibrary } from './library';
import { portraitHeight, portraitWidth } from './model';
import { finishMalePortrait } from './finish';

export const helmetPortrait = './assets/pilots/profile-placeholder.svg';
type PortraitPilot = { readonly id: PortraitId; readonly gender: Pilot['gender'] };
type GeneratedPortraitPilot = { readonly id: PortraitId; readonly gender: Exclude<Pilot['gender'], 'unspecified'> };
const portraits = new Map<PortraitId, string>();
const pending = new Map<PortraitId, Promise<string>>();

const waitForPaint = function (): Promise<void> {
	// Let input and painting run between the first few visible portraits.
	return new Promise<void>(function (resolve) { setTimeout(resolve, 0); });
};

const portraitPixels = async function ({ id, gender }: GeneratedPortraitPilot) {
	if (gender === 'female') {
		const library = await loadFemalePortraitLibrary();
		await waitForPaint();
		return renderFemalePortrait(library, femalePortraitRecipe(id));
	}
	const library = await loadPortraitLibrary();
	await waitForPaint();
	const recipe = portraitRecipe(id);
	return finishMalePortrait(composePortrait(library, recipe), recipe);
};

const renderPortrait = async function (pilot: GeneratedPortraitPilot): Promise<string> {
	const pixels = await portraitPixels(pilot);
	const canvas = document.createElement('canvas');
	canvas.width = portraitWidth;
	canvas.height = portraitHeight;
	// PNG encoding reads these CPU-authored pixels back immediately. Keep it
	// on a software canvas so it doesn't wait for the game's WebGL command queue.
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('Pilot portrait canvas unavailable');
	context.putImageData(new ImageData(pixels, portraitWidth, portraitHeight), 0, 0);
	const url = canvas.toDataURL('image/png');
	// Bound memory across campaigns and long voyages through different hiring boards.
	if (portraits.size >= 128) {
		const oldest = portraits.keys().next();
		if (!oldest.done) portraits.delete(oldest.value);
	}
	portraits.set(pilot.id, url);
	return url;
};

export const cachedPortrait = function ({ id, gender }: PortraitPilot): string | undefined {
	return gender === 'unspecified' ? helmetPortrait : portraits.get(id);
};

const draw = function (pilot: GeneratedPortraitPilot): Promise<string> {
	const { id } = pilot;
	const existing = pending.get(id);
	if (existing) return existing;
	const portrait = renderPortrait(pilot)
		.catch(function () { return helmetPortrait; })
		.finally(function () { pending.delete(id); });
	pending.set(id, portrait);
	return portrait;
};

// Workspace pagination keeps hidden rows in the DOM. Generate art for a row
// when it enters the viewport, and ignore a late result if Lit reuses its image.
let waiting = new WeakMap<HTMLImageElement, GeneratedPortraitPilot>();
const showVisible = function (entries: IntersectionObserverEntry[], observer: IntersectionObserver) {
	for (const { target, isIntersecting } of entries) {
		if (!isIntersecting || !(target instanceof HTMLImageElement) || !target.isConnected || target.closest('[hidden]')) continue;
		const pilot = waiting.get(target);
		if (!pilot) continue;
		const paint = function (url: string) {
			if (waiting.get(target) !== pilot || !target.isConnected || url === helmetPortrait) return;
			target.src = url;
			observer.unobserve(target);
			waiting.delete(target);
		};
		const cached = portraits.get(pilot.id);
		if (cached) paint(cached);
		else void draw(pilot).then(paint);
	}
};

let visibility: IntersectionObserver | undefined;
export const disconnectPilotPortraits = function () {
	visibility?.disconnect();
	visibility = undefined;
	waiting = new WeakMap();
};

export const bindPilotPortrait = function (pilot: PortraitPilot) {
	let image: HTMLImageElement | undefined;
	return ref(function (element) {
		if (image) {
			visibility?.unobserve(image);
			waiting.delete(image);
		}
		image = element instanceof HTMLImageElement ? element : undefined;
		if (!image) return;
		const cached = cachedPortrait(pilot);
		const source = cached ?? helmetPortrait;
		if (image.getAttribute('src') !== source) image.src = source;
		if (cached || pilot.gender === 'unspecified') return;
		waiting.set(image, { id: pilot.id, gender: pilot.gender });
		visibility ??= new IntersectionObserver(showVisible);
		visibility.observe(image);
	});
};
