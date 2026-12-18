import { JUMP_WINDOW_CENTER, paintJumpStars, type BridgeJumpFrame } from './bridge-jump';
import { createOrbitDisc, ORBIT_DISC_SIZE } from './orbit-plate';
import { randomSource, type PlanetDefinition } from './universe';

export const BRIDGE_WIDTH = 384;
export const BRIDGE_HEIGHT = 256;
// Half the plate resolution keeps the navigation table and small lamps
// distinct while the sky, jump and station cues use the same pixel grid.
export const BRIDGE_SCALE = 2;

const skyHeight = 92;
const snap = function (value: number) { return Math.round(value * BRIDGE_SCALE) / BRIDGE_SCALE; };
const orbitX = function (milliseconds: number) { return snap(146 + 5 * Math.sin(milliseconds / 6500)); };
const orbitY = function (milliseconds: number) { return snap(14 + 2 * Math.cos(milliseconds / 6500)); };
const mix = function (from: number, to: number, t: number) { return from + (to - from) * t; };

const canvasAt = function (width: number, height: number) {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	return canvas;
};

const paintStars = function (canvas: HTMLCanvasElement) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	ctx.scale(BRIDGE_SCALE, BRIDGE_SCALE);
	ctx.fillStyle = '#101827';
	ctx.fillRect(0, 0, BRIDGE_WIDTH, skyHeight);
	const next = randomSource(347943);
	for (let i = 0; i < 72; i++) {
		const bright = next() < .22;
		const x = next() * BRIDGE_WIDTH, y = next() * skyHeight;
		ctx.fillStyle = bright ? '#a7b5b6' : '#637887';
		const size = bright ? 1 : .5;
		ctx.fillRect(snap(x), snap(y), size, size);
	}
};

export const mountBridgeViewport = function (canvas: HTMLCanvasElement, signal: AbortSignal) {
	const ctx = canvas.getContext('2d');
	ctx?.scale(BRIDGE_SCALE, BRIDGE_SCALE);
	if (ctx) ctx.imageSmoothingEnabled = false;
	const stars = canvasAt(BRIDGE_WIDTH * BRIDGE_SCALE, skyHeight * BRIDGE_SCALE);
	paintStars(stars);
	let dirty = true;
	let loaded = false;
	let planetId: PlanetDefinition['id'] | undefined;
	let globe: HTMLCanvasElement | undefined;
	let lastX: number | undefined;
	let lastY: number | undefined;
	let lastStarX: number | undefined;

	const plate = new Image();
	const deck = canvasAt(canvas.width, canvas.height);
	plate.addEventListener('load', function () {
		const raster = deck.getContext('2d');
		if (!raster) return;
		raster.drawImage(plate, 0, 0, deck.width, deck.height);
		raster.scale(BRIDGE_SCALE, BRIDGE_SCALE);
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
		raster.globalCompositeOperation = 'destination-out';
		raster.fill(aperture);
		loaded = true;
		dirty = true;
	}, { once: true, signal });
	plate.src = './assets/bridge/wayfarer.webp';

	const drawDeck = function (target: CanvasRenderingContext2D) {
		if (loaded) target.drawImage(deck, 0, 0, BRIDGE_WIDTH, BRIDGE_HEIGHT);
		else {
			target.fillStyle = '#0c131d';
			target.fillRect(0, skyHeight, BRIDGE_WIDTH, BRIDGE_HEIGHT - skyHeight);
		}
	};
	const drawStars = function (target: CanvasRenderingContext2D, x: number) {
		target.drawImage(stars, x, 0, BRIDGE_WIDTH, skyHeight);
		if (x < 0) target.drawImage(stars, x + BRIDGE_WIDTH, 0, BRIDGE_WIDTH, skyHeight);
	};

	return {
		setPlanet: function (planet: PlanetDefinition | undefined) {
			if (planet?.id === planetId) return;
			planetId = planet?.id;
			globe = undefined;
			if (planet && ctx) {
				const { size, pixels } = createOrbitDisc(planet, BRIDGE_SCALE);
				globe = canvasAt(size, size);
				globe.getContext('2d')?.putImageData(new ImageData(pixels, size, size), 0, 0);
			}
			dirty = true;
		},
		draw: function (milliseconds: number) {
			if (!ctx) return;
			const x = globe ? orbitX(milliseconds) : 0;
			const y = globe ? orbitY(milliseconds) : 0;
			const starX = globe ? 0 : -snap(milliseconds / 1000 % BRIDGE_WIDTH);
			if (!dirty && x === lastX && y === lastY && starX === lastStarX) return;
			dirty = false;
			lastX = x;
			lastY = y;
			lastStarX = starX;
			drawStars(ctx, starX);
			if (globe) ctx.drawImage(globe, x, y, ORBIT_DISC_SIZE, ORBIT_DISC_SIZE);
			drawDeck(ctx);
		},
		drawJump: function (frame: BridgeJumpFrame, milliseconds: number) {
			if (!ctx) return;
			dirty = true;
			if (frame.orbitSky < 1) paintJumpStars(ctx, frame);
			if (frame.orbitSky > 0) {
				ctx.globalAlpha = frame.orbitSky;
				drawStars(ctx, 0);
				ctx.globalAlpha = 1;
			}
			if (globe && frame.growth > 0) {
				const diameter = Math.max(1, snap(ORBIT_DISC_SIZE * frame.growth)), radius = ORBIT_DISC_SIZE / 2;
				// Keep the approach centered on the trails' vanishing point.
				// The idle drift takes over only as the view pulls back.
				const x = mix(JUMP_WINDOW_CENTER.x, orbitX(milliseconds) + radius, frame.planetSettle);
				const y = mix(JUMP_WINDOW_CENTER.y, orbitY(milliseconds) + radius, frame.planetSettle);
				ctx.drawImage(globe, snap(x - diameter / 2), snap(y - diameter / 2), diameter, diameter);
			}
			drawDeck(ctx);

			const reflection = .28 * frame.streak + .15 * Math.sin(Math.PI * frame.growth);
			if (reflection < .008) return;
			ctx.save();
			ctx.globalCompositeOperation = 'screen';
			const light = ctx.createLinearGradient(0, 83, 0, 166);
			light.addColorStop(0, 'rgb(64 126 220 / 0)');
			light.addColorStop(.14, `rgb(66 134 220 / ${reflection})`);
			light.addColorStop(1, 'rgb(39 83 163 / 0)');
			ctx.fillStyle = light;
			ctx.fillRect(15, 83, 354, 84);
			ctx.restore();
		},
	};
};
