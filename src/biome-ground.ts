import type { Biome, MissionMap } from './campaign-types';
import { paintCompoundPavement } from './site-scenery';
import { addRoadSegment } from './road-paint';
import { paintGullyWash } from './gully-art';
import { randomSource } from './universe';
import { paintWetlandChannels } from './wetland-art';

type SrgbHex = `#${string}`;
interface DryEarthPalette {
	readonly clay: SrgbHex;
	readonly stone: SrgbHex;
	readonly wash: SrgbHex;
	readonly chalk: SrgbHex;
}

// Meridian and Galeward use the plaster study's clay, chip, wash and light pigments.
export const DRY_EARTH_PALETTES = {
	badlands: { clay: '#9b7963', stone: '#a28a72', wash: '#775d50', chalk: '#c3aa86' },
	volcanic: { clay: '#695450', stone: '#76676a', wash: '#484146', chalk: '#a28472' },
	tundra: { clay: '#a3b6b8', stone: '#819ca2', wash: '#617b81', chalk: '#e0e7dd' },
	wetlands: { clay: '#73774f', stone: '#8e9370', wash: '#50573e', chalk: '#aab187' },
	forest: { clay: '#5c6b49', stone: '#788162', wash: '#394d3b', chalk: '#a4ab71' },
	steppe: { clay: '#a89a68', stone: '#b0a183', wash: '#867c5c', chalk: '#d2c49c' },
	crystal: { clay: '#716678', stone: '#97869e', wash: '#4f465d', chalk: '#c5acc8' },
} as const satisfies Readonly<Record<Biome, DryEarthPalette>>;

const dirtTracks = {
	wetlands: ['#655f41', '#a29568', '#746848'],
	forest: ['#514d37', '#8f7855', '#66543d'],
	steppe: ['#806f4a', '#a28a65', '#796646'],
	crystal: ['#716571', '#968797', '#776a79'],
} as const;

export type SurfaceBiome = keyof typeof dirtTracks;
export const hasBiomeGround = function (biome: Biome): biome is SurfaceBiome {
	return Object.hasOwn(dirtTracks, biome);
};

const dirtRoadRandom = function (seed: number) {
	const random = randomSource(seed ^ 0x71dc496);
	// Keep the surviving wear pattern at the same point in its legacy stream.
	// The removed simplex constructor drew 256 times, then each cover cluster
	// drew two coordinates, its count, one opacity and five draws per stamp.
	for (let i = 0; i < 256; i++) random();
	for (let i = 0; i < 1700; i++) {
		random(); random();
		const count = 4 + Math.floor(random() * 6);
		for (let j = 0; j < 1 + count * 5; j++) random();
	}
	return random;
};

const paintDirtRoads = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: SurfaceBiome, random: () => number) {
	const roads = map.terrain?.roads ?? [];
	const [shoulder, top, rut] = dirtTracks[biome];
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

export const paintBiomeRoutes = function (ctx: CanvasRenderingContext2D, map: MissionMap, biome: SurfaceBiome) {
	paintGullyWash(ctx, map);
	if (biome === 'wetlands' && map.terrain) paintWetlandChannels(ctx, map.terrain, map.seed);
	paintCompoundPavement(ctx, map);
	if (map.terrain?.roads.length) paintDirtRoads(ctx, map, biome, dirtRoadRandom(map.seed));
};

// Paint the earth side of each verge before the hard road artwork masks its inner edge.
export const paintHardRoadShoulders = function (ctx: CanvasRenderingContext2D, map: MissionMap) {
	const roads = map.terrain?.roads;
	if (hasBiomeGround(map.biome) || !roads?.length) return;
	const palette = DRY_EARTH_PALETTES[map.biome];
	const random = randomSource(map.seed ^ 0x43a2c719);
	ctx.save();
	for (const [roadIndex, road] of roads.entries()) {
		// Match the haul and service shoulder radii in paintFieldRoads.
		const edge = roadIndex === 0 ? 56 : 45;
		for (const [i, to] of road.entries()) {
			const from = road[i - 1];
			if (!from) continue;
			const length = Math.hypot(to.x - from.x, to.y - from.y);
			if (length === 0) continue;
			const dx = (to.x - from.x) / length, dy = (to.y - from.y) / length;
			for (const side of [-1, 1]) {
				const nx = -dy * side, ny = dx * side;
				for (let d = random() * 34; d < length; d += 14 + random() * 40) {
					const verge = edge - 1 + random() * 8;
					const x = from.x + dx * d + nx * verge, y = from.y + dy * d + ny * verge;
					const run = 4 + random() * 12, depth = 1.5 + random() * 4;
					ctx.fillStyle = random() < .35 ? palette.wash : palette.stone;
					ctx.globalAlpha = .37 + random() * .39;
					ctx.beginPath();
					ctx.moveTo(x - dx * run, y - dy * run);
					ctx.lineTo(x - dx * run * .23 + nx * depth, y - dy * run * .23 + ny * depth);
					ctx.lineTo(x + dx * run * .60 + nx * depth, y + dy * run * .60 + ny * depth);
					ctx.lineTo(x + dx * run - nx * depth * .45, y + dy * run - ny * depth * .45);
					ctx.closePath(); ctx.fill();
				}
			}
		}
	}
	ctx.restore();
};
