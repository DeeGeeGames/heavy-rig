import type { Pilot } from '../pilots';
import { ref } from 'lit-html/directives/ref.js';
import { composePortrait } from './compose';
import { renderFemalePortrait } from './female';
import { loadFemalePortraitLibrary } from './female-library';
import { femalePortraitRecipe, portraitRecipe, type PortraitId } from './identity';
import { loadPortraitLibrary } from './library';
import { height, width } from './model';
import { dressPortrait, loadOutfits, outfitFitFor, outfitFor } from './outfits';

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
	return composePortrait(library, portraitRecipe(id));
};

const portraitSurface = function () {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	// PNG encoding reads these CPU-authored pixels back immediately. Keep it
	// on a software canvas so it doesn't wait for the game's WebGL command queue.
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (!context) throw new Error('Pilot portrait canvas unavailable');
	return context;
};

const renderPortrait = async function (pilot: GeneratedPortraitPilot): Promise<string> {
	const [pixels, clothes] = await Promise.all([portraitPixels(pilot), loadOutfits()]);
	const head = portraitSurface();
	head.putImageData(new ImageData(pixels, width, height), 0, 0);
	const outfit = outfitFor(pilot.id);
	if (!clothes || !outfit) return head.canvas.toDataURL('image/png');
	const portrait = portraitSurface();
	dressPortrait(portrait, head.canvas, clothes, outfit, outfitFitFor(pilot.id, pilot.gender));
	const url = portrait.canvas.toDataURL('image/png');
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
			// A face without its outfit is temporary. Retry when this row re-enters view.
			if (!portraits.has(pilot.id)) return;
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
