import { CanvasTexture, DataTexture } from 'three';
import { hasBiomeGround, paintBiomeRoutes, paintHardRoadShoulders } from './biome-ground';
import type { MissionMap } from './campaign-types';
import { paintFieldRoads } from './field-terrain-3d';
import { paintFissureGround } from './fissure-art';
import { paintGullyWash } from './gully-art';
import { missionSiteName } from './mission-site-labels';
import { paintCompoundLabels, paintCompoundPavement, paintRelaySquare, paintSitePavement } from './site-scenery';

interface Paint { readonly road: string; readonly dust: string }

const paintMarkings = function (ctx: CanvasRenderingContext2D, map: MissionMap, palette: Paint) {
	if (hasBiomeGround(map.biome)) paintBiomeRoutes(ctx, map, map.biome);
	else {
		paintGullyWash(ctx, map);
		paintFissureGround(ctx, map);
		paintHardRoadShoulders(ctx, map);
		// Tracks connect the generated combat sites, so each field has a
		// readable travel network instead of a scaled-up empty apron.
		if (!map.terrain) {
			const route = [map.drop, ...map.sites, map.objective, map.extraction];
			ctx.lineJoin = 'round'; ctx.lineCap = 'round';
			for (const [width, opacity] of [[108, 0.3], [80, 0.28], [52, 0.16]]) {
				ctx.strokeStyle = palette.road; ctx.lineWidth = width ?? 1; ctx.globalAlpha = opacity ?? 1; ctx.beginPath();
				for (const [index, point] of route.entries()) { if (index === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y); }
				ctx.stroke();
			}
		}
		ctx.globalAlpha = 1;
		for (const landmark of map.landmarks) {
			if (landmark.kind !== 'depot') continue;
			ctx.save(); ctx.translate(landmark.x, landmark.y); ctx.rotate(landmark.rotation);
			const radius = landmark.radius;
			ctx.fillStyle = palette.road; ctx.globalAlpha = 0.7; ctx.fillRect(-radius, -radius * 0.6, radius * 2, radius * 1.2);
			ctx.strokeStyle = palette.dust; ctx.lineWidth = 3; ctx.strokeRect(-radius + 8, -radius * 0.6 + 8, radius * 2 - 16, radius * 1.2 - 16);
			ctx.setLineDash([12, 12]); ctx.beginPath(); ctx.moveTo(-radius, 0); ctx.lineTo(radius, 0); ctx.stroke();
			ctx.restore();
		}
	}
	if (map.terrain?.site) paintSitePavement(ctx, map.terrain.site, map.terrain.obstacles);
	if (!hasBiomeGround(map.biome)) paintCompoundPavement(ctx, map);
	for (const [index, site] of map.sites.entries()) {
		if (missionSiteName(map, index)) continue;
		ctx.strokeStyle = palette.dust; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.strokeRect(site.x - 110, site.y - 90, 220, 180);
		ctx.font = 'bold 25px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = palette.dust; ctx.fillText(`SECTOR ${String(index + 1).padStart(2, '0')}`, site.x, site.y + 118);
	}
	if (map.terrain && !hasBiomeGround(map.biome)) paintFieldRoads(ctx, map.terrain, map);
	if (map.terrain?.site?.kind === 'city') paintRelaySquare(ctx, map.objective);
	paintCompoundLabels(ctx, map);
};

const cellMeters = 96;
const gutter = 4;
const maxAtlasEdge = 2048;

const canvasContext = function (width: number, height: number, read = false) {
	const canvas = document.createElement('canvas');
	canvas.width = Math.max(1, Math.ceil(width)); canvas.height = Math.max(1, Math.ceil(height));
	return canvas.getContext('2d', { willReadFrequently: read });
};

const printTexture = function (ctx: CanvasRenderingContext2D) {
	const texture = new CanvasTexture(ctx.canvas);
	texture.premultiplyAlpha = true; texture.anisotropy = 4;
	return texture;
};

// Only occupied cells need detailed prints. Include the neighbouring survey texel
// so a narrow shoulder or the edge of a letter survives on both sides of a cell.
const occupiedCells = function (survey: CanvasRenderingContext2D, map: MissionMap, columns: number, rows: number) {
	const { width, height } = survey.canvas;
	const { data } = survey.getImageData(0, 0, width, height);
	const sx = cellMeters * width / map.width, sy = cellMeters * height / map.height;
	const cells: number[] = [];
	for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
		const left = Math.max(0, Math.floor(col * sx) - 1), right = Math.min(width, Math.ceil((col + 1) * sx) + 1);
		const top = Math.max(0, Math.floor(row * sy) - 1), bottom = Math.min(height, Math.ceil((row + 1) * sy) + 1);
		let painted = false;
		for (let y = top; y < bottom && !painted; y++) for (let x = left; x < right; x++) {
			if (data[(y * width + x) * 4 + 3]) { painted = true; break; }
		}
		if (painted) cells.push(row * columns + col);
	}
	return cells;
};

const packPrints = function (map: MissionMap, palette: Paint, survey: CanvasRenderingContext2D) {
	const columns = Math.ceil(map.width / cellMeters), rows = Math.ceil(map.height / cellMeters);
	const cells = occupiedCells(survey, map, columns, rows);
	if (!cells.length) return undefined;
	const across = Math.ceil(Math.sqrt(cells.length)), down = Math.ceil(cells.length / across);
	// The shader uses mip levels 0–2. Align every slot at each of those levels
	// so downsampling never mixes unrelated neighbours into a print's gutter.
	const pitch = Math.min(128, 4 * Math.floor(maxAtlasEdge / (4 * across)));
	const inner = pitch - 2 * gutter;
	const scale = inner / cellMeters;
	if (scale <= survey.canvas.width / map.width) return undefined;
	const atlas = canvasContext(across * pitch, down * pitch);
	// Paint neighbouring cells together so roads, lettering and cuts reuse the
	// existing painters. The intermediate canvas is bounded even on a district map.
	const blockCells = Math.max(1, Math.floor(1536 / inner)), blockColumns = Math.ceil(columns / blockCells);
	const scratch = canvasContext(blockCells * inner + 2 * gutter, blockCells * inner + 2 * gutter);
	if (!atlas || !scratch) return undefined;
	const indices = new Uint8Array(columns * rows * 4);
	const blocks = new Map<number, number[]>();
	for (const [slot, cell] of cells.entries()) {
		indices[cell * 4] = slot % across + 1;
		indices[cell * 4 + 1] = Math.floor(slot / across) + 1;
		const col = cell % columns, row = Math.floor(cell / columns);
		const block = Math.floor(col / blockCells) + blockColumns * Math.floor(row / blockCells);
		const entries = blocks.get(block);
		if (entries) entries.push(slot); else blocks.set(block, [slot]);
	}
	for (const [block, slots] of blocks) {
		const left = block % blockColumns * blockCells, top = Math.floor(block / blockColumns) * blockCells;
		scratch.clearRect(0, 0, scratch.canvas.width, scratch.canvas.height);
		scratch.save();
		scratch.setTransform(scale, 0, 0, scale, gutter - left * inner, gutter - top * inner);
		paintMarkings(scratch, map, palette);
		scratch.restore();
		for (const slot of slots) {
			const cell = cells[slot]; if (cell === undefined) continue;
			atlas.drawImage(scratch.canvas, (cell % columns - left) * inner, (Math.floor(cell / columns) - top) * inner, pitch, pitch,
				slot % across * pitch, Math.floor(slot / across) * pitch, pitch, pitch);
		}
	}
	const lookup = new DataTexture(indices, columns, rows);
	lookup.needsUpdate = true;
	return { atlas: printTexture(atlas), lookup, pitch, inner, cellMeters, gutter };
};

export const createMissionGroundPaint = function (map: MissionMap, palette: Paint) {
	if (typeof document === 'undefined') return undefined;
	const longest = Math.max(map.width, map.height);
	const single = longest <= maxAtlasEdge;
	const scale = single ? 1 : 768 / longest;
	const survey = canvasContext(map.width * scale, map.height * scale, !single);
	if (!survey) return undefined;
	survey.scale(survey.canvas.width / map.width, survey.canvas.height / map.height);
	paintMarkings(survey, map, palette);
	const field = printTexture(survey), prints = single ? undefined : packPrints(map, palette, survey);
	return { field, prints, dispose: function () {
		field.dispose(); prints?.atlas.dispose(); prints?.lookup.dispose();
	} };
};

export type MissionGroundPaint = NonNullable<ReturnType<typeof createMissionGroundPaint>>;
