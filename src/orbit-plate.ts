import { DataTexture, NearestFilter, SRGBColorSpace } from 'three';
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
const stroke = function (distance: number, core: number, edge: number) { return 1 - soft(core, edge, Math.abs(distance)); };

interface PlanetPaint {
	shadow: number;
	air: number;
	cloud: number;
	cloudStrength: number;
	orbitYaw?: number;
	pigment: (x: number, y: number, land: number, brush: number) => number;
}

// Give each biome a composition that survives the bridge's small window.
// Texture breaks up the boundaries without becoming the geography itself.
const planetPaint: Record<Biome, PlanetPaint> = {
	badlands: {
		shadow: 0x292038, air: 0xffc281, cloud: 0xffdfa2, cloudStrength: .29, orbitYaw: -.23,
		pigment: function (x, y, land, brush) {
			// A dark, layered escarpment above the open ochre basin.
			const cut = x + .46 * y + .17 * Math.sin(3.7 * y + .3) + .17 * land + .042 * brush;
			const upland = mixRgb(0x933f43, 0xec885b, .53 + .29 * land + .13 * brush);
			const basin = mixRgb(0xce6243, 0xffbc6e, .66 + .18 * land + .11 * brush);
			const bluff = mixRgb(0x51283f, 0x963e47, .49 + .22 * land + .22 * brush);
			const terrace = stroke(cut + .19 + .03 * brush, .005, .052) * .33;
			return mixRgb(mixRgb(upland, basin, soft(-.12, .08, cut)), bluff,
				Math.max(.9 * stroke(cut, .028, .142), terrace));
		},
	},
	volcanic: {
		shadow: 0x28212b, air: 0xaa827b, cloud: 0xbb9685, cloudStrength: .16,
		pigment: function (x, y, land, brush) {
			// A single rift system splits the charcoal crust into larger plates.
			const rift = x + .17 + .39 * y + .13 * Math.sin(4.4 * y + .4) + .14 * land + .024 * brush;
			const fork = rift - (.04 + .42 * soft(-.57, .42, y));
			const branch = soft(-.65, -.34, y) * (1 - soft(.5, .82, y));
			const ash = mixRgb(0x393039, 0x8d7168, .49 + .36 * land + .15 * brush);
			const rim = Math.max(stroke(rift, .021, .089), branch * stroke(fork, .016, .062));
			const ember = Math.max(stroke(rift, .012, .035 + .009 * brush), branch * stroke(fork, .007, .024));
			const heat = mixRgb(0xb75b34, 0xf1ac64, .68 + .16 * land + .16 * brush);
			return mixRgb(mixRgb(ash, 0xa35947, .8 * rim), heat, .93 * ember);
		},
	},
	tundra: {
		shadow: 0x263951, air: 0xbcced6, cloud: 0xe2ece5, cloudStrength: .27,
		pigment: function (x, y, land, brush) {
			// Pale polar ice, with broad bands of blue where the pack has fractured.
			const edge = y + .43 + .12 * x + .105 * Math.sin(5.1 * x) + .19 * land + .049 * brush;
			const cap = 1 - soft(-.063, .036, edge);
			const ice = mixRgb(0xadccd4, 0xf1eee0, .73 + .17 * land + .1 * brush);
			const pack = mixRgb(0x537e9f, 0xa0c4d2, .58 + .24 * land + .18 * brush);
			const fold = y + .60 * x + .13 * Math.sin(3.4 * x) + .13 * land + .045 * brush;
			const fracture = Math.max(stroke(fold + .18, .036, .102), .76 * stroke(fold - .23, .032, .117));
			return mixRgb(mixRgb(pack, 0x375e7d, .67 * fracture), ice, cap);
		},
	},
	wetlands: {
		shadow: 0x203840, air: 0x9db5a8, cloud: 0xd4ddc3, cloudStrength: .28, orbitYaw: -.14,
		pigment: function (x, y, land, brush) {
			// A tidal sea cuts into a patchwork of reed flats and delta islands.
			const coast = x + .32 * y + .22 * Math.sin(4.3 * y) + .29 * land + .049 * brush;
			const channel = y - .35 * x + .11 * Math.sin(5 * x) + .12 * land;
			const branch = channel + .58 * (1 - soft(-.87, -.27, x));
			const basin = Math.max(soft(.02, .14, coast), soft(-.92, -.38, x) *
				Math.max(stroke(channel, .018, .092), stroke(branch, .012, .061)));
			const reeds = mixRgb(0x54836a, 0xc3c38d, .52 + .31 * land + .17 * brush);
			const tide = mixRgb(0x295260, 0x578f88, .53 + .27 * land + .20 * brush);
			return mixRgb(reeds, tide, basin);
		},
	},
	forest: {
		shadow: 0x25373c, air: 0xa0ae9c, cloud: 0xdce3cd, cloudStrength: .29,
		pigment: function (x, y, land, brush) {
			// Long green uplands break up the dark, continuous canopy.
			const ridge = .58 * land + .39 * Math.sin(3.3 * x - 2.9 * y) + .092 * brush;
			const canopy = mixRgb(0x284f48, 0x59825e, .57 + .27 * land + .16 * brush);
			const ridgeTop = mixRgb(0x7d975e, 0xc4c28b, .49 + .32 * land + .17 * brush);
			return mixRgb(canopy, ridgeTop, soft(-.05, .41, ridge));
		},
	},
	steppe: {
		shadow: 0x433b42, air: 0xbfb197, cloud: 0xe6d9af, cloudStrength: .19,
		pigment: function (x, y, land, brush) {
			// Low slate ridges and their long lee sides cross the golden plains.
			const sweep = y - .49 * x + .12 * Math.sin(3.2 * x) + .125 * land + .045 * brush;
			const ridges = Math.max(.89 * stroke(sweep + .47, .029, .115),
				(1 - soft(-.4, .8, x)) * stroke(sweep - .01, .024, .114), soft(-.5, .38, x) * stroke(sweep - .47, .026, .116));
			const grass = mixRgb(0x9d8054, 0xe2cb87, .69 + .17 * land + .14 * brush);
			return mixRgb(grass, 0x655b58, ridges * (.78 + .13 * brush));
		},
	},
	crystal: {
		shadow: 0x332940, air: 0xb6a6c4, cloud: 0xe0d7e0, cloudStrength: .2,
		pigment: function (x, y, land, brush) {
			// Angular fields of milky quartz sit over muted violet bedrock.
			const u = .82 * x + .55 * y + .12 * land, v = .59 * x - .83 * y + .13 * land;
			const outline = Math.max(Math.abs(u + .14), .82 * Math.abs(v - .4), .71 * Math.abs(u + v - .14));
			const shield = 1 - soft(.36, .49, outline + .075 * land + .045 * brush);
			const facets = soft(-.08, .07, u - .31 * v + .13 + .061 * brush);
			const rock = mixRgb(0x504467, 0x8c7299, .56 + .27 * land + .17 * brush);
			const quartz = mixRgb(0x9c8eae, 0xddd0da, .27 + .49 * facets + .14 * land + .1 * brush);
			return mixRgb(rock, quartz, shield);
		},
	},
};

// The bridge and both flight shots sample the same painted hemisphere.
const createOrbitalRelief = function (biome: Biome, seed: number, pitch = 0, yaw = 0) {
	const noise = new SimplexNoise({ random: randomSource(seed) });
	const { shadow, air, cloud, cloudStrength, pigment } = planetPaint[biome];
	const next = randomSource(seed ^ 0x782f53af);
	const shift = (next() - .5) * .34, tilt = (next() - .5) * .37;
	const sin = Math.sin(tilt), cos = Math.cos(tilt);
	const sinPitch = Math.sin(pitch), cosPitch = Math.cos(pitch);
	const sinYaw = Math.sin(yaw), cosYaw = Math.cos(yaw);
	return {
		air,
		colorAt: function (nx: number, ny: number, depth: number) {
			const lat = ny * cosPitch + depth * sinPitch, arc = depth * cosPitch - ny * sinPitch;
			const lon = nx * cosYaw - arc * sinYaw, z = nx * sinYaw + arc * cosYaw;
			const x = lon * cos - lat * sin + shift, y = lon * sin + lat * cos;
			// Project the washes from sphere space, avoiding the stretch of a longitude/latitude texture.
			const land = noise.noise3d(2.9 * x, 2.9 * y, 2.9 * z);
			const wash = noise.noise(12.4 * x + 3.7 * z + .53 * land, 18.2 * y - 5.1 * z - .28 * land);
			const grain = noise.noise(55 * x + 20 * z + wash, 92 * y + 14 * z + land);
			const brush = .76 * wash + .24 * grain;
			const front = noise.noise(1.9 * x + 1.2 * z + .34 * land, 7.8 * y - 2.7 * z + .48 * land);
			// Broad bands stay readable on the bridge disc and on the moving horizon.
			const light = Math.round(unit(.36 - .44 * nx - .44 * ny + .34 * depth) * 7) / 7;
			let color = mixRgb(shadow, pigment(x, y, land, brush), unit(.18 + .82 * light + .03 * grain));
			if (front > .16) color = mixRgb(color, cloud, cloudStrength * Math.ceil(soft(.16, .92, front) * 3) / 3 * (.28 + .72 * light));
			const haze = (depth < .16 ? .65 : depth < .27 ? .26 : 0) * (.38 + .62 * light);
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
		for (let x = 0; x < size; x++) {
			const nx = (x + .5 - size / 2) / radius;
			const square = nx * nx + ny * ny, r = Math.sqrt(square);
			if (r > 1.014) continue;
			const cover = unit(.5 + (1 - r) * radius);
			const color = r < 1 ? relief.colorAt(nx, ny, Math.sqrt(1 - square)) : relief.air;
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
	// Keep the logical crop and horizon. The broadside's glancing view reads at
	// a smaller backing size, reducing the texture work at the start of the shot.
	const broadside = view === 'broadside', scale = broadside ? 1.5 : 1.75;
	const width = 448 * scale, height = 512 * scale;
	// The orbital camera grazes the same globe at mid-latitudes, so the limb
	// includes its landmarks rather than showing only the pole. Light stays in view space.
	const relief = createOrbitalRelief(biome, seed, .97, planetPaint[biome].orbitYaw ?? .22);
	const globeRadius = (broadside ? 820 : 390) * scale;
	const centerX = width * (broadside ? .07 : .33), centerY = 178 * scale + globeRadius;
	const pixels = new Uint8Array(width * height * 4);
	paintOrbitalSky(pixels, width, height, seed);
	const hazeWidth = broadside ? .004 : .009;
	const solid = (1 - .5 / globeRadius) ** 2, outside = (1 + hazeWidth) ** 2;
	for (let y = Math.max(0, Math.floor(centerY - globeRadius * (1 + hazeWidth))); y < height; y++) {
		const ny = (y - centerY) / globeRadius;
		for (let x = 0; x < width; x++) {
			const nx = (x - centerX) / globeRadius;
			const square = nx * nx + ny * ny;
			if (square > outside) continue;
			const offset = ((height - 1 - y) * width + x) * 4;
			let color = square < 1 ? relief.colorAt(nx, ny, Math.sqrt(1 - square)) : relief.air;
			if (square > solid) {
				const r = Math.sqrt(square);
				const cover = unit(.5 + (1 - r) * globeRadius);
				const air = .27 * (1 - soft(1, 1 + hazeWidth, r));
				const backdrop = (pixels[offset] ?? 0) * 65536 + (pixels[offset + 1] ?? 0) * 256 + (pixels[offset + 2] ?? 0);
				color = mixRgb(backdrop, color, cover + (1 - cover) * air);
			}
			pixels[offset] = color >> 16; pixels[offset + 1] = color >> 8 & 255; pixels[offset + 2] = color & 255;
		}
	}
	const texture = new DataTexture(pixels, width, height);
	texture.repeat.y = .5; texture.offset.y = .5;
	texture.colorSpace = SRGBColorSpace; texture.minFilter = texture.magFilter = NearestFilter; texture.needsUpdate = true;
	return texture;
};
