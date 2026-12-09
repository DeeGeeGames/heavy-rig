import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import type { Biome, MissionMap } from './campaign-types';
import { paintCompoundPavement } from './site-scenery';
import { addRoadSegment } from './road-paint';
import { paintGullyWash } from './gully-art';
import { randomSource } from './universe';
import { paintWetlandChannels } from './wetland-art';

const surfaces = {
	wetlands: { soil: [0x434c39, 0x777a49, 0xa0a56d], track: ['#655f41', '#a29568', '#746848'] },
	forest: { soil: [0x324436, 0x596743, 0x879358], track: ['#514d37', '#8f7855', '#66543d'] },
	steppe: { soil: [0x776540, 0xbc9e54, 0xd5bc76], track: ['#988453', '#b39d72', '#8c784e'] },
	crystal: { soil: [0x494556, 0x716878, 0x9c899a], track: ['#716571', '#968797', '#776a79'] },
} as const;

export type SurfaceBiome = keyof typeof surfaces;
export const hasBiomeGround = function (biome: Biome): biome is SurfaceBiome {
	return Object.hasOwn(surfaces, biome);
};

type WindblownBiome = Exclude<Biome, SurfaceBiome>;
const windblownSoils = {
	badlands: { soil: [0x55473e, 0x786653, 0xa98f71], heading: .21, length: 370, spacing: 74 },
	volcanic: { soil: [0x51444a, 0x695450, 0x9a735a], heading: .40, length: 425, spacing: 72 },
	tundra: { soil: [0x6f8b91, 0xa3b6b8, 0xe0e7dd], heading: -.26, length: 460, spacing: 80 },
} as const satisfies Record<WindblownBiome, { soil: readonly [number, number, number]; heading: number; length: number; spacing: number }>;

// Lay broad, irregular bands of vegetation/mineral deposits under the finer painted details.
// The low-resolution pigment field only has to resolve metre-scale changes in ground colour.
const paintSoil = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: Biome, noise: SimplexNoise) {
	const patch = document.createElement('canvas');
	patch.width = Math.ceil(map.width / 10); patch.height = Math.ceil(map.height / 10);
	const pigment = patch.getContext('2d');
	if (!pigment) return;
	const image = pigment.createImageData(patch.width, patch.height);
	const profile = hasBiomeGround(biome) ? surfaces[biome] : windblownSoils[biome];
	const wind = 'heading' in profile ? profile : undefined;
	const [shadow, middle, light] = profile.soil;
	const c = Math.cos(wind?.heading ?? 0), s = Math.sin(wind?.heading ?? 0);
	for (let y = 0; y < patch.height; y++) for (let x = 0; x < patch.width; x++) {
		const u = x * 10, v = y * 10;
		const broad = noise.noise(u / 560, v / 560);
		const grain = wind
			? noise.noise((u * c + v * s) / wind.length, (v * c - u * s) / wind.spacing + broad * .65)
			: biome === 'steppe'
				? noise.noise((u + v * .52) / 410, (v - u * .52) / 52)
				: noise.noise(u / 130, v / 130);
		const fine = noise.noise(u / 35, v / 35);
		const level = wind ? broad * .43 + grain * (.36 + broad * .13) + fine * .10 : broad * .66 + grain * .37 + fine * .09;
		const tint = biome === 'crystal' && Math.abs(grain + broad * .52) < .055 ? .17 : 0;
		const mix = Math.min(1, Math.abs(level) + tint);
		const end = level + tint >= 0 ? light : shadow;
		const at = (y * patch.width + x) * 4;
		for (let channel = 0; channel < 3; channel++) {
			const shift = 16 - 8 * channel;
			const base = middle >> shift & 255;
			image.data[at + channel] = base + ((end >> shift & 255) - base) * mix;
		}
		image.data[at + 3] = 255;
	}
	pigment.putImageData(image, 0, 0);
	ctx.drawImage(patch, 0, 0, map.width, map.height);
};

export const paintWindblownGround = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: WindblownBiome) {
	paintSoil(ctx, map, biome, new SimplexNoise({ random: randomSource(map.seed ^ 0x71dc496) }));
};

const paintGroundCover = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: SurfaceBiome, random: () => number) {
	ctx.save();
	const steppe = biome === 'steppe';
	const colors = {
		wetlands: ['#afab65', '#605e39'], forest: ['#92985b', '#2d4436'],
		steppe: ['#e4cb82', '#8a7045'], crystal: ['#c5acc8', '#574c64'],
	};
	for (let i = 0; i < 1700; i++) {
		const x = random() * map.width, y = random() * map.height;
		const count = 4 + Math.floor(random() * 6);
		ctx.globalAlpha = .25 + random() * .29; ctx.fillStyle = colors[biome][i % 2] ?? '#888';
		ctx.beginPath();
		for (let j = 0; j < count; j++) {
			const a = x + (random() - .5) * 58, b = y + (random() - .5) * 28;
			const angle = steppe ? .28 + random() * .38 : random() * Math.PI * 2;
			const length = steppe ? 14 + random() * 36 : 5 + random() * 15;
			const width = 3.5 + random() * 6;
			ctx.moveTo(a, b);
			ctx.lineTo(a + Math.cos(angle) * length, b + Math.sin(angle) * length);
			ctx.lineTo(a + Math.cos(angle + 1.57) * width, b + Math.sin(angle + 1.57) * width); ctx.closePath();
		}
		ctx.fill();
	}
	ctx.restore();
};

const paintRoads = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: SurfaceBiome, random: () => number) {
	const roads = map.terrain?.roads ?? [];
	const [shoulder, top, rut] = surfaces[biome].track;
	const trails = roads.map(function (road, index) {
		return { road, width: (index ? 66 : 89) * (biome === 'steppe' ? .52 : 1) };
	});
	ctx.save();
	// Blend each band once. Separate translucent strokes darken at every overlap.
	for (const [scale, color, opacity] of [[1.12, shoulder, .34], [.99, shoulder, .56], [.93, top, .66], [.78, top, .47]] as const) {
		const network = new Path2D();
		for (const { road, width } of trails) for (const [i, p] of road.entries()) {
			const from = road[i - 1];
			if (from) addRoadSegment(network, from, p, width * scale / 2);
		}
		ctx.globalAlpha = opacity; ctx.fillStyle = color; ctx.fill(network);
	}
	ctx.lineCap = 'round'; ctx.lineJoin = 'round';
	for (const { road, width } of trails) for (const [i, p] of road.entries()) {
		const from = road[i - 1]; if (!from) continue;
		const dx = p.x - from.x, dy = p.y - from.y, length = Math.hypot(dx, dy);
		ctx.save(); ctx.translate(from.x, from.y); ctx.rotate(Math.atan2(dy, dx));
		for (let u = 1; u < length; u += 4 + random() * 6) {
			const offset = (random() - .5) * width * 1.12;
			ctx.globalAlpha = .20 + random() * .39;
			ctx.fillStyle = random() < .48 ? shoulder : top;
			ctx.beginPath(); ctx.ellipse(u, offset, 4 + random() * 11, 2 + random() * 4, random() - .5, 0, Math.PI * 2); ctx.fill();
		}
		for (const side of [-1, 1]) {
			for (let u = random() * 25; u < length - 10; u += 35 + random() * 40) {
				const end = Math.min(length, u + 15 + random() * 55), v = side * width * (.19 + random() * .05);
				ctx.beginPath(); ctx.moveTo(u, v); ctx.quadraticCurveTo((u + end) / 2, v + 1.8, end, v);
				ctx.globalAlpha = .22 + random() * .26; ctx.strokeStyle = rut; ctx.lineWidth = 2.5 + random() * 3.5; ctx.stroke();
			}
		}
		ctx.restore();
	}
	ctx.restore();
};

export const paintBiomeGround = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: SurfaceBiome) {
	const random = randomSource(map.seed ^ 0x71dc496);
	paintSoil(ctx, map, biome, new SimplexNoise({ random }));
	paintGroundCover(ctx, map, biome, random);
	paintGullyWash(ctx, map);
	if (biome === 'wetlands' && map.terrain) paintWetlandChannels(ctx, map.terrain, map.seed);
	paintCompoundPavement(ctx, map);
	paintRoads(ctx, map, biome, random);
};
