import { expect, test } from 'bun:test';
import { Box3, Mesh, Vector3 } from 'three';
import { surveyBarrier } from '../src/barrier-shape';
import type { MissionMap } from '../src/campaign-types';
import { terrainPointClear } from '../src/field-terrain';
import { createOreCrane } from '../src/ore-crane';

const volcanicJunction = function (turn: boolean, direction: number): MissionMap {
	const point = function (across: number, along: number) {
		return turn ? { x: 1430 + along, y: 1985 + direction * across } : { x: 1430 + direction * across, y: 1985 + along };
	};
	const drop = point(-600, -25), objective = point(790, 30), extraction = point(-520, 490);
	const obstacles = [-540, 540].map(function (along) {
		return { kind: 'fissure' as const, ...point(along / 60, along), width: turn ? 820 : 137, depth: turn ? 137 : 820, height: 0 };
	});
	// Neither road vertex is on the cut's centerline.
	return { seed: 1, biome: 'volcanic', width: 3800, height: 4200, drop, objective, extraction, sites: [objective], landmarks: [],
		terrain: { obstacles, roads: [[drop, point(-280, 0), objective], [extraction, point(600, 550), objective]] } };
};

test('the crane, including the suspended hook, stays over blocked terrain beside a rotated or reflected haul crossing', function () {
	for (const turn of [true, false]) for (const direction of [-1, 1]) {
		const map = volcanicJunction(turn, direction), crane = createOreCrane(map);
		if (!crane) throw new Error('Missing ore crane at the haul crossing');
		try {
			const bounds = new Box3().setFromObject(crane.root, true);
			const overCut = map.terrain?.obstacles.some(function (cut) {
				return bounds.min.x >= cut.x - cut.width / 2 && bounds.max.x <= cut.x + cut.width / 2
					&& bounds.min.z >= cut.y - cut.depth / 2 && bounds.max.z <= cut.y + cut.depth / 2;
			});
			expect(overCut).toBe(true);
			expect(Math.hypot(crane.root.position.x - 1430, crane.root.position.z - 1985)).toBeLessThan(250);
		} finally { crane.dispose(); }
	}
});

test('the entire crane fits inside the tapered banks on either haul alignment', function () {
	for (const turn of [true, false]) {
		const map = volcanicJunction(turn, 1);
		if (!map.terrain) throw new Error('Missing haul route');
		const terrain = { ...map.terrain, obstacles: map.terrain.obstacles.map(function (o) { return surveyBarrier(o, 0, 'volcanic'); }) };
		const crane = createOreCrane({ ...map, seed: 0, terrain });
		if (!crane) throw new Error('Missing crane at a surveyed crossing');
		try {
			crane.root.updateMatrixWorld();
			const p = new Vector3();
			let vertices = 0, outside = 0;
			crane.root.traverse(function (part) {
				if (!(part instanceof Mesh)) return;
				const positions = part.geometry.getAttribute('position');
				vertices += positions.count;
				for (let i = 0; i < positions.count; i++) {
					p.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld);
					if (terrainPointClear(terrain, { x: p.x, y: p.z }, 0)) outside++;
				}
			});
			expect(vertices).toBeGreaterThan(0);
			expect(outside).toBe(0);
		} finally { crane.dispose(); }
	}
});

test('a field without an amber crossing keeps its existing scenery', function () {
	const map = volcanicJunction(false, 1), terrain = map.terrain;
	if (!terrain) throw new Error('Missing survey');
	const approachOnly = [map.drop, { x: 1430, y: 1985 }];
	expect(createOreCrane({ ...map, biome: 'tundra' })).toBeUndefined();
	expect(createOreCrane({ ...map, terrain: { obstacles: terrain.obstacles, roads: [approachOnly, ...terrain.roads] } })).toBeUndefined();
	expect(createOreCrane({ ...map, terrain: { obstacles: [], roads: terrain.roads } })).toBeUndefined();
});
