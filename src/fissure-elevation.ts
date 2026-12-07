import { horizontalBarrier, interpolateSection } from './barrier-shape';
import type { TerrainObstacle } from './field-terrain';
import { groundHeight, type TerrainElevation, type TerrainPatch } from './terrain-elevation';
import { fissureProfile, type FissureTreatment } from './terrain-treatments';

// Include every coarse boundary vertex so the detailed patch meets the field
// at exactly the same heights along all four sides.
const patchAxis = function (low: number, high: number, spacing: number, field: readonly number[], stations: readonly number[]) {
	const steps = Math.ceil((high - low) / spacing);
	const lines = new Set([low, high, ...field.filter(function (n) { return low < n && n < high; }), ...stations.filter(function (n) { return low < n && n < high; })]);
	for (let i = 1; i < steps; i++) lines.add(low + (high - low) * i / steps);
	return [...lines].sort(function (a, b) { return a - b; });
};
export const surveyFissure = function (base: TerrainElevation, cut: TerrainObstacle, style: FissureTreatment, phase: number): TerrainPatch | undefined {
	const sections = cut.sections;
	if (!sections || !sections.length) return undefined;
	const horizontal = horizontalBarrier(cut), center = horizontal ? cut.x : cut.y;
	const left = cut.x - cut.width / 2, right = cut.x + cut.width / 2, top = cut.y - cut.depth / 2, bottom = cut.y + cut.depth / 2;
	const stations = sections.map(function (s) { return center + s.along; });
	const xs = patchAxis(left, right, horizontal ? 26 : 6, base.xs, horizontal ? stations : []);
	const ys = patchAxis(top, bottom, horizontal ? 6 : 26, base.ys, horizontal ? [] : stations);
	const across = horizontal ? ys : xs, along = horizontal ? xs : ys;
	const heights = new Float32Array(xs.length * ys.length);
	const surface = { elevation: base }, profile = fissureProfile(style);
	const halfLength = (horizontal ? cut.width : cut.depth) / 2, breadth = horizontal ? cut.depth : cut.width;
	const banks = along.map(function (a) { return interpolateSection(sections, a - center); });
	const crossCenter = horizontal ? cut.y : cut.x;
	for (const [row, a] of along.entries()) {
		const bank = banks[row];
		if (!bank) continue;
		const u = a - center, { low, high } = bank;
		// A lowered vertex affects all its neighbouring triangles. Keep the
		// outside of every surveyed lip at grade, including between stations.
		const previous = banks[row - 1] ?? bank, next = banks[row + 1] ?? bank;
		const safeLow = crossCenter + Math.max(low, previous.low, next.low);
		const safeHigh = crossCenter + Math.min(high, previous.high, next.high);
		const end = Math.max(0, halfLength - Math.abs(u));
		const taper = style === 'industrial' ? Math.min(1, end / 12) : Math.min(1, end / (breadth * .43));
		const depth = Math.min(96, breadth * .56) * taper * (style === 'industrial' ? .82 : .94 + .06 * Math.sin(u / 95 + phase));
		let band = 0;
		for (const [col, v] of across.entries()) {
			const x = horizontal ? a : v, y = horizontal ? v : a;
			const fraction = (v - crossCenter - low) / (high - low);
			let h = groundHeight(surface, { x, y });
			if (fraction > 0 && fraction < 1 && (across[col - 1] ?? v) >= safeLow && (across[col + 1] ?? v) <= safeHigh) {
				while (band + 2 < profile.length && fraction > (profile[band + 1]?.across ?? 1)) band++;
				const l = profile[band], r = profile[band + 1];
				if (l && r) h -= depth * (l.depth + (r.depth - l.depth) * (fraction - l.across) / (r.across - l.across));
			}
			heights[horizontal ? col * xs.length + row : row * xs.length + col] = h;
		}
	}
	return { xs, ys, heights, left, right, top, bottom };
};
