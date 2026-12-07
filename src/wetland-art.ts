import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial } from 'three';
import { barrierPoint, barrierSections, interpolateSection, type BarrierSection } from './barrier-shape';
import type { FieldTerrain, TerrainObstacle } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { channelTreatment } from './terrain-treatments';
import { randomSource } from './universe';

type Bank = -1 | 1;
const banks = [-1, 1] as const;
const bankEdge = function (section: BarrierSection, side: Bank) {
	return side < 0 ? section.low : section.high;
};
const lerp = function (a: number, b: number, t: number) {
	return a + (b - a) * t;
};

const shoreline = function (pool: TerrainObstacle) {
	const sections = barrierSections(pool);
	const first = sections[0], last = sections.at(-1);
	if (!first || !last || first.along >= last.along) return undefined;
	const start = first.along, end = last.along, length = end - start;
	const phase = pool.x * .013 + pool.y * .008;
	const world = function (along: number, across: number): Point {
		return barrierPoint(pool, along, across);
	};
	const at = function (along: number): BarrierSection {
		return interpolateSection(sections, along);
	};
	// Keep every footprint corner. Intermediate samples add texture and relief
	// without changing where the painted water and the navigation boundary meet.
	const sample = function (spacing: number) {
		const rows = [first];
		for (const [i, right] of sections.entries()) {
			const left = sections[i - 1];
			if (!left) continue;
			const span = right.along - left.along;
			const count = Math.ceil(span / spacing);
			for (let j = 1; j < count; j++) {
				const t = j / count;
				rows.push({ along: lerp(left.along, right.along, t), low: lerp(left.low, right.low, t), high: lerp(left.high, right.high, t) });
			}
			rows.push(right);
		}
		return rows;
	};
	return { first, last, start, end, length, world, at, sample, phase };
};

type Shoreline = NonNullable<ReturnType<typeof shoreline>>;

const outline = function (shore: Shoreline, rows: readonly BarrierSection[], inset: (section: BarrierSection, side: Bank) => number) {
	const path = new Path2D();
	const append = function (section: BarrierSection, side: Bank, first: boolean) {
		const p = shore.world(section.along, bankEdge(section, side) - side * inset(section, side));
		if (first) path.moveTo(p.x, p.y); else path.lineTo(p.x, p.y);
	};
	for (const [i, section] of rows.entries()) append(section, -1, i === 0);
	for (const section of [...rows].reverse()) append(section, 1, false);
	path.closePath();
	return path;
};

const waterBands = [[.06, '#55796e'], [.14, '#446d66'], [.27, '#3b6664'], [.43, '#365f60']] as const;

const paintChannel = function (ctx: CanvasRenderingContext2D, shore: Shoreline, engineered: boolean, random: () => number) {
	const rows = shore.sample(16);
	const water = outline(shore, rows, function () { return 0; });
	ctx.save();
	if (!engineered) {
		ctx.lineJoin = 'round'; ctx.strokeStyle = '#676b49';
		for (const [alpha, reach] of [[.12, 35], [.17, 18], [.26, 10]] as const) {
			ctx.globalAlpha = alpha; ctx.lineWidth = reach * 2; ctx.stroke(water);
		}
	}
	ctx.globalAlpha = 1; ctx.fillStyle = engineered ? '#3f5e59' : '#6d806f';
	ctx.fill(water); ctx.clip(water);
	for (const [depth, color] of waterBands) {
		const band = outline(shore, rows, function ({ along, low, high }, side) {
			const scallop = engineered ? 1 : 1 + .65 * Math.sin(along / 120 + shore.phase * side) + .27 * Math.sin(along / 50 + side);
			return (high - low) / 2 * depth * scallop;
		});
		ctx.fillStyle = color; ctx.fill(band);
	}
	const midpoint = shore.at((shore.start + shore.end) / 2);
	for (let i = 0; i < shore.length * (midpoint.high - midpoint.low) / 2700; i++) {
		const along = lerp(shore.start, shore.end, random());
		const { low, high } = shore.at(along);
		const { x, y } = shore.world(along, lerp(low, high, random()));
		const span = 4 + random() ** 3 * 35, tilt = random() * 1.3;
		ctx.beginPath(); ctx.moveTo(x, y);
		ctx.lineTo(x + span * .43, y - span * .38);
		ctx.lineTo(x + span * .58, y - span * .36 - tilt);
		ctx.lineTo(x + span, y - span * .75);
		ctx.globalAlpha = .12 + random() * .38;
		ctx.strokeStyle = random() > .17 ? '#acbfb0' : '#223f43';
		ctx.lineWidth = 1.5 + random() * 2; ctx.stroke();
	}
	if (!engineered) for (const side of banks) {
		for (let i = 0; i < 9 + shore.length / 115; i++) {
			const along = lerp(shore.start, shore.end, random());
			const edge = bankEdge(shore.at(along), side);
			const reach = 10 + random() ** 2 * 26, span = 16 + random() * 53;
			const tongue = [[-.55, 8], [-.15, -reach * .56], [.34, -reach], [.65, -reach * .60], [.78, 7]] as const;
			ctx.beginPath();
			for (const [j, [run, offset]] of tongue.entries()) {
				const point = shore.world(along + span * run, edge + side * offset);
				if (j === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y);
			}
			ctx.closePath(); ctx.globalAlpha = .31 + random() * .24;
			ctx.fillStyle = i % 3 ? '#8e9474' : '#b1a37c'; ctx.fill();
		}
	}
	ctx.restore();
};

export const paintWetlandChannels = function (ctx: CanvasRenderingContext2D, terrain: FieldTerrain, seed: number) {
	const engineered = channelTreatment(seed) === 'sluice';
	const random = randomSource(seed ^ 0x74bd);
	for (const pool of terrain.obstacles) {
		if (pool.kind !== 'channel') continue;
		const shore = shoreline(pool);
		if (shore) paintChannel(ctx, shore, engineered, random);
	}
};

type Vertex = readonly [number, number, number];
const sceneryBuffer = function () {
	const positions: number[] = [], colors: number[] = [];
	const tint = new Color();
	const triangle = function (a: Vertex, b: Vertex, c: Vertex, pigment: number, shade = 1) {
		positions.push(...a, ...b, ...c);
		tint.setHex(pigment).multiplyScalar(shade);
		for (let i = 0; i < 3; i++) colors.push(tint.r, tint.g, tint.b);
	};
	const quad = function (a: Vertex, b: Vertex, c: Vertex, d: Vertex, pigment: number, shade = 1) {
		triangle(a, b, d, pigment, shade);
		triangle(b, c, d, pigment, shade);
	};
	const build = function () {
		if (!positions.length) return undefined;
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
		geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
		return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false }));
	};
	return { triangle, quad, build };
};

type SceneryBuffer = ReturnType<typeof sceneryBuffer>;
type BankVertex = (along: number, across: number, height: number) => Vertex;
const tidalPigments = [0x737950, 0x7d8056, 0x8a7859, 0x544f3b] as const;
const sluicePigments = [0x77745f, 0xaa9b7b, 0x746e5c, 0x454d48] as const;

const buildBanks = function (faces: SceneryBuffer, shore: Shoreline, engineered: boolean, vertex: BankVertex, random: () => number) {
	const sections = shore.sample(engineered ? 42 : 16);
	for (const side of banks) {
		const pigment = engineered ? sluicePigments : tidalPigments;
		let previous: readonly Vertex[] | undefined;
		for (const section of sections) {
			const { along, low, high } = section, edge = bankEdge(section, side);
			const taper = Math.min(1, (high - low) / 50);
			const h = engineered ? 9 : (2 + Math.max(0, Math.sin(along / 126 + shore.phase + side * .9) + .40 * Math.sin(along / 42 + side)) * 11) * taper;
			const row = engineered
				? [vertex(along, edge + side * 12, .15), vertex(along, edge + side * 5, h + 1.2), vertex(along, edge, h + 1.2),
					vertex(along, edge - side * 2, 2), vertex(along, edge - side * 5, .3)]
				: [vertex(along, edge + side * (8 + h * .7) * taper, .15), vertex(along, edge + side * 4 * taper, h + 2 * taper), vertex(along, edge, h),
					vertex(along, edge - side * 3 * taper, h * .3), vertex(along, edge - side * (6 + h * .22) * taper, .45)];
			if (previous) {
				for (const [j, color] of pigment.entries()) {
					const a = previous[j], b = row[j], c = row[j + 1], d = previous[j + 1];
					if (a && b && c && d) faces.quad(a, b, c, d, color, engineered ? .97 + random() * .06 : .86 + random() * .22);
				}
			}
			previous = row;
		}
		if (engineered) for (let along = shore.start + 42; along < shore.end - 14; along += 42) {
			const before = along - 1.4, a = bankEdge(shore.at(before), side), b = bankEdge(shore.at(along), side);
			faces.quad(vertex(before, a + side * 5, 10.4), vertex(along, b + side * 5, 10.4),
				vertex(along, b, 10.4), vertex(before, a, 10.4), 0x525448);
		}
	}
};

const buildReeds = function (faces: SceneryBuffer, shore: Shoreline, terrain: FieldTerrain, random: () => number) {
	for (const side of banks) for (let along = shore.start + 27 + random() * 40; along < shore.end - 25; along += 56 + random() * 102) {
		const count = 7 + Math.floor(random() * 16);
		for (let i = 0; i < count; i++) {
			const a = along + (random() - .5) * 49;
			const edge = bankEdge(shore.at(a), side);
			const { x, y } = shore.world(a, edge + side * (random() * 24 - 11));
			const tall = 5 + random() ** 1.5 * 14;
			for (let j = 0; j < 4; j++) {
				const angle = random() * 2 * Math.PI, reach = 1 + random() * 5;
				const dx = Math.cos(angle), dy = Math.sin(angle);
				const lx = x + dx * reach, ly = y + dy * reach;
				const base = groundHeight(terrain, { x: lx, y: ly });
				const height = tall * (.62 + random() * .51), width = 1.4 + random() * 2;
				faces.triangle([lx - width, base + 1.5, ly + width * .5], [lx + 2.8 + dx * 3, base + height, ly + dy * 4],
					[lx + width, base + 1.6, ly - width * .5], j === 0 ? 0xa59a5f : j === 1 ? 0x70794e : 0x677454);
			}
		}
	}
};

const buildHeadwalls = function (faces: SceneryBuffer, shore: Shoreline, vertex: BankVertex) {
	for (const side of banks) {
		const { along, low, high } = side < 0 ? shore.first : shore.last;
		const half = (high - low) / 2, center = (high + low) / 2;
		const thickness = Math.min(7, shore.length * .11);
		const height = Math.min(23, half * .42);
		const v = function (inset: number, across: number, h: number) { return vertex(along - side * inset, across, h); };
		faces.quad(v(0, low, .2), v(0, high, .2), v(0, high, height), v(0, low, height), 0xa79a7a);
		faces.quad(v(0, low, height), v(0, high, height), v(thickness, high, height - 2), v(thickness, low, height - 2), 0xb9a98a);
		faces.quad(v(thickness, low, 0), v(thickness, high, 0), v(thickness, high, height - 2), v(thickness, low, height - 2), 0x766e5c);
		for (const opening of banks) {
			const mouth = center + opening * half * .36;
			const radius = Math.min(17, half * .19);
			const rim = Math.min(3, radius * .24);
			const face = thickness + .4;
			const origin = v(face, mouth, 1);
			const arc = function (angle: number, r: number) {
				return v(face, mouth + Math.cos(angle) * r, 1 + Math.sin(angle) * r);
			};
			for (let j = 0; j < 9; j++) {
				const a = j * Math.PI / 9, b = (j + 1) * Math.PI / 9;
				faces.quad(arc(a, radius + rim), arc(b, radius + rim), arc(b, radius), arc(a, radius), 0xc2b08b);
				faces.triangle(origin, arc(a, radius), arc(b, radius), 0x243536);
			}
		}
	}
};

export const createWetlandScenery = function (terrain: FieldTerrain, seed: number) {
	const engineered = channelTreatment(seed) === 'sluice';
	const random = randomSource(seed ^ 0x8ac83);
	const faces = sceneryBuffer();
	for (const pool of terrain.obstacles) {
		if (pool.kind !== 'channel') continue;
		const shore = shoreline(pool);
		if (!shore) continue;
		const vertex: BankVertex = function (along, across, height) {
			const p = shore.world(along, across);
			return [p.x, groundHeight(terrain, p) + height + .36, p.y];
		};
		buildBanks(faces, shore, engineered, vertex, random);
		if (engineered) buildHeadwalls(faces, shore, vertex);
		else buildReeds(faces, shore, terrain, random);
	}
	const mesh = faces.build();
	if (!mesh) return undefined;
	mesh.name = engineered ? 'wetlands-sluice' : 'wetlands-tidal';
	return mesh;
};
