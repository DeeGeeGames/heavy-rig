import type { Biome } from './campaign-types';
import type { TerrainObstacle } from './field-terrain';
import type { Point } from './simulation';
import { channelTreatment, fissureTreatment } from './terrain-treatments';
import { mixSeed, randomSource } from './universe';

/** Metres relative to the obstacle centre, ordered from one end to the other. */
export interface BarrierSection {
	readonly along: number;
	readonly low: number;
	readonly high: number;
}
export const horizontalBarrier = function (o: Pick<TerrainObstacle, 'width' | 'depth' | 'barrierAxis'>) {
	return o.barrierAxis ? o.barrierAxis === 'x' : o.width >= o.depth;
};
export const barrierPoint = function (o: TerrainObstacle, along: number, across: number): Point {
	return horizontalBarrier(o) ? { x: o.x + along, y: o.y + across } : { x: o.x + across, y: o.y + along };
};
export const barrierSections = function (o: TerrainObstacle): readonly BarrierSection[] {
	if (o.sections) return o.sections;
	const horizontal = horizontalBarrier(o), half = (horizontal ? o.depth : o.width) / 2, end = (horizontal ? o.width : o.depth) / 2;
	return [{ along: -end, low: -half, high: half }, { along: end, low: -half, high: half }];
};
export const barrierOutline = function (o: TerrainObstacle): Point[] {
	const rows = barrierSections(o);
	return [...rows.map(function (row) { return barrierPoint(o, row.along, row.low); }),
		...[...rows].reverse().map(function (row) { return barrierPoint(o, row.along, row.high); })];
};
/** Reserve the full surveyed corridor when placing permanent footings and patrols. */
export const placementBounds = function (o: TerrainObstacle): TerrainObstacle {
	if (!o.sections) return o;
	const { x, y, width, depth, kind, height } = o;
	return { x, y, width, depth, kind, height };
};
export const sectionIndex = function (rows: readonly BarrierSection[], along: number) {
	let lo = 0, hi = rows.length - 1;
	while (hi - lo > 1) {
		const mid = (lo + hi) >>> 1;
		if (along >= (rows[mid]?.along ?? Infinity)) lo = mid; else hi = mid;
	}
	return lo;
};
export const interpolateSection = function (rows: readonly BarrierSection[], along: number): BarrierSection {
	const index = sectionIndex(rows, along), left = rows[index], right = rows[index + 1];
	if (!left || !right) throw new RangeError('A bank survey needs two end sections');
	const t = Math.max(0, Math.min(1, (along - left.along) / (right.along - left.along)));
	return { along, low: left.low + (right.low - left.low) * t, high: left.high + (right.high - left.high) * t };
};

export const surveyBarrier = function (o: TerrainObstacle, seed: number, biome: Biome): TerrainObstacle {
	const style = o.kind === 'channel' ? channelTreatment(seed) : o.kind === 'fissure' && (biome === 'volcanic' || biome === 'badlands' || biome === 'tundra') ? fissureTreatment(seed, biome) : undefined;
	if (!style) return o;
	const random = randomSource(mixSeed(mixSeed(seed, Math.round(o.x)), Math.round(o.y)));
	const phase = random() * Math.PI * 2;
	const horizontal = horizontalBarrier(o), half = (horizontal ? o.depth : o.width) / 2, length = horizontal ? o.width : o.depth;
	const spacing = style === 'tidal' ? 24 : style === 'strata' ? 56 : 41;
	const count = Math.max(3, Math.ceil(length / spacing));
	const sections = Array.from({ length: count + 1 }, function (_, index): BarrierSection {
		const offset = (index === 0 || index === count ? index : index + (random() - .5) * .45) * length / count;
		const along = offset - length / 2;
		if (style === 'industrial' || style === 'sluice') return { along, low: -half, high: half };
		const end = Math.min(1, Math.min(offset, length - offset) / (half * 1.22));
		const taper = style === 'tidal' ? .04 + .96 * Math.sqrt(Math.max(0, end * (2 - end))) : (style === 'strata' ? .24 : .04) + (style === 'strata' ? .76 : .96) * end;
		const drift = half * (.085 * Math.sin(along / 105 + phase) + .06 * Math.sin(along / 48 - phase));
		const bank = function (side: number) {
			const wave = .81 + .095 * Math.sin(along / 68 + side * phase) + .065 * Math.sin(along / 37 - side) + (style === 'tidal' ? 0 : .19 * (random() - .5));
			return Math.max(-half, Math.min(half, drift + side * half * taper * wave));
		};
		return { along, low: bank(-1), high: bank(1) };
	});
	return { ...o, sections };
};
