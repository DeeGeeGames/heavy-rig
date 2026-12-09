import { createOrbitDisc } from './orbit-plate';
import { randomSource, type PlanetDefinition } from './universe';

export const BRIDGE_WIDTH = 384;
export const BRIDGE_HEIGHT = 256;

const canvasAt = function (width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
};

const paintStars = function (canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	ctx.fillStyle = '#101827';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	const next = randomSource(347943);
	for (let i = 0; i < 72; i++) {
		ctx.fillStyle = next() < .22 ? '#a7b5b6' : '#637887';
		ctx.fillRect(Math.floor(next() * canvas.width), Math.floor(next() * canvas.height), 1, 1);
	}
};

export const mountBridgeViewport = function (canvas: HTMLCanvasElement, signal: AbortSignal) {
	const ctx = canvas.getContext('2d');
	const deck = canvasAt(BRIDGE_WIDTH, BRIDGE_HEIGHT);
	const stars = canvasAt(BRIDGE_WIDTH, 92);
	paintStars(stars);
	const aperture = new Path2D();
	// Trace the plate's window in native pixels, including the navigation
	// table's projection and console lamps that sit in front of the glass.
	aperture.moveTo(55, 11);
	aperture.lineTo(329, 11);
	aperture.lineTo(346, 27);
	aperture.lineTo(346, 41);
	aperture.lineTo(339, 68);
	aperture.lineTo(332, 83);
	aperture.lineTo(326, 90.5);
	aperture.lineTo(290, 90.5);
	aperture.lineTo(290, 83);
	aperture.lineTo(273, 83);
	aperture.lineTo(273, 90.5);
	aperture.lineTo(201, 90.5);
	aperture.lineTo(196, 89);
	aperture.lineTo(187, 89);
	aperture.lineTo(183, 90.5);
	aperture.lineTo(111, 90.5);
	aperture.lineTo(111, 83);
	aperture.lineTo(96, 83);
	aperture.lineTo(96, 90.5);
	aperture.lineTo(57, 90.5);
	aperture.lineTo(49, 81);
	aperture.lineTo(41, 63);
	aperture.lineTo(36, 46);
	aperture.lineTo(34, 33);
	aperture.lineTo(35, 27);
	aperture.closePath();
	let dirty = true;
	let loaded = false;
	let planetId: PlanetDefinition['id'] | undefined;
	let globe: HTMLCanvasElement | undefined;
	let lastX: number | undefined;
	let lastY: number | undefined;
	let lastStarX: number | undefined;

	const plate = new Image();
	plate.addEventListener('load', function () {
		const raster = deck.getContext('2d');
		if (!raster) return;
		raster.imageSmoothingEnabled = false;
		raster.drawImage(plate, 0, 0, deck.width, deck.height);
		loaded = true;
		dirty = true;
	}, { once: true, signal });
	plate.src = './assets/bridge/wayfarer.webp';

	return {
		setPlanet: function (planet: PlanetDefinition | undefined) {
			if (planet?.id === planetId) return;
			planetId = planet?.id;
			globe = undefined;
			if (planet && ctx) {
				const { size, pixels } = createOrbitDisc(planet);
				globe = canvasAt(size, size);
				globe.getContext('2d')?.putImageData(new ImageData(pixels, size, size), 0, 0);
			}
			dirty = true;
		},
		draw: function (milliseconds: number) {
			if (!ctx) return;
			// Keep motion on whole native pixels and repaint only when an offset changes.
			const x = globe ? 146 + Math.round(5 * Math.sin(milliseconds / 6500)) : 0;
			const y = globe ? 14 + Math.round(2 * Math.cos(milliseconds / 6500)) : 0;
			const starX = globe ? 0 : -(Math.floor(milliseconds / 1000) % stars.width);
			if (!dirty && x === lastX && y === lastY && starX === lastStarX) return;
			dirty = false;
			lastX = x;
			lastY = y;
			lastStarX = starX;
			ctx.fillStyle = '#0c131d';
			ctx.fillRect(0, 0, BRIDGE_WIDTH, BRIDGE_HEIGHT);
			if (loaded) ctx.drawImage(deck, 0, 0);
			ctx.save();
			ctx.clip(aperture);
			ctx.drawImage(stars, starX, 0);
			if (starX < 0) ctx.drawImage(stars, starX + stars.width, 0);
			if (globe) ctx.drawImage(globe, x, y);
			ctx.restore();
		},
	};
};
