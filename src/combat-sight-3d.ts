import { DataTexture, RedFormat, UnsignedByteType, Vector2, Vector3 } from 'three';
import { forEachSightSource } from './battlefield-fog';
import { nightHeadlightSight } from './night-sight';
import { SQUAD_SIZE } from './pilots';
import type { CombatStateView, Point } from './simulation';

// Sample live rigs once for all world objects, including the portions of beams
// that cross between two squadmates' separate fields of view.
export const createCombatSight = function () {
	const sources = Array.from({ length: SQUAD_SIZE }, function () { return new Vector3(); });
	const count = { value: -1 };
	const nightCells: { value: DataTexture | null } = { value: null };
	const nightGrid = { value: new Vector2(1, 0) };
	const useNightCells = { value: false };
	let lights: ReturnType<typeof nightHeadlightSight>;
	let sampledAt: number | undefined;
	const releaseCells = function () { nightCells.value?.dispose(); nightCells.value = null; sampledAt = undefined; };
	const contains = function (x: number, y: number, margin = 0) {
		if (count.value < 0) return true;
		for (let i = 0; i < count.value; i++) {
			const source = sources[i];
			if (source && (x - source.x) ** 2 + (y - source.y) ** 2 <= (source.z + margin) ** 2) return true;
		}
		if (!lights) return false;
		// Long tracers may cross the lit area while their head is still outside
		// it. Keep those candidates and let the fragment shader clip the trail.
		return margin > 0 ? (x - lights.x) ** 2 + (y - lights.y) ** 2 <= (lights.range + margin) ** 2 : lights.contains({ x, y });
	};
	return {
		uniforms: { sightSources: { value: sources }, sightCount: count, nightCells, nightGrid, useNightCells },
		update: function (state: CombatStateView) {
			const fog = state.mission?.fog;
			count.value = fog ? 0 : -1;
			lights = fog ? nightHeadlightSight(state) : undefined;
			useNightCells.value = Boolean(lights && fog?.nightLit);
			if (!fog?.nightLit) releaseCells();
			else if (lights) {
				if (nightCells.value?.image.data !== fog.nightLit) {
					releaseCells();
					nightCells.value = new DataTexture(fog.nightLit, fog.columns, fog.rows, RedFormat, UnsignedByteType);
					nightCells.value.needsUpdate = true;
				} else if (sampledAt !== state.time) nightCells.value.needsUpdate = true;
				sampledAt = state.time;
				nightGrid.value.set(fog.cellSize, fog.borderCells);
			}
			if (!fog) return;
			forEachSightSource(state, function (point, range) {
				const source = sources[count.value];
				if (!source) return;
				source.set(point.x, point.y, range);
				count.value++;
			});
		},
		contains,
		visible: function (point: Point) { return contains(point.x, point.y); },
		dispose: releaseCells,
	};
};

export type CombatSight = ReturnType<typeof createCombatSight>;

export const combatSightFragment = `
	varying vec2 sightPoint;
	uniform int sightCount;
	uniform vec3 sightSources[${SQUAD_SIZE}];
	uniform sampler2D nightCells;
	uniform vec2 nightGrid;
	uniform bool useNightCells;
	bool inSquadSight() {
		if (sightCount < 0) return true;
		for (int i = 0; i < sightCount; i++) {
			vec2 delta = sightPoint - sightSources[i].xy;
			if (dot(delta, delta) <= sightSources[i].z * sightSources[i].z) return true;
		}
		if (useNightCells) {
			ivec2 cell = ivec2(floor(sightPoint / nightGrid.x) + nightGrid.y);
			ivec2 size = textureSize(nightCells, 0);
			if (all(greaterThanEqual(cell, ivec2(0))) && all(lessThan(cell, size))) {
				return texelFetch(nightCells, cell, 0).r > .5;
			}
		}
		return false;
	}
`;
