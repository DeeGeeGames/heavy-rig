import { barrierPoint, barrierSections, horizontalBarrier, interpolateSection, type BarrierSection } from './barrier-shape';
import type { MissionMap } from './campaign-types';
import type { TerrainObstacle } from './field-terrain';
import type { Point } from './simulation';

type Sign = -1 | 1;
const sides = [-1, 1] as const;

export interface OutflowSite {
	readonly pump?: TerrainObstacle;
	readonly anchor: Point;
	readonly channel: TerrainObstacle;
	readonly sections: readonly BarrierSection[];
	readonly along: number;
	readonly bank: number;
	readonly side: Sign;
	readonly downstream: Sign;
	readonly reach: number;
}

const distance = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };

const localPoint = function (obstacle: TerrainObstacle, point: Point) {
	return horizontalBarrier(obstacle) ? { along: point.x - obstacle.x, across: point.y - obstacle.y }
		: { along: point.y - obstacle.y, across: point.x - obstacle.x };
};

const validWater = function (sections: readonly BarrierSection[]) {
	return sections.length >= 2 && sections.every(function ({ along, low, high }, i) {
		const prev = sections[i - 1];
		return Number.isFinite(along) && Number.isFinite(low) && Number.isFinite(high) && high >= low && (!prev || along > prev.along);
	});
};

const boundedWater = function (sections: readonly BarrierSection[], along: number, downstream: Sign) {
	// Keep the widening wake inside both banks and end well short of dry
	// crossings and the narrowing mouth at the end of a surveyed segment.
	for (let run = 36; run <= 512; run += 16) {
		const next = along + downstream * run;
		if (next <= (sections[0]?.along ?? 0) || next >= (sections.at(-1)?.along ?? 0)) return run - 36;
		const { low, high } = interpolateSection(sections, next);
		if (high - low < 84) return run - 36;
	}
	return 460;
};

const roadDistance = function (point: Point, roads: readonly (readonly Point[])[]) {
	let nearest = Infinity;
	for (const road of roads) for (const [i, to] of road.entries()) {
		const from = road[i - 1];
		if (!from) continue;
		const dx = to.x - from.x, dy = to.y - from.y;
		const t = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
		nearest = Math.min(nearest, Math.hypot(point.x - from.x - dx * t, point.y - from.y - dy * t));
	}
	return nearest;
};

export const findWetlandOutflows = function (map: MissionMap): OutflowSite[] {
	const terrain = map.terrain;
	if (!terrain) return [];
	const sheds = terrain.obstacles.filter(function (o) { return o.kind === 'shed'; });
	const dryCover = (terrain.site ? [...terrain.obstacles, terrain.site] : terrain.obstacles).filter(function (o) { return o.kind !== 'channel'; });
	const channels = terrain.obstacles.flatMap(function (channel) {
		if (channel.kind !== 'channel') return [];
		const sections = barrierSections(channel);
		return validWater(sections) ? [{ channel, sections }] : [];
	});
	const playable = function (p: Point, padding: number) {
		return p.x >= padding && p.x <= map.width - padding && p.y >= padding && p.y <= map.height - padding;
	};
	const dry = function (p: Point, padding: number, exclude?: TerrainObstacle) {
		return playable(p, padding) && roadDistance(p, terrain.roads) > 49 + padding
			&& !dryCover.some(function (o) {
				return o !== exclude && Math.abs(o.x - p.x) < o.width / 2 + padding && Math.abs(o.y - p.y) < o.depth / 2 + padding;
			})
			&& !map.sites.some(function (site) { return distance(site, p) < 95 + padding; });
	};
	const rank = function (point: Point) {
		const road = roadDistance(point, terrain.roads);
		return Math.min(road, distance(point, map.drop), distance(point, map.objective));
	};
	type Candidate = { site: OutflowSite; outlet: Point; priority: number };
	const pumps: Candidate[] = [], banks: Candidate[] = [];
	const buildSite = function (base: Omit<OutflowSite, 'downstream' | 'reach'>): OutflowSite | undefined {
		const first = base.sections[0], last = base.sections.at(-1);
		if (!first || !last || base.along < first.along + 35 || base.along > last.along - 35) return undefined;
		const { low, high } = interpolateSection(base.sections, base.along);
		if (high - low < 92) return undefined;
		const forward = boundedWater(base.sections, base.along, 1), reverse = boundedWater(base.sections, base.along, -1);
		const downstream = forward >= reverse ? 1 : -1;
		const reach = Math.max(forward, reverse);
		if (reach < 164) return undefined;
		return { ...base, downstream, reach };
	};
	for (const { channel, sections } of channels) {
		const horizontal = horizontalBarrier(channel);
		const start = sections[0]?.along ?? 0, end = sections.at(-1)?.along ?? 0;
		const nearbyChannel = function (p: Point) {
			return channels.some(function (other) {
				if (other.channel === channel) return false;
				const { along, across } = localPoint(other.channel, p);
				const first = other.sections[0], last = other.sections.at(-1);
				if (!first || !last || along < first.along - 18 || along > last.along + 18) return false;
				const { low, high } = interpolateSection(other.sections, along);
				return across > low - 18 && across < high + 18;
			});
		};
		const roadlessLine = function (along: number, across: number, bank: number, exclude?: TerrainObstacle) {
			const span = Math.abs(bank - across);
			const checks = Math.max(2, Math.ceil(span / 18));
			for (let i = 0; i <= checks; i++) {
				const sample = barrierPoint(channel, along, across + (bank - across) * i / checks);
				if (!dry(sample, 10, exclude) || nearbyChannel(sample)) return false;
			}
			return true;
		};
		for (const pump of sheds) {
			const { along: center, across } = localPoint(channel, pump);
			if (center < start - 50 || center > end + 50) continue;
			const width = horizontal ? pump.width : pump.depth, depth = horizontal ? pump.depth : pump.width;
			for (const offset of [width * .23, -width * .23, width * .075, -width * .075]) {
				const along = center + offset;
				const { high, low } = interpolateSection(sections, along);
				const side = across > high ? 1 : across < low ? -1 : undefined;
				if (!side) continue;
				const bank = side > 0 ? high : low;
				const gap = (across - bank) * side - depth / 2;
				if (gap < 22 || gap > 320) continue;
				const outlet = barrierPoint(channel, along, bank);
				const root = across - depth * .40 * side;
				if (!roadlessLine(along, root, bank, pump)) continue;
				const site = buildSite({ pump, anchor: barrierPoint(channel, along, root), channel, sections, along, bank, side });
				if (site) pumps.push({ site, outlet, priority: rank(outlet) * .66 + gap * .57 - site.reach * .13 });
			}
		}
		// Wide career maps sometimes place every surveyed shed on another
		// stretch of road. A compact intake skid gives those banks a local
		// source without laying a long pipe across a travel or combat lane.
		const stride = Math.max(65, (end - start) / 38);
		for (let along = start + 55; along < end - 55; along += stride) {
			const { low, high } = interpolateSection(sections, along);
			for (const side of sides) {
				const bank = side < 0 ? low : high;
				const across = bank + side * 55;
				const anchor = barrierPoint(channel, along, across), outlet = barrierPoint(channel, along, bank);
				if (!dry(anchor, 30) || !roadlessLine(along, across, bank)) continue;
				const site = buildSite({ anchor, channel, sections, along, bank, side });
				if (site) banks.push({ site, outlet, priority: rank(outlet) - site.reach * .11 });
			}
		}
	}

	const results: Candidate[] = [];
	const take = function (candidates: Candidate[], limit: number) {
		for (const candidate of candidates.sort(function (a, b) { return a.priority - b.priority; })) {
			if (results.length >= limit) return;
			if (results.some(function (current) {
				return distance(candidate.outlet, current.outlet) < 650 || candidate.site.channel === current.site.channel
					|| candidate.site.pump !== undefined && candidate.site.pump === current.site.pump;
			})) continue;
			results.push(candidate);
		}
	};
	const spread = Math.max(map.width, map.height) >= 7000;
	take(pumps, spread ? 3 : 2);
	take(banks, spread ? Math.max(results.length, 2) : Math.max(results.length, 1));
	return results.map(function ({ site }) { return site; });
};
