import { Vector3 } from 'three';
import { forEachSightSource } from './battlefield-fog';
import { SQUAD_SIZE } from './pilots';
import type { CombatStateView, Point } from './simulation';

// Sample live rigs once for all world objects, including the portions of beams
// that cross between two squadmates' separate fields of view.
export const createCombatSight = function () {
	const sources = Array.from({ length: SQUAD_SIZE }, function () { return new Vector3(); });
	const count = { value: -1 };
	const contains = function (x: number, y: number, margin = 0) {
		if (count.value < 0) return true;
		for (let i = 0; i < count.value; i++) {
			const source = sources[i];
			if (source && (x - source.x) ** 2 + (y - source.y) ** 2 <= (source.z + margin) ** 2) return true;
		}
		return false;
	};
	return {
		uniforms: { sightSources: { value: sources }, sightCount: count },
		update: function (state: CombatStateView) {
			count.value = state.mission?.fog ? 0 : -1;
			if (count.value < 0) return;
			forEachSightSource(state, function (point, range) {
				const source = sources[count.value];
				if (!source) return;
				source.set(point.x, point.y, range);
				count.value++;
			});
		},
		contains,
		visible: function (point: Point) { return contains(point.x, point.y); },
	};
};

export type CombatSight = ReturnType<typeof createCombatSight>;

export const combatSightFragment = `
	varying vec2 sightPoint;
	uniform int sightCount;
	uniform vec3 sightSources[${SQUAD_SIZE}];
	bool inSquadSight() {
		if (sightCount < 0) return true;
		for (int i = 0; i < sightCount; i++) {
			vec2 delta = sightPoint - sightSources[i].xy;
			if (dot(delta, delta) <= sightSources[i].z * sightSources[i].z) return true;
		}
		return false;
	}
`;
