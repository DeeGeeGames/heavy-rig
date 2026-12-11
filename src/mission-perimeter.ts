import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, MathUtils, Mesh, MeshBasicMaterial, Vector3, type MeshStandardMaterial } from 'three';
import type { MissionMap } from './campaign-types';
import { groundHeight } from './terrain-elevation';
import { randomSource } from './universe';

type Ground = Mesh<BufferGeometry, MeshStandardMaterial>;
type Vertex = readonly [x: number, height: number, z: number];
type Band = readonly [distance: number, height: number, pigment: number];
interface MeshData { positions: number[]; colors: number[]; uv: number[]; indices: number[] }
interface Edge {
	u: number; v: number; du: number; dv: number;
	length: number; axis: readonly number[]; firstVertex: number; vertexStep: number;
}
interface EdgeSample { at: number; height: number; color: Color; normal: Vector3 }
type DetailPoint = (at: number, distance: number, relief: number) => Vertex;

const meshData = function (): MeshData { return { positions: [], colors: [], uv: [], indices: [] }; };
const vertex = function (data: MeshData, point: Vertex, color: Color, shade = 1) {
	const index = data.positions.length / 3;
	data.positions.push(...point); data.colors.push(color.r * shade, color.g * shade, color.b * shade);
	return index;
};
const joinRows = function (data: MeshData, first: number, count: number, next = first + count) {
	for (let i = 0; i < count - 1; i++) {
		data.indices.push(first + i, next + i, next + i + 1, first + i, next + i + 1, first + i + 1);
	}
};

const surveyEdges = function ({ width, height, terrain }: MissionMap): readonly Edge[] {
	const xs = terrain?.elevation?.xs ?? [0, width], ys = terrain?.elevation?.ys ?? [0, height];
	const reverseAxis = function (axis: readonly number[], length: number) { return [...axis].reverse().map(function (p) { return length - p; }); };
	return [
		{ u: 0, v: 0, du: 1, dv: 0, length: width, axis: xs, firstVertex: 0, vertexStep: 1 },
		{ u: 1, v: 0, du: 0, dv: 1, length: height, axis: ys, firstVertex: xs.length - 1, vertexStep: xs.length },
		{ u: 1, v: 1, du: -1, dv: 0, length: width, axis: reverseAxis(xs, width), firstVertex: xs.length * ys.length - 1, vertexStep: -1 },
		{ u: 0, v: 1, du: 0, dv: -1, length: height, axis: reverseAxis(ys, height), firstVertex: xs.length * (ys.length - 1), vertexStep: -xs.length },
	];
};

// Subdivide the actual survey edge. Both meshes then meet at every elevation
// vertex, including the extra, irregularly spaced samples near a fissure.
const edgeSamples = function (map: MissionMap, ground: Ground, edge: Edge): EdgeSample[] {
	const elevation = map.terrain?.elevation, colors = ground.geometry.getAttribute('color'), normals = ground.geometry.getAttribute('normal');
	const samples: EdgeSample[] = [];
	let previous: EdgeSample | undefined;
	for (const [i, at] of edge.axis.entries()) {
		const index = edge.firstVertex + i * edge.vertexStep;
		const color = elevation && colors ? new Color().fromBufferAttribute(colors, index) : new Color(0xffffff);
		const normal = elevation ? new Vector3(normals.getX(index), normals.getZ(index), -normals.getY(index)) : new Vector3(0, 1, 0);
		const current = { at, height: (elevation?.heights[index] ?? 0) + ground.position.y, color, normal };
		if (previous) {
			const steps = Math.ceil((at - previous.at) / 36);
			for (let step = 0; step < steps; step++) {
				const t = step / steps;
				samples.push({ at: MathUtils.lerp(previous.at, at, t), height: MathUtils.lerp(previous.height, current.height, t),
					color: previous.color.clone().lerp(color, t), normal: previous.normal.clone().lerp(normal, t) });
			}
		}
		previous = current;
	}
	if (previous) samples.push(previous);
	return samples;
};

const terrainRelief = { volcanic: 34, tundra: 18, forest: 31, steppe: 16, crystal: 26 } as const;

// Continue the painted ground as one closed ring, with denser rows beside the
// survey seam and broad strips in the distance. Share corner vertices so the
// geometry and its lighting meet without a diagonal seam.
const extendTerrain = function (map: MissionMap, ground: Ground, biome: keyof typeof terrainRelief) {
	const { width, height } = map;
	const data = meshData();
	const seam: { index: number; normal: Vector3 }[] = [];
	const distances = [0, 44, 100, 180, 300, 460, 680, 980, 1380, 1900, 2600, 3600, 5000, Math.max(8192, width, height)];
	const count = distances.length;
	const color = new Color(), neutral = new Color(0xffffff);
	const amplitude = terrainRelief[biome];
	const phase = randomSource(map.seed ^ 0x5ad930e)() * Math.PI * 2;
	for (const edge of surveyEdges(map)) {
		for (const sample of edgeSamples(map, ground, edge).slice(0, -1)) {
			const first = data.positions.length / 3, t = sample.at / edge.length;
			seam.push({ index: first, normal: sample.normal });
			for (const distance of distances) {
				const x = (edge.u + edge.du * t) * (width + 2 * distance) - distance;
				const z = (edge.v + edge.dv * t) * (height + 2 * distance) - distance;
				const envelope = Math.exp(-distance / 220);
				const roll = .64 * Math.sin(x / 281 + z / 337 + phase) + .36 * Math.sin(x / 173 - z / 199 - phase);
				const y = sample.height * envelope + (1 - envelope) * (amplitude * roll - 6);
				vertex(data, [x, y, z], color.copy(sample.color).lerp(neutral, 1 - envelope), 1 + (1 - envelope) * roll * .07);
				data.uv.push(x / width, 1 - z / height);
			}
			if (first) joinRows(data, first - count, count);
		}
	}
	joinRows(data, data.positions.length / 3 - count, count, 0);
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(data.positions, 3));
	geometry.setAttribute('color', new Float32BufferAttribute(data.colors, 3));
	geometry.setAttribute('uv', new Float32BufferAttribute(data.uv, 2));
	geometry.setIndex(data.indices); geometry.computeVertexNormals();
	const normals = geometry.getAttribute('normal');
	for (const { index, normal } of seam) normals.setXYZ(index, normal.x, normal.y, normal.z);
	const root = new Mesh(geometry, ground.material);
	root.name = `${biome}-perimeter`; root.userData['inkGround'] = true; root.receiveShadow = true;
	return { root, dispose: function () { geometry.dispose(); root.removeFromParent(); } };
};

const shallows: readonly Band[] = [
	[0, 0, 0xa5a06a], [13, 0, 0x839876], [37, 0, 0x64968a], [69, 0, 0x487f7b],
	[139, 0, 0x3f7474], [248, 0, 0x3b6c70], [610, 0, 0x39666c],
];
const terraceBands = function (width: number): readonly Band[] {
	return [
		[0, 0, 0xaf9564], [7, 0, 0xb59a67], [13, -8, 0x987647], [20, -23, 0x846443],
		[35, -24, 0x927a53], [69, -27, 0x9e865c], [width * .55, -33, 0xa38962], [width, -31, 0xab9163],
		[width + 13, -14, 0x846747], [width + 27, -13, 0x907450], [width + 69, -11, 0xac9165],
		[width + 245, -10, 0xae9465], [width + 720, -9, 0xaa936b],
	];
};

const patch = function (data: MeshData, [x, y, z]: Vertex, width: number, depth: number, yaw: number, color: Color, rise = 0) {
	const center = vertex(data, [x, y + rise, z], color);
	const segments = 8, c = Math.cos(yaw), s = Math.sin(yaw);
	for (let i = 0; i < segments; i++) {
		const angle = -i * 2 * Math.PI / segments;
		const dx = Math.cos(angle) * width, dz = Math.sin(angle) * depth;
		vertex(data, [x + dx * c - dz * s, y, z + dx * s + dz * c], color, rise ? .84 + .13 * Math.sin(angle) : 1);
		data.indices.push(center, center + i + 1, center + 1 + (i + 1) % segments);
	}
};
const reeds = function (data: MeshData, [x, y, z]: Vertex, size: number, random: () => number, tone: Color) {
	for (let i = 0; i < 9; i++) {
		const bx = x + (random() - .5) * 21 * size, bz = z + (random() - .5) * 13 * size;
		const height = (7 + random() * 11) * size, width = (1.7 + random() * 1.6) * size;
		tone.setHex(i % 3 ? 0x8e9656 : 0xc1b773);
		const first = vertex(data, [bx - width, y, bz], tone);
		vertex(data, [bx + width, y, bz], tone);
		vertex(data, [bx + (random() - .18) * 8 * size, y + height, bz + 4 * size], tone);
		data.indices.push(first, first + 1, first + 2);
	}
};

const marshDetails = function (data: MeshData, point: DetailPoint, at: number, lip: number, length: number, random: () => number, tone: Color) {
	reeds(data, point(at, Math.max(32, lip + (random() - .72) * 73), 1), .7 + random() * .9, random, tone);
	if (random() < .23) {
		const distance = lip + 65 + random() * 330, halfWidth = 17 + random() * 34, halfDepth = 8 + random() * 17, yaw = random() - .5;
		patch(data, point(at, distance, 1.3), halfWidth * 1.23, halfDepth * 1.33, yaw, tone.setHex(0x71917b));
		patch(data, point(at, distance, 2.4), halfWidth, halfDepth, yaw, tone.setHex(0x839154));
		reeds(data, point(at, distance, 3), .95, random, tone);
	}
	for (let i = 0; i < 3; i++) {
		const distance = lip + 55 + random() * 520, halfWidth = 11 + random() * 35;
		patch(data, point(Math.min(length, at + random() * 48), distance, 1.7),
			halfWidth, 1.6 + random() * 1.9, -.68, tone.setHex(i ? 0x719e92 : 0x548482));
	}
};
const terraceRocks = function (data: MeshData, point: DetailPoint, at: number, lip: number, length: number, random: () => number, tone: Color) {
	const distance = lip + 38 + random() * 20;
	for (let i = 0; i < 4; i++) {
		const along = MathUtils.clamp(at + (random() - .5) * 40, 0, length);
		patch(data, point(along, distance + random() * 13, -25), 5 + random() ** 2 * 26,
			3 + random() * 12, random() * Math.PI, tone.setHex(i % 3 ? 0x9d855a : 0xb79e72), 3 + random() * 8);
	}
};

// This scenery belongs to the live mission scene outside the static terrain
// atlas. Splitting each edge into sections lets the camera cull the shore.
export const createMissionPerimeter = function (map: MissionMap, ground: Ground) {
	if (map.biome !== 'wetlands' && map.biome !== 'badlands') return extendTerrain(map, ground, map.biome);
	const wet = map.biome === 'wetlands';
	const { width, height } = map;
	const circuit = 2 * (width + height);
	const random = randomSource(map.seed ^ (wet ? 481193 : 121931));
	const root = new Group(); root.name = wet ? 'marsh-perimeter' : 'badlands-perimeter';
	const paint = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
	const tone = new Color(), geometries: BufferGeometry[] = [];
	const addMesh = function (data: MeshData, material: MeshBasicMaterial | MeshStandardMaterial) {
		const geometry = new BufferGeometry(); geometries.push(geometry);
		geometry.setAttribute('position', new Float32BufferAttribute(data.positions, 3));
		geometry.setAttribute('color', new Float32BufferAttribute(data.colors, 3)); geometry.setIndex(data.indices);
		if (data.uv.length) {
			geometry.setAttribute('uv', new Float32BufferAttribute(data.uv, 2));
			geometry.computeVertexNormals();
		}
		geometry.computeBoundingSphere();
		const mesh = new Mesh(geometry, material); mesh.userData['inkGround'] = true;
		mesh.receiveShadow = material === ground.material; root.add(mesh);
	};
	// Whole wavelengths around the perimeter close the shore and its color bands
	// at the final corner for every map size.
	const wave = function (at: number, scale: number, phase = 0) {
		return Math.sin(2 * Math.PI * Math.round(circuit / (scale * 2 * Math.PI)) * at / circuit + phase);
	};
	const shore = wet
		? function (at: number) { return 144 + 67 * wave(at, 194) + 43 * wave(at, 72) + 15 * wave(at, 31); }
		: function (at: number) { return 155 + 53 * wave(at, 189) + 36 * wave(at, 71, 1.7) + 15 * wave(at, 39, Math.PI / 2); };
	const distant = meshData();
	const horizonStart = 1600, horizonEnd = Math.max(8192, width, height);
	const horizonColor = new Color(wet ? 0x426c6f : 0x9c8867);
	const addDetail = wet ? marshDetails : terraceRocks;
	let travelled = 0;
	for (const edge of surveyEdges(map)) {
		const samples = edgeSamples(map, ground, edge);
		const point = function (at: number, distance: number, edgeHeight: number, relief = 0): Vertex {
			const t = at / edge.length;
			const x = (edge.u + edge.du * t) * (width + 2 * distance) - distance;
			const z = (edge.v + edge.dv * t) * (height + 2 * distance) - distance;
			const base = wet ? edgeHeight * Math.exp(-distance / 400) - Math.min(8, distance * .025)
				: edgeHeight * Math.exp(-distance / 350) + Math.min(1, distance / 140) * (3.4 * Math.sin(x / 135 + z / 119) + 4.8 * Math.sin(x / 302 - z / 215));
			return [x, base + relief, z];
		};
		const horizonPoint = function (at: number, distance: number): Vertex {
			const [x, , z] = point(at, distance, 0);
			return [x, -8, z];
		};
		const detailPoint = function (at: number, distance: number, relief: number): Vertex {
			const t = at / edge.length;
			const onEdge = { x: (edge.u + edge.du * t) * width, y: (edge.v + edge.dv * t) * height };
			return point(at, distance, groundHeight(map.terrain, onEdge) + ground.position.y, relief);
		};
		let nextDetail = 15;
		const sectionSize = 32;
		for (let start = 0; start < samples.length - 1; start += sectionSize) {
			const bank = meshData(), landscape = meshData();
			const section = samples.slice(start, start + sectionSize + 1);
			for (const [i, sample] of section.entries()) {
				const at = travelled + sample.at, lip = shore(at);
				const bankStart = bank.positions.length / 3;
				for (const fraction of [0, .5, 1]) {
					const p = point(sample.at, fraction * lip, sample.height);
					vertex(bank, p, sample.color);
					bank.uv.push(MathUtils.pingpong(p[0], width) / width, 1 - MathUtils.pingpong(p[2], height) / height);
				}
				if (i > 0) joinRows(bank, bankStart - 3, 3);
				const span = Math.max(144, 205 + 69 * wave(at, 259) + 37 * wave(at, 113, 2.67) + 16 * wave(at, 40));
				const bands = wet ? shallows : terraceBands(span);
				const startBand = landscape.positions.length / 3;
				for (const [offset, level, pigment] of bands) {
					const p = point(sample.at, lip + offset, sample.height, level);
					const shade = wet ? .95 + .045 * wave(at, 140, offset / 299) : .91 + .071 * wave(at, 316, offset / 145) + .036 * wave(at, 83, offset / 198 + Math.PI / 2);
					vertex(landscape, p, tone.setHex(pigment), shade);
				}
				vertex(landscape, horizonPoint(sample.at, horizonStart), horizonColor);
				const rowSize = bands.length + 1;
				if (i > 0) joinRows(landscape, startBand - rowSize, rowSize);
			}
			const end = section.at(-1)?.at ?? 0;
			while (nextDetail < end) {
				addDetail(landscape, detailPoint, nextDetail, shore(travelled + nextDetail), edge.length, random, tone);
				nextDetail += wet ? 25 + random() * 46 : 96 + random() * 174;
			}
			addMesh(bank, ground.material); addMesh(landscape, paint);
		}
		const first = distant.positions.length / 3;
		for (const at of [0, edge.length]) {
			vertex(distant, horizonPoint(at, horizonStart), horizonColor);
			vertex(distant, horizonPoint(at, horizonEnd), horizonColor);
		}
		joinRows(distant, first, 2);
		travelled += edge.length;
	}
	addMesh(distant, paint);
	return { root, dispose: function () {
		for (const geometry of geometries) geometry.dispose();
		paint.dispose(); root.removeFromParent(); root.clear();
	} };
};
