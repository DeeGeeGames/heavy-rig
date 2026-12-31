import { rigStats } from './rig-stats';
import type { RigBuild } from './rigs';
import { SPECTER_SURVEY_RANGE } from './frame-tactics';
import type { FrameId } from './frames';
import { nightHeadlightSight, NIGHT_AWARENESS_RANGE } from './night-sight';
import type { CombatStateView, Point } from './simulation';

export const VISUAL_CONTACT_RANGE = 2093.75;
export const FOG_HOLD_SECONDS = 3;
export const FOG_FADE_SECONDS = 2;
const CELL_SIZE = 64;
// Night awareness is tuned independently of daylight spotting distances.
const SPECTER_NIGHT_AWARENESS_RANGE = NIGHT_AWARENESS_RANGE * 22 / 17;

export interface BattlefieldFog {
	readonly columns: number;
	readonly rows: number;
	readonly cellSize: number;
	readonly borderCells: number;
	/** Row-major world cells, with -1 for unexplored terrain. */
	readonly lastSeen: Float32Array;
	/** Unpadded headlight coverage for effects that span multiple cells. */
	readonly nightLit?: Uint8Array;
}

export const createBattlefieldFog = function (width: number, height: number, night = false): BattlefieldFog {
	// A rig at the map boundary can still see the scenery beyond it.
	const borderCells = Math.ceil(Math.max(VISUAL_CONTACT_RANGE, SPECTER_SURVEY_RANGE) * 1.3 / CELL_SIZE);
	const columns = Math.ceil(width / CELL_SIZE) + 2 * borderCells, rows = Math.ceil(height / CELL_SIZE) + 2 * borderCells;
	return { cellSize: CELL_SIZE, borderCells, columns, rows, lastSeen: new Float32Array(columns * rows).fill(-1),
		...(night ? { nightLit: new Uint8Array(columns * rows) } : {}) };
};

export const fogLastSeenAt = function (fog: BattlefieldFog, point: Point): number {
	const column = Math.floor(point.x / fog.cellSize) + fog.borderCells, row = Math.floor(point.y / fog.cellSize) + fog.borderCells;
	if (column < 0 || column >= fog.columns || row < 0 || row >= fog.rows) return -1;
	return fog.lastSeen[row * fog.columns + column] ?? -1;
};

export const fogFreshness = function (lastSeen: number, time: number): number {
	if (lastSeen < 0) return 0;
	const fade = Math.max(0, Math.min(1, (time - lastSeen - FOG_HOLD_SECONDS) / FOG_FADE_SECONDS));
	return 1 - fade * fade * (3 - 2 * fade);
};

export const sightRangeForFrame = function (frame: FrameId, night = false): number {
	if (night) return frame === 'specter' ? SPECTER_NIGHT_AWARENESS_RANGE : NIGHT_AWARENESS_RANGE;
	return frame === 'specter' ? SPECTER_SURVEY_RANGE : VISUAL_CONTACT_RANGE;
};

export const forEachSightSource = function (state: CombatStateView, visit: (point: Point, range: number) => void) {
	const player = state.player;
	const night = state.mission?.map.timeOfDay === 'night';
	if (player.hp > 0) visit(player, sightRangeForFrame(state.frame, night) * rigStats(player.build).radar);
	for (const mate of state.squadmates) if (mate.hp > 0) visit(mate, sightRangeForFrame(mate.frameId, night) * rigStats(mate.build).radar);
};

export const pointInSquadSight = function (state: CombatStateView, point: Point): boolean {
	if (!state.mission?.fog) return true;
	const night = state.mission.map.timeOfDay === 'night';
	const sees = function (body: Point & { hp: number; build?: RigBuild | undefined }, frame: FrameId) {
		const dx = body.x - point.x, dy = body.y - point.y;
		return body.hp > 0 && dx * dx + dy * dy <= (sightRangeForFrame(frame, night) * rigStats(body.build).radar) ** 2;
	};
	return sees(state.player, state.frame) || state.squadmates.some(function (mate) { return sees(mate, mate.frameId); })
		|| night && (nightHeadlightSight(state)?.contains(point) ?? false);
};

export const updateBattlefieldFog = function (state: CombatStateView) {
	const fog = state.mission?.fog;
	if (!fog) return;
	const { cellSize, columns, rows, lastSeen, nightLit } = fog;
	const border = fog.borderCells * cellSize;
	const time = Math.fround(state.time);
	// Stamp cells touched by the circle so a sighted unit near its rim
	// always stands on revealed ground. Overlapping views share one timestamp.
	forEachSightSource(state, function (point, range) {
		const x = point.x + border, y = point.y + border;
		const firstRow = Math.max(0, Math.floor((y - range) / cellSize));
		const lastRow = Math.min(rows - 1, Math.floor((y + range) / cellSize));
		for (let row = firstRow; row <= lastRow; row++) {
			const dy = Math.max(0, row * cellSize - y, y - (row + 1) * cellSize);
			const dx = Math.sqrt(Math.max(0, range * range - dy * dy));
			const first = Math.max(0, Math.floor((x - dx) / cellSize));
			const end = Math.min(columns, Math.floor((x + dx) / cellSize) + 1);
			if (first < end) lastSeen.fill(time, row * columns + first, row * columns + end);
		}
	});
	const headlights = nightHeadlightSight(state);
	nightLit?.fill(0);
	if (!headlights) return;
	const padding = cellSize * .38, radius = headlights.range + padding;
	const columnAt = function (x: number) { return Math.floor((x + border) / cellSize); };
	const firstColumn = Math.max(0, columnAt(headlights.x - radius)), lastColumn = Math.min(columns - 1, columnAt(headlights.x + radius));
	const firstRow = Math.max(0, columnAt(headlights.y - radius)), lastRow = Math.min(rows - 1, columnAt(headlights.y + radius));
	for (let row = firstRow; row <= lastRow; row++) {
		const y = (row + .5) * cellSize - border;
		for (let column = firstColumn; column <= lastColumn; column++) {
			const slot = row * columns + column;
			const x = (column + .5) * cellSize - border;
			const coverage = headlights.coverage({ x, y }, padding);
			if (coverage) lastSeen[slot] = time;
			if (coverage === 'lit' && nightLit) nightLit[slot] = 255;
		}
	}
	// A contact near the edge of a beam still stands on visible terrain if
	// the centre of its survey cell falls into shadow.
	const stampContact = function (point: Point) {
		const column = columnAt(point.x), row = columnAt(point.y);
		if (column < 0 || column >= columns || row < 0 || row >= rows) return;
		const slot = row * columns + column;
		if (lastSeen[slot] !== time && headlights.contains(point)) lastSeen[slot] = time;
	};
	for (const enemy of state.enemies) if (enemy.hp > 0 && !enemy.silo) stampContact(enemy);
	for (const post of state.mission?.routePosts ?? []) if (post.hp > 0) stampContact(post);
	if (state.mission?.structure) stampContact(state.mission.structure);
	for (const target of state.mission?.raidTargets ?? []) stampContact(target);
	for (const part of state.mission?.raidWeakPoints ?? []) if (part.hp > 0) stampContact(part);
};
