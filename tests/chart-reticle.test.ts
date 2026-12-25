import { expect, test } from 'bun:test';
import { chartMarkerScale, chartPoint, chartZoomLimit, placeChartReticle } from '../src/chart-reticle';
import { directionalControl } from '../src/menu-focus';
import { PLANETS } from '../src/universe';

test('keyboard and D-pad can reach every star and leave it at overview and detail scales', function () {
	const compact = 240;
	for (const width of [compact, 800, compact * chartZoomLimit(compact)]) {
		const radius = 14 * chartMarkerScale(width);
		const markers = PLANETS.map(function (world) {
			const point = chartPoint(world.x, world.y);
			const x = point.x / 100 * width, y = point.y / 100 * width * .66;
			return { id: world.id, getBoundingClientRect: function () {
				return { left: x - radius, right: x + radius, top: y - radius, bottom: y + radius };
			} };
		});
		const paths = new Map(markers.map(function (marker) {
			const neighbors = new Set<typeof marker.id>();
			for (const direction of ['left', 'right', 'up', 'down'] as const) {
				const next = directionalControl(markers, marker, direction);
				if (next) neighbors.add(next.id);
			}
			return [marker.id, neighbors] as const;
		}));
		// A reachable star can still trap the player if all its exits point back
		// to the same small cluster. Check both directions from every start.
		for (const start of paths.keys()) {
			const reachable = new Set([start]);
			for (const id of reachable) {
				for (const next of paths.get(id) ?? []) reachable.add(next);
			}
			expect(reachable.size).toBe(PLANETS.length);
		}
	}
});

test('aiming past the camera stop reaches edge systems without exposing the void', function () {
	const beforeEdge = placeChartReticle(.2, 1200, 600);
	expect(beforeEdge).toEqual({ pan: -240, reticle: 0 });
	const edge = placeChartReticle(.46, 1200, 600);
	expect(edge.pan + 1200 / 2).toBe(600 / 2);
	expect(edge.reticle - edge.pan).toBeCloseTo(.46 * 1200);
	const otherEdge = placeChartReticle(-.46, 1200, 600);
	expect(otherEdge.pan).toBe(-edge.pan);
	expect(otherEdge.reticle).toBe(-edge.reticle);
	const atStop = placeChartReticle(.5, 1200, 600, 10);
	expect(atStop.pan).toBe(edge.pan);
	expect(atStop.reticle).toBe(290);
});

test('zoom keeps the same system under the reticle even when the overview cannot pan', function () {
	const system = .35;
	const overview = placeChartReticle(system, 500, 600);
	const detail = placeChartReticle(system, 1500, 600);
	expect(overview.pan).toBe(0);
	expect(overview.reticle).toBeCloseTo(175);
	expect((detail.reticle - detail.pan) / 1500).toBeCloseTo(system);
	expect(detail.reticle).toBeLessThan(overview.reticle);
});
