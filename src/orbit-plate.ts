import { Color, DataTexture, LinearFilter, SRGBColorSpace } from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import type { Biome } from './campaign-types';
import { randomSource, type PlanetDefinition } from './universe';

export const orbitalPlanetSeed = function (planet: Pick<PlanetDefinition, 'x' | 'y'>): number {
	return Math.imul(Math.round(planet.x * 100), 65537) + Math.round(planet.y * 100);
};

const unit = function (value: number) { return Math.max(0, Math.min(1, value)); };
const soft = function (from: number, to: number, value: number) {
	const t = unit((value - from) / (to - from));
	return t * t * (3 - 2 * t);
};
const mixRgb = function (base: number, tint: number, t: number) {
	const r = (base >> 16) * (1 - t) + (tint >> 16) * t;
	const g = (base >> 8 & 255) * (1 - t) + (tint >> 8 & 255) * t;
	const b = (base & 255) * (1 - t) + (tint & 255) * t;
	return Math.round(r) * 65536 + Math.round(g) * 256 + Math.round(b);
};

const sky = 0x101827;
const planetColors = {
	badlands: [0x322e40, 0x51404a, 0x7c594f, 0xa2775f, 0xc19b78, 0xe1c49b],
	volcanic: [0x251e2b, 0x4d3138, 0x79413e, 0xaf5b41, 0xdf8855, 0xf6bf78],
	tundra: [0x273751, 0x405575, 0x6691ae, 0x9dbdd1, 0xc9dde3, 0xf0f1e3],
	wetlands: [0x193641, 0x22545c, 0x437978, 0x739888, 0xa1b394, 0xd6d9a8],
	forest: [0x212e35, 0x304b42, 0x456746, 0x6f8a5c, 0x9da87a, 0xcbd1a3],
	steppe: [0x3b3440, 0x60504a, 0x8c7652, 0xb59a5d, 0xd3bd77, 0xe8d9a0],
	crystal: [0x2c253e, 0x493852, 0x65547b, 0x8f7a9d, 0xb7a9c5, 0xdcd0e0],
} as const;

// All three shots sample the same broad pigments and cloud strokes on a
// sphere. Neither the terrain nor the light is quantized to a pixel palette.
const createOrbitalRelief = function (biome: Biome, seed: number) {
	const noise = new SimplexNoise({ random: randomSource(seed) });
	const colors = planetColors[biome];
	const swatches = colors.map(function (color) { return new Color(color); });
	const blended = new Color();
	const ramp = Array.from({ length: 256 }, function (_, index) {
		const at = index * (colors.length - 1) / 255, band = Math.floor(at);
		return blended.copy(swatches[band] ?? blended).lerp(swatches[band + 1] ?? blended, at - band).getHex();
	});
	const air = mixRgb(colors[5], 0xa0b7c2, .48);
	const clouds = mixRgb(colors[5], 0xe0e4db, .37);
	const cloudStrength = biome === 'volcanic' ? .12 : .37;
	return {
		air,
		colorAt: function (nx: number, ny: number, depth: number, y: number) {
			const x = Math.atan2(nx, depth) * 5;
			const land = noise.noise(x, y), rock = noise.noise(2.8 * x + land, 3.2 * y);
			const brush = noise.noise(6.3 * x + rock, 7.1 * y - .4 * land);
			const relief = .5 + .32 * land + .15 * rock + .045 * brush;
			const front = noise.noise(1.5 * x + land, 5.4 * y + 1.9 * land) + .13 * brush;
			const light = unit(.57 - .59 * nx - .54 * ny + .45 * depth);
			const value = .03 + .48 * light + .35 * relief + (biome === 'tundra' ? .12 : 0);
			let color = ramp[Math.round(255 * unit(value))] ?? colors[0];
			if (biome === 'volcanic') {
				const seam = (1 - soft(.016, .09, Math.abs(rock + .19 * brush))) * soft(-.23, .25, land);
				if (seam > 0) color = mixRgb(color, 0xe99a59, seam * (.28 + .33 * light));
			}
			if (front > .07) color = mixRgb(color, clouds, cloudStrength * soft(.07, .86, front) * (.25 + .75 * light));
			const haze = (1 - soft(.02, .29, depth)) * (.16 + .48 * light);
			return haze > 0 ? mixRgb(color, air, haze) : color;
		},
	};
};

export const ORBIT_DISC_SIZE = 94;

// The disc's backing size is independent of its logical size on the bridge.
export const createOrbitDisc = function (planet: PlanetDefinition, scale = 1) {
	const size = ORBIT_DISC_SIZE * scale, radius = (ORBIT_DISC_SIZE - 2) * scale / 2;
	const relief = createOrbitalRelief(planet.biome, orbitalPlanetSeed(planet));
	const pixels = new Uint8ClampedArray(size * size * 4);
	for (let y = 0; y < size; y++) {
		const ny = (y + .5 - size / 2) / radius;
		const latitude = Math.asin(Math.max(-1, Math.min(1, ny))) * 5;
		for (let x = 0; x < size; x++) {
			const nx = (x + .5 - size / 2) / radius;
			const square = nx * nx + ny * ny, r = Math.sqrt(square);
			if (r > 1.014) continue;
			const cover = unit(.5 + (1 - r) * radius);
			const color = r < 1 ? relief.colorAt(nx, ny, Math.sqrt(1 - square), latitude) : relief.air;
			const atmosphere = .24 * (1 - soft(1, 1.014, r));
			const offset = (y * size + x) * 4;
			pixels[offset] = color >> 16;
			pixels[offset + 1] = color >> 8 & 255;
			pixels[offset + 2] = color & 255;
			pixels[offset + 3] = 255 * (cover + (1 - cover) * atmosphere);
		}
	}
	return { size, pixels };
};

const paintOrbitalSky = function (pixels: Uint8Array, width: number, height: number, seed: number) {
	const next = randomSource(seed ^ 0x7456d32b);
	for (let offset = 0; offset < pixels.length; offset += 4) {
		pixels[offset] = sky >> 16; pixels[offset + 1] = sky >> 8 & 255;
		pixels[offset + 2] = sky & 255; pixels[offset + 3] = 255;
	}
	for (let i = 0; i < 215; i++) {
		const x = next() * (width - 2) + 1, y = next() * (height - 2) + 1;
		const bright = next();
		for (let row = Math.floor(y); row < y + 1; row++) {
			for (let column = Math.floor(x); column < x + 1; column++) {
				const offset = ((height - 1 - row) * width + column) * 4;
				const weight = (1 - Math.abs(column - x)) * (1 - Math.abs(row - y)) * (.55 + .45 * bright);
				const color = mixRgb(sky, bright > .78 ? 0xb5c3c2 : 0x7393a2, weight);
				pixels[offset] = color >> 16; pixels[offset + 1] = color >> 8 & 255; pixels[offset + 2] = color & 255;
			}
		}
	}
};

export const createOrbitPlate = function (biome: Biome, seed: number, view: 'descent' | 'broadside' = 'descent') {
	// Keep the existing logical crop and horizon on a denser backing texture.
	const scale = 1.75, broadside = view === 'broadside';
	const width = 448 * scale, height = 512 * scale;
	const relief = createOrbitalRelief(biome, seed);
	const globeRadius = (broadside ? 820 : 390) * scale;
	const centerX = width * (broadside ? .07 : .33), centerY = 178 * scale + globeRadius;
	const pixels = new Uint8Array(width * height * 4);
	paintOrbitalSky(pixels, width, height, seed);
	const hazeWidth = broadside ? .004 : .009;
	for (let y = Math.max(0, Math.floor(centerY - globeRadius * (1 + hazeWidth))); y < height; y++) {
		const ny = (y - centerY) / globeRadius;
		const latitude = Math.asin(Math.max(-1, Math.min(1, ny))) * 5;
		for (let x = 0; x < width; x++) {
			const nx = (x - centerX) / globeRadius;
			const square = nx * nx + ny * ny, r = Math.sqrt(square);
			if (r > 1 + hazeWidth) continue;
			const offset = ((height - 1 - y) * width + x) * 4;
			const cover = unit(.5 + (1 - r) * globeRadius);
			const surface = r < 1 ? relief.colorAt(nx, ny, Math.sqrt(1 - square), latitude) : relief.air;
			const air = .27 * (1 - soft(1, 1 + hazeWidth, r));
			const backdrop = (pixels[offset] ?? 0) * 65536 + (pixels[offset + 1] ?? 0) * 256 + (pixels[offset + 2] ?? 0);
			const color = cover === 1 ? surface : mixRgb(backdrop, surface, cover + (1 - cover) * air);
			pixels[offset] = color >> 16; pixels[offset + 1] = color >> 8 & 255; pixels[offset + 2] = color & 255;
		}
	}
	const texture = new DataTexture(pixels, width, height);
	texture.repeat.y = .5; texture.offset.y = .5;
	texture.colorSpace = SRGBColorSpace; texture.minFilter = texture.magFilter = LinearFilter; texture.needsUpdate = true;
	return texture;
};
