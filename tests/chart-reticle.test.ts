import { expect, test } from 'bun:test';
import { placeChartReticle } from '../src/chart-reticle';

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
