import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, InstancedMesh, MeshBasicMaterial, Object3D, Vector2 } from 'three';
import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { createBiomeLifeLayer, type BiomeLife } from './biome-life-layer';
import type { MissionMap } from './campaign-types';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { mixSeed, randomSource } from './universe';

const tileSize = 360;
const tileLimit = 84;
const outerRange = 1520;
const palette = [0xb99752, 0xc5a661, 0xb99c59, 0xd3b873, 0xcbb374, 0xc2a168, 0xd2b97d] as const;
const squaredDistance = function (a: Point, b: Point) {
	return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
};

const grassShape = function (random: () => number) {
	const vertices: number[] = [], colors: number[] = [], bends: number[] = [];
	for (let blade = 0; blade < 5; blade++) {
		const angle = (blade + random() * .65) * Math.PI * 2 / 5;
		const dx = Math.cos(angle), dz = Math.sin(angle);
		const sx = random() * 6 - 3, sz = random() * 6 - 3;
		const tall = 7.4 + random() * 7.6, width = 1.1 + random() * 1.15;
		const splay = 3.1 + random() * 4.7;
		const point = function (t: number, side: number) {
			const spread = t * t * splay, w = (1 - t * .79) * width * side;
			vertices.push(sx + dx * spread - dz * w, tall * t, sz + dz * spread + dx * w);
			bends.push(t);
			const shade = .55 + t * .44 + blade * .035;
			colors.push(shade, shade, shade);
		};
		point(0, -1); point(0, 1); point(.64, -1);
		point(0, 1); point(.64, 1); point(.64, -1);
		point(.64, -1); point(.64, 1); point(1, 0);
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
	geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
	geometry.setAttribute('bladeLevel', new Float32BufferAttribute(bends, 1));
	return geometry;
};

const windMaterial = function (angle: number, phase: number) {
	const windClock = { value: phase };
	const windDirection = { value: new Vector2(Math.cos(angle), Math.sin(angle)) };
	const windObserver = { value: new Vector2() };
	const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false });
	material.customProgramCacheKey = function () { return 'steppe-grass-wind'; };
	material.onBeforeCompile = function (shader) {
		shader.uniforms['windClock'] = windClock;
		shader.uniforms['windDirection'] = windDirection;
		shader.uniforms['windObserver'] = windObserver;
		shader.vertexShader = `attribute float bladeLevel;
		uniform float windClock;
		uniform vec2 windDirection;
		uniform vec2 windObserver;
		${shader.vertexShader}`.replace('#include <begin_vertex>', `
			#include <begin_vertex>
			vec2 anchor = instanceMatrix[3].xz;
			float lane = dot(anchor, vec2(-windDirection.y, windDirection.x));
			float down = dot(anchor, windDirection);
			// Wrap a travelling front in world space so all visible patches
			// feel the same gust, and a sortie never runs out of wind.
			float travel = down - 228.0 * windClock
				+ 36.0 * sin(lane * 0.0105) + 14.0 * sin(lane * 0.025 - down * 0.009);
			float front = mod(travel + 728.0, 1456.0) - 728.0;
			float crest = 1.0 - smoothstep(6.0, 105.0, abs(front));
			float shoulder = 1.0 - smoothstep(12.0, 184.0, abs(front + 54.0));
			float belt = (0.63 * crest + 0.37 * shoulder) * (0.77 + 0.23 * cos(lane * 0.012));
			float follow = 1.0 - smoothstep(12.0, 115.0, abs(front + 238.0));
			float flutter = 0.5 + 0.5 * sin(7.4 * windClock - down * 0.046 + lane * 0.028);
			float bend = 2.2 + flutter * 1.35 + 12.3 * belt + 5.25 * follow;
			vec2 localWind = vec2(dot(windDirection, normalize(instanceMatrix[0].xz)),
				dot(windDirection, normalize(instanceMatrix[2].xz)));
			transformed.xz += localWind * (bend * bladeLevel * bladeLevel);
			transformed.y *= 1.0 - (0.59 * belt + 0.20 * follow) * bladeLevel;
			// Shrink smoothly into the painted ground cover at the detail limit.
			transformed *= 1.0 - smoothstep(1080.0, ${outerRange.toFixed(1)}, length(anchor - windObserver));
			vColor.rgb *= (1.0 + (0.44 * belt + 0.17 * follow) * (0.30 + 0.70 * bladeLevel));
		`);
	};
	return { material, update: function (time: number, observer: Point) {
		windClock.value = time + phase;
		windObserver.value.set(observer.x, observer.y);
	} };
};

const roadSegments = function (roads: readonly (readonly Point[])[]) {
	return roads.flatMap(function (road, index) {
		return road.flatMap(function (p, i) {
			const from = road[i - 1];
			if (!from) return [];
			const dx = p.x - from.x, dy = p.y - from.y, span = dx * dx + dy * dy;
			return span > 0 ? [{ x: from.x, y: from.y, dx, dy, span, halfWidth: index === 0 ? 26 : 20 }] : [];
		});
	});
};

type Road = ReturnType<typeof roadSegments>[number];
const roadDistance = function (p: Point, road: Road) {
	const dx = p.x - road.x, dy = p.y - road.y;
	const t = Math.min(1, Math.max(0, (dx * road.dx + dy * road.dy) / road.span));
	return Math.hypot(dx - road.dx * t, dy - road.dy * t);
};

export const createSteppeLife = function (map: MissionMap): BiomeLife | undefined {
	const terrain = map.terrain;
	if (map.biome !== 'steppe' || !terrain) return undefined;
	const turbines = terrain.obstacles.filter(function (o) { return o.kind === 'turbine'; });
	const roads = roadSegments(terrain.roads);
	if (!turbines.length && !roads.length) return undefined;
	const seed = mixSeed(map.seed, 0x57494e44);
	const random = randomSource(seed), noise = new SimplexNoise({ random });
	const tileHalf = tileSize / 2;
	const grassCells: { center: Point; weight: number; priority: number }[] = [];
	// Survey corridors and turbine stands both carry grass on the larger staged maps.
	for (let y = tileHalf; y < map.height + tileHalf; y += tileSize) for (let x = tileHalf; x < map.width + tileHalf; x += tileSize) {
		const center = { x, y };
		const toTurbine = Math.sqrt(turbines.reduce(function (min, turbine) { return Math.min(min, squaredDistance(center, turbine)); }, Infinity));
		const toRoad = roads.reduce(function (min, road) { return Math.min(min, roadDistance(center, road)); }, Infinity);
		const turbineWeight = Math.max(0, 1 - toTurbine / 1280);
		const roadWeight = Math.max(0, 1 - toRoad / 555);
		const weight = Math.max(turbineWeight, roadWeight * .66);
		if (weight < .075) continue;
		grassCells.push({ center, weight, priority: weight + random() * .32 });
	}
	if (!grassCells.length) return undefined;
	const layer = createBiomeLifeLayer();
	const geometry = grassShape(random);
	const wind = windMaterial(-.515 + (random() - .5) * .25, random() * 6.4);
	const pose = new Object3D(), color = new Color();
	const patches: { center: Point; mesh: InstancedMesh }[] = [];
	const boundary = terrain.site ? [...terrain.obstacles, terrain.site] : terrain.obstacles;
	const selected = grassCells.sort(function (a, b) { return b.priority - a.priority; }).slice(0, tileLimit);
	const tileKeys = new Set(selected.map(function ({ center }) { return `${center.x},${center.y}`; }));
	for (const { center, weight } of selected) {
		const cellRandom = randomSource(mixSeed(mixSeed(seed, center.x), center.y));
		const localRoads = roads.filter(function (road) { return roadDistance(center, road) < tileHalf * Math.SQRT2 + 46; });
		const localCover = boundary.filter(function (o) {
			return Math.abs(o.x - center.x) < o.width / 2 + tileHalf + 36 && Math.abs(o.y - center.y) < o.depth / 2 + tileHalf + 36;
		});
		const fadesLeft = !tileKeys.has(`${center.x - tileSize},${center.y}`), fadesRight = !tileKeys.has(`${center.x + tileSize},${center.y}`);
		const fadesTop = !tileKeys.has(`${center.x},${center.y - tileSize}`), fadesBottom = !tileKeys.has(`${center.x},${center.y + tileSize}`);
		const edgeFade = function (u: number, v: number) {
			let reach = 90;
			if (fadesLeft) reach = Math.min(reach, tileHalf + u - center.x);
			if (fadesRight) reach = Math.min(reach, tileHalf - u + center.x);
			if (fadesTop) reach = Math.min(reach, tileHalf + v - center.y);
			if (fadesBottom) reach = Math.min(reach, tileHalf - v + center.y);
			return reach / 90;
		};
		const placements = [];
		const spacing = 15;
		for (let y = center.y - tileHalf; y < center.y + tileHalf; y += spacing) {
			for (let x = center.x - tileHalf; x < center.x + tileHalf; x += spacing) {
				const u = x + cellRandom() * spacing, v = y + cellRandom() * spacing;
				if (u < 9 || v < 9 || u > map.width - 9 || v > map.height - 9) continue;
				const broad = noise.noise(u / 290, v / 275);
				const patches = noise.noise((u + v * .44) / 138, (v - u * .44) / 62);
				const small = noise.noise(u / 30, v / 30);
				const density = 1.06 * broad + .71 * patches + .31 * small + (.22 + weight * .42);
				if (cellRandom() > density * .54 * edgeFade(u, v) || localCover.some(function (o) {
					return Math.abs(o.x - u) < o.width / 2 + 17 && Math.abs(o.y - v) < o.depth / 2 + 17;
				})) continue;
				const at = { x: u, y: v };
				const shoulder = 3 + cellRandom() * 10;
				if (localRoads.some(function (road) { return roadDistance(at, road) < road.halfWidth + shoulder; })
					|| map.sites.some(function (site) { return squaredDistance(at, site) < 58 ** 2; })) continue;
				const tint = palette[Math.floor(cellRandom() * palette.length)] ?? palette[0];
				const size = .68 + cellRandom() ** .8 * .85;
				const tall = (.76 + cellRandom() * .45) * size;
				placements.push({ x: u, y: v, size, tall, tint, rotation: cellRandom() * Math.PI * 2 });
			}
		}
		if (!placements.length) continue;
		const mesh = new InstancedMesh(geometry, wind.material, placements.length);
		mesh.name = 'steppe-wind-straw';
		for (const [i, field] of placements.entries()) {
			pose.position.set(field.x, groundHeight(terrain, field) - .2, field.y);
			pose.rotation.y = field.rotation;
			pose.scale.set(field.size, field.tall, field.size);
			pose.updateMatrix(); mesh.setMatrixAt(i, pose.matrix);
			mesh.setColorAt(i, color.setHex(field.tint));
		}
		mesh.computeBoundingSphere();
		if (mesh.boundingSphere) mesh.boundingSphere.radius += 35; // Include the tips of wind-bent blades.
		layer.liveArt.add(mesh);
		patches.push({ center, mesh });
	}
	if (!patches.length) {
		geometry.dispose(); wind.material.dispose(); layer.dispose();
		return undefined;
	}
	const update = function (time: number, observer: Point) {
		wind.update(time, observer);
		for (const { center, mesh } of patches) {
			mesh.visible = squaredDistance(center, observer) <= (outerRange + tileHalf * Math.SQRT2) ** 2;
		}
	};
	update(0, map.drop);
	return { ...layer, update };
};
