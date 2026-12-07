import { barrierOutline } from './barrier-shape';
import type { Biome, MissionMap } from './campaign-types';
import type { TerrainObstacle } from './field-terrain';

type MapColors = readonly [fill: string, edge: string];
const obstacleColors: Readonly<Record<TerrainObstacle['kind'], MapColors>> = {
	fissure: ['#35282a', '#9c6a54'], shed: ['#899190', '#b3bfbb'], tree: ['#496b62', '#83ac96'],
	channel: ['#194b53', '#7fc7bf'], turbine: ['#8a8461', '#e5d9ae'], outcrop: ['#595953', '#a6a294'],
	crystal: ['#635077', '#c4a5d8'], housing: ['#a58972', '#ddc3a2'], hangar: ['#697a80', '#b3c1bc'],
	'tank-bank': ['#868f8b', '#c8d4cc'], wall: ['#777676', '#c9c3aa'],
};
const fissureColors: Partial<Record<Biome, MapColors>> = {
	badlands: ['#3d2922', '#bd9164'], tundra: ['#294657', '#abd2df'],
};

export const terrainMapColors = function (kind: TerrainObstacle['kind'], biome?: Biome): MapColors {
	if (kind === 'fissure' && biome) return fissureColors[biome] ?? obstacleColors.fissure;
	return obstacleColors[kind];
};

const outlines = new WeakMap<TerrainObstacle, Path2D>();
const obstacleOutline = function (obstacle: TerrainObstacle) {
	const cached = outlines.get(obstacle);
	if (cached) return cached;
	const path = new Path2D();
	for (const [i, p] of barrierOutline(obstacle).entries()) {
		if (i === 0) path.moveTo(p.x, p.y); else path.lineTo(p.x, p.y);
	}
	path.closePath();
	outlines.set(obstacle, path);
	return path;
};
export const drawTerrainObstacles = function (ctx: CanvasRenderingContext2D, map: MissionMap, x: number, y: number, w: number, h: number) {
	if (!map.terrain) return;
	ctx.save(); ctx.translate(x, y); ctx.scale(w / map.width, h / map.height);
	ctx.lineWidth = Math.min(map.width / w, map.height / h);
	for (const o of map.terrain.obstacles) {
		const path = obstacleOutline(o), [fill, edge] = terrainMapColors(o.kind, map.biome);
		ctx.fillStyle = fill; ctx.strokeStyle = edge; ctx.fill(path); ctx.stroke(path);
	}
	ctx.restore();
};
