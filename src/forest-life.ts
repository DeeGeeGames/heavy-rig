import { DoubleSide, Group, InstancedMesh, MeshStandardMaterial, Object3D, Vector3, type BufferGeometry } from 'three';
import { createBiomeLifeLayer, type BiomeLife } from './biome-life-layer';
import type { TerrainMap } from './biome-layout';
import type { MissionMap } from './campaign-types';
import { forestClearings, forestFloorClear, forestStation, type ForestClearing } from './forest-approach';
import { fernGeometry, forestTriangles, timber } from './forest-art';
import { forestFloor } from './forest-floor';
import { forestFlock } from './forest-woodbirds';
import { groundHeight } from './terrain-elevation';
import { mixSeed, randomSource } from './universe';

type Log = readonly [number, number, number, number, number, number, number, number];
const loggingDeck: readonly Log[] = [
	[96, -276, 7.6, 202, -212, 7.9, 7.7, 7.1], [78, -267, 7.3, 189, -195, 7.2, 7.3, 6.6],
	[100, -262, 20.3, 196, -202, 19.7, 6.8, 6.2],
];
const windfall: readonly Log[] = [
	[-300, 191, 9.5, -175, 260, 8.2, 9.2, 6.2],
	[-258, 215, 12, -265, 230, 22, 3.1, 1.5], [-215, 238, 13, -219, 213, 19, 3.3, 1.1],
];

const shoulderBeds = [
	[-378, 87, 65, 17, 11, 23], [-227, 86, 41, 14, 8, 29], [-151, 77, 21, 10, 3, 20],
	[23, 88, 57, 17, 9, 27], [192, 103, 38, 16, 7, 22], [329, 91, 53, 18, 10, 28],
	[-301, -89, 77, 25, 11, 31], [-125, -79, 39, 15, 8, 24], [-32, -81, 33, 13, 7, 22],
	[292, -85, 29, 13, 5, 23],
] as const;
interface Fern { origin: Vector3; size: number; height: number; yaw: number }
const fernInstances = function () {
	const shapes = new Map<number, BufferGeometry>();
	let leaves: MeshStandardMaterial | undefined;
	return function (group: Group, variants: Map<number, Fern[]>) {
		const pose = new Object3D();
		for (const [variant, plants] of variants) {
			let shape = shapes.get(variant);
			if (!shape) {
				shape = fernGeometry(randomSource(0x4645524e + variant), variant >= 2);
				shapes.set(variant, shape);
			}
			leaves ??= new MeshStandardMaterial({ vertexColors: true, roughness: .94, flatShading: true, side: DoubleSide, emissive: 0x0e0e08 });
			const bed = new InstancedMesh(shape, leaves, plants.length);
			bed.name = 'elderholt-shoulder-ferns'; bed.receiveShadow = true;
			for (const [i, plant] of plants.entries()) {
				pose.position.copy(plant.origin);
				pose.scale.set(plant.size / 24, plant.height / 14, plant.size / 24);
				pose.rotation.y = plant.yaw; pose.updateMatrix();
				bed.setMatrixAt(i, pose.matrix);
			}
			group.add(bed);
		}
	};
};

const dressClearing = function (map: TerrainMap, patch: ForestClearing, index: number, staticArt: Group, addFerns: ReturnType<typeof fernInstances>) {
	const random = randomSource(mixSeed(map.seed ^ 0x6b21f0, index));
	const world = function (along: number, across: number, rise = 0) {
		const p = forestStation(patch, along, across);
		return new Vector3(p.x, groundHeight(map.terrain, p) + rise, p.y);
	};
	const floor = forestFloor(map, patch, random), wood = forestTriangles();
	const trees = map.terrain.obstacles.filter(function (o) { return o.kind === 'tree' && Math.hypot(o.x - patch.center.x, o.y - patch.center.y) < 720; });
	for (const tree of trees) {
		const x = tree.x - patch.center.x, y = tree.y - patch.center.y, w = tree.width;
		const r = patch.along.x * x + patch.along.y * y, n = patch.across.x * x + patch.across.y * y;
		if (tree.height <= 50) floor.patch(r - 2, n, w * .94, w * .72, 0x9d7e4e, .37);
		else floor.patch(r, n, w * 1.37, w, 0x574a32, .31);
		floor.patch(r, n + 1, w * .46, w * .41, 0x3a3227, .38);
	}
	const addTimber = function (pieces: readonly Log[], fresh: boolean) {
		for (const [dx, dz] of [[0, 0], [-38, -30], [58, -42], [-85, -64], [80, 62]] as const) {
			const fits = pieces.every(function ([r, n, , endR, endN, , radius]) {
				for (const t of [0, .25, .5, .75, 1]) {
					const p = forestStation(patch, dx + r + t * (endR - r), dz + n + t * (endN - n));
					if (!forestFloorClear(map, p, radius + 2)) return false;
				}
				return true;
			});
			if (!fits) continue;
			if (fresh && pieces.length > 1) floor.patch(150 + dx, -238 + dz, 143, 68, 0xa28550, .29, .28);
			for (const [r, n, base, endR, endN, endBase, radius, endRadius] of pieces) {
				timber(wood, world(r + dx, n + dz, base), world(endR + dx, endN + dz, endBase), radius, endRadius, fresh);
				if (base < 11) floor.patch(dx + (r + endR) / 2, dz + (n + endN) / 2, Math.hypot(endR - r, endN - n) * .53,
					radius * 1.78, 0x493b2e, .4, Math.atan2(endN - n, endR - r));
			}
			return;
		}
	};
	if (index === 0 || index % 2 === 1) addTimber(loggingDeck, true);
	if (index === 0 || index % 2 === 0) addTimber(windfall, false);
	if (index === 0) addTimber([[149, -161, 4.6, 202, -130, 4.4, 4.6, 3.8]], true);
	for (const [r, n, count] of [[49, -189, 16], [238, -240, 17], [19, -307, 12], [-190, 273, 7], [103, 213, 6]] as const) {
		for (let i = 0; i < (index === 0 ? count : 4); i++) {
			const x = r + (random() - .5) * 70, z = n + (random() - .5) * 43;
			if (!forestFloorClear(map, forestStation(patch, x, z), 8)) continue;
			const length = 4 + random() * (i % 5 === 0 ? 27 : 9), angle = random() * 2 * Math.PI;
			wood.tri(world(x, z, 1.3), world(x + Math.cos(angle + 1.5) * 2, z + Math.sin(angle + 1.5) * 2, 1.8),
				world(x + Math.cos(angle) * length, z + Math.sin(angle) * length, 1), i % 5 ? 0xc1a374 : 0x776345);
		}
	}
	const variants = new Map<number, Fern[]>();
	const fernBed = function (r: number, n: number, breadth: number, depth: number, count: number, size: number, gold = false) {
		let grown = 0;
		for (let i = 0; i < count; i++) {
			const angle = random() * 2 * Math.PI, radius = Math.sqrt(random());
			const along = r + Math.cos(angle) * breadth * radius, across = n + Math.sin(angle) * depth * radius;
			const spread = size * (.53 + .55 * random());
			if (!forestFloorClear(map, forestStation(patch, along, across), spread * .55)) continue;
			const variant = (gold && i % 4 !== 0 ? 2 : 0) + Math.floor(random() * 2);
			let plants = variants.get(variant);
			if (!plants) { plants = []; variants.set(variant, plants); }
			plants.push({ origin: world(along, across, .32), size: spread, height: spread * (.38 + .27 * random()), yaw: random() * Math.PI * 2 });
			grown++;
		}
		if (grown > 0 && forestFloorClear(map, forestStation(patch, r, n), 2))
			floor.patch(r, n, breadth + 12, depth + 7, gold ? 0x7c7142 : 0x4b5b38, .27);
	};
	for (const [i, [r, gap, span, depth, count, size]] of shoulderBeds.entries()) {
		if (index !== 0 && i % 2 === index % 2) continue;
		const n = r * (r < 0 ? patch.incomingSlope : patch.outgoingSlope) + gap;
		fernBed(r, n, span, depth, index === 0 ? count : Math.ceil(count * .7), size);
	}
	if (index === 0) {
		fernBed(-352, 215, 65, 34, 14, 28); fernBed(-172, 292, 63, 25, 10, 24);
		fernBed(120, 265, 45, 28, 10, 24, true); fernBed(317, 212, 62, 28, 10, 30);
	}
	fernBed(316, -307, 43, 27, 10, 24, true);
	const group = new Group();
	group.name = 'elderholt-logging-clearing';
	addFerns(group, variants);
	const logs = wood.mesh('elderholt-timber-and-slash');
	logs.castShadow = true;
	group.add(logs, floor.mesh());
	staticArt.add(group);
};

export const createForestLife = function (map: MissionMap): BiomeLife | undefined {
	if (map.biome !== 'forest' || !map.terrain) return undefined;
	const clearings = forestClearings(map);
	if (!clearings.length) return undefined;
	const field = { ...map, terrain: map.terrain };
	const layer = createBiomeLifeLayer(), addFerns = fernInstances();
	for (const [i, patch] of clearings.entries()) dressClearing(field, patch, i, layer.staticArt, addFerns);
	return { ...layer, update: forestFlock(field, clearings, layer.liveArt) };
};
