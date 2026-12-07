import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial } from 'three';
import { barrierPoint, barrierSections, interpolateSection, type BarrierSection } from './barrier-shape';
import type { MissionMap } from './campaign-types';
import type { FieldTerrain, TerrainObstacle } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { fissureProfile, fissureTreatment, type FissureBiome } from './terrain-treatments';
import { mixSeed, randomSource } from './universe';

type Random = ReturnType<typeof randomSource>;
type Vertex = readonly [number, number, number];
type Quad = readonly [Vertex, Vertex, Vertex, Vertex];

const geology = {
	volcanic: { lip: 0x716760, wall: 0x55505d, mid: 0x403d49, shadow: 0x292833, throat: 0x181922, shelf: 0x77665d, grit: 0x655953, seam: 0x262731 },
	tundra: { lip: 0xd9eaea, wall: 0x89b5c3, mid: 0x5b849e, shadow: 0x365b75, throat: 0x1a3046, shelf: 0x9fc0c9, grit: 0x93b8c4, seam: 0x5c7685 },
	badlands: { lip: 0xcda47c, wall: 0xa77a5b, mid: 0x916047, shadow: 0x644438, throat: 0x493930, shelf: 0xb6916b, grit: 0xb38b69, seam: 0x725341 },
};
type Geology = (typeof geology)[FissureBiome];

const concrete = {
	coping: 0xa19684, face: 0x77716b, shadow: 0x514d4e, footing: 0x645d56, floor: 0x39383b,
	joint: 0x4a4747, trim: 0xaaa08c, panel: 0x494c4b, rail: 0x626666, yellow: 0xc79653,
};

const lerp = function (a: number, b: number, t: number) { return a + (b - a) * t; };
const width = function (section: BarrierSection) { return section.high - section.low; };
const blendSection = function (a: BarrierSection, b: BarrierSection, t: number): BarrierSection {
	return { along: lerp(a.along, b.along, t), low: lerp(a.low, b.low, t), high: lerp(a.high, b.high, t) };
};
const cutSurveys = function (map: MissionMap) {
	const biome = map.biome, terrain = map.terrain;
	if (!terrain || (biome !== 'volcanic' && biome !== 'badlands' && biome !== 'tundra')) return [];
	const style = fissureTreatment(map.seed, biome);
	return terrain.obstacles.flatMap(function (cut) {
		if (cut.kind !== 'fissure' || !cut.sections) return [];
		const sections = barrierSections(cut);
		const first = sections[0], last = sections.at(-1);
		if (!first || !last || first.along >= last.along) return [];
		// Separate streams for paint and props. Other cuts and the layout RNG cannot
		// change the distribution of detail within this cut.
		const seed = mixSeed(mixSeed(map.seed, Math.round(cut.x * 16)), Math.round(cut.y * 16));
		return [{ cut, sections, first, last, seed, biome, style, terrain, stone: geology[biome] }];
	});
};
type Survey = ReturnType<typeof cutSurveys>[number];

const sectionAt = function ({ sections, first, last }: Survey, along: number) {
	return interpolateSection(sections, Math.max(first.along, Math.min(last.along, along)));
};
const pointOn = function (cut: TerrainObstacle, section: BarrierSection, fraction: number, outward = 0) {
	return barrierPoint(cut, section.along, lerp(section.low, section.high, fraction) + outward);
};
const paintRows = function (survey: Survey, random: Random) {
	const rows = [survey.first];
	const limit = survey.style === 'industrial' ? 64 : survey.style === 'strata' ? 77 : 49;
	for (const [i, b] of survey.sections.entries()) {
		const a = survey.sections[i - 1];
		if (!a) continue;
		const count = Math.ceil((b.along - a.along) / limit);
		for (let n = 1; n < count; n++) rows.push(blendSection(a, b, (n + (random() - .5) * .55) / count));
		rows.push(b);
	}
	return rows;
};

const addPath = function (ctx: CanvasRenderingContext2D, points: readonly Point[]) {
	for (const [i, p] of points.entries()) {
		if (i === 0) ctx.moveTo(p.x, p.y);
		else ctx.lineTo(p.x, p.y);
	}
	ctx.closePath();
};
const paint = function (ctx: CanvasRenderingContext2D, pigment: number, points: readonly Point[]) {
	ctx.beginPath(); addPath(ctx, points); ctx.fillStyle = '#' + pigment.toString(16).padStart(6, '0'); ctx.fill();
};
const shade = function (color: number, factor: number) {
	const channel = function (shift: number) { return Math.min(255, Math.round((color >> shift & 255) * factor)); };
	return channel(16) << 16 | channel(8) << 8 | channel(0);
};
const fractureColors = function (stone: Geology) {
	return [stone.lip, stone.wall, stone.mid, stone.shadow, stone.throat, stone.shadow, stone.mid, stone.lip];
};
const strataColors = function (stone: Geology) {
	return [stone.lip, stone.wall, stone.shelf, stone.mid, stone.shadow, stone.throat, stone.grit, stone.shadow, stone.shelf, stone.wall];
};
const industrialColors = [concrete.coping, concrete.trim, concrete.face, concrete.footing, concrete.floor,
	concrete.footing, concrete.face, concrete.trim, concrete.coping];

const paintJoints = function (ctx: CanvasRenderingContext2D, survey: Survey, random: Random) {
	const { cut, biome, stone, first, last } = survey;
	for (const side of [-1, 1]) {
		const lip = side < 0 ? 0 : 1;
		for (let a = first.along + 31 + random() * 74; a < last.along - 33; a += 57 + random() * 93) {
			const reach = biome === 'tundra' ? 42 + random() * 68 : 29 + random() * 49;
			const drift = (random() - .5) * Math.min(79, last.along - a);
			const joint = function (t: number, extra = 0) {
				return pointOn(cut, sectionAt(survey, a + drift * t + extra), lip, side * t * reach);
			};
			const p = joint(.29, 7), q = joint(.6, -5), tip = joint(1);
			ctx.globalAlpha = biome === 'tundra' ? .42 : .68;
			paint(ctx, stone.seam, [joint(0), p, q, tip, joint(.6, -8), joint(.29, 3), joint(0, -5)]);
			if (random() < .56) paint(ctx, stone.seam, [q, joint(.72, 16), joint(.82, 19), joint(.71, 13), joint(.61, -3)]);
		}
	}
	ctx.globalAlpha = 1;
};

type FacePoint = (alongFraction: number, crossFraction: number) => Point;
const rect = function (ctx: CanvasRenderingContext2D, at: FacePoint, color: number, x: number, y: number, w: number, h: number, skew = 0) {
	paint(ctx, color, [at(x, y), at(x + w, y + skew), at(x + w, y + h + skew), at(x, y + h)]);
};
const paintFractureFace = function (ctx: CanvasRenderingContext2D, at: FacePoint, color: number, band: number, random: Random, ice: boolean) {
	// Oblique wedges and narrower joint shadows cross the cut face.
	const u = .22 + random() * .52, v = .15 + random() * .58;
	paint(ctx, shade(color, .82 + random() * .31), [at(0, 0), at(u, 0), at(v, 1), at(0, 1)]);
	paint(ctx, shade(color, .94 + random() * .25), [at(u, 0), at(1, 0), at(v, 1)]);
	if (band === 0 || band === 4 || band === 7 || random() < .48) return;
	const lift = .03 + random() * .17, reach = .57 + random() * .23;
	for (let i = 0; i < (ice ? 3 : 2); i++) {
		const x = .17 + i * .13 + random() * .04;
		paint(ctx, shade(color, i === 1 ? (ice ? 1.32 : 1.11) : .72),
			[at(x, lift), at(x + .033, lift + .07), at(x + .14, reach), at(x + .096, reach - .1)]);
	}
};
const paintStrataFace = function (ctx: CanvasRenderingContext2D, at: FacePoint, color: number, band: number, random: Random) {
	if (band === 1 || band === 3 || band === 7 || band === 9) {
		const skew = (random() - .5) * .23;
		rect(ctx, at, shade(color, .81), 0, .34, .76 + random() * .24, .07, skew);
		if (random() > .22) rect(ctx, at, shade(color, 1.24), .1 + random() * .13, .62, .54 + random() * .22, .064, skew);
	}
	if (band === 2 || band === 5 || band === 8) {
		// Faded fans of scree settle on the horizontal shelves and the floor.
		const x = .18 + random() * .45;
		paint(ctx, shade(color, 1.13), [at(x, .19), at(x + .20, .29), at(x + .39, .82), at(x - .14, .71)]);
		for (let i = 0; i < 7; i++) rect(ctx, at, shade(color, i % 2 ? 1.22 : .82), random() * .90, random() * .85, .025 + random() * .07, .03 + random() * .06);
	}
};
const paintIndustrialFace = function (ctx: CanvasRenderingContext2D, at: FacePoint, band: number, index: number, random: Random) {
	if (band === 2 || band === 6) {
		const high = band === 2 ? .07 : .82;
		rect(ctx, at, concrete.joint, .017, 0, .03, 1);
		rect(ctx, at, concrete.trim, .047, 0, .017, 1);
		rect(ctx, at, concrete.shadow, .12, high, .87, .048);
		rect(ctx, at, concrete.panel, .64, .28, .14, .34);
		for (let i = 0; i < 3; i++) rect(ctx, at, concrete.rail, .66, .32 + i * .083, .10, .021);
		rect(ctx, at, shade(concrete.face, .81), .15 + random() * .19, .17, .09, .60, band === 2 ? .06 : -.06);
	} else if (band === 0 || band === 8) {
		rect(ctx, at, concrete.joint, .021, 0, .024, 1);
		if (index % 4 === 2) {
			rect(ctx, at, concrete.yellow, .38, .1, .36, .8);
			for (let i = 0; i < 3; i++) rect(ctx, at, concrete.joint, .40 + i * .095, .12, .025, .73, .015);
		}
	} else if (band === 4) {
		const x = .14 + random() * .39, y = .21 + random() * .45;
		paint(ctx, shade(concrete.floor, 1.13), [at(x, y), at(x + .29, y - .09), at(x + .38, y + .14), at(x + .14, y + .19)]);
	}
};

export const paintFissureGround = function (ctx: CanvasRenderingContext2D, map: MissionMap) {
	for (const survey of cutSurveys(map)) {
		const { cut, sections, biome, style, stone } = survey;
		const random = randomSource(survey.seed ^ 0x6c1e7083);
		const rows = paintRows(survey, random), profile = fissureProfile(style);
		const colors = style === 'fracture' ? fractureColors(stone) : style === 'strata' ? strataColors(stone) : industrialColors;
		ctx.save(); ctx.globalAlpha = 1;
		if (style === 'fracture') paintJoints(ctx, survey, random);
		// Paint projected faces in map metres. Only the shared relief mesh supplies
		// the height; dark underpaint avoids texture seams along adjoining facets.
		const outline = [
			...sections.map(function (s) { return pointOn(cut, s, 0); }),
			...[...sections].reverse().map(function (s) { return pointOn(cut, s, 1); }),
		];
		ctx.beginPath(); addPath(ctx, outline); ctx.clip();
		paint(ctx, style === 'industrial' ? concrete.shadow : stone.shadow, outline);
		for (const [index, b] of rows.entries()) {
			const a = rows[index - 1];
			if (!a) continue;
			const varLight = random(), hot = random() < .31 && index > 1 && index < rows.length - 1;
			const heatBank = random() < .46 ? 3 : 4;
			for (const [band, left] of profile.entries()) {
				const right = profile[band + 1];
				if (!right) continue;
				const at: FacePoint = function (u, v) {
					return pointOn(cut, blendSection(a, b, u), lerp(left.across, right.across, v));
				};
				const exposure = style === 'industrial' ? .95 + random() * .10 :
					.86 + .14 * varLight + random() * .15 - (left.across > .56 ? .06 : 0);
				const color = shade(colors[band] ?? stone.mid, exposure);
				rect(ctx, at, color, 0, 0, 1, 1);
				if (style === 'fracture') paintFractureFace(ctx, at, color, band, random, biome === 'tundra');
				else if (style === 'strata') paintStrataFace(ctx, at, color, band, random);
				else paintIndustrialFace(ctx, at, band, index, random);
				if (style === 'fracture' && biome === 'volcanic' && hot && band === heatBank && Math.min(left.depth, right.depth) >= .80) {
					const v = band === 3 ? .73 : .54, x = .12 + random() * .22;
					paint(ctx, 0x823c33, [at(x - .04, v - .16), at(x + .4, v - .20), at(x + .58, v + .14), at(x + .18, v + .13)]);
					paint(ctx, 0xc76842, [at(x, v), at(x + .21, v - .10), at(x + .50, v + .09), at(x + .19, v + .07)]);
					paint(ctx, 0xe99952, [at(x + .09, v), at(x + .26, v - .06), at(x + .38, v + .03), at(x + .20, v + .04)]);
				}
			}
		}
		ctx.restore();
	}
};

const makeBatch = function () {
	const vertices: number[] = [], colors: number[] = [], tone = new Color();
	const triangle = function (a: Vertex, b: Vertex, c: Vertex, color: number) {
		tone.setHex(color);
		for (const p of [a, b, c]) { vertices.push(...p); colors.push(tone.r, tone.g, tone.b); }
	};
	const quad = function ([a, b, c, d]: Quad, color: number) {
		triangle(a, b, c, color); triangle(a, c, d, color);
	};
	const mesh = function () {
		if (vertices.length === 0) return undefined;
		const geometry = new BufferGeometry();
		geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
		geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
		return new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide, vertexColors: true, toneMapped: false }));
	};
	return { triangle, quad, mesh };
};
type Batch = ReturnType<typeof makeBatch>;

const heightVertex = function (terrain: FieldTerrain, point: Point, offset: number): Vertex {
	return [point.x, groundHeight(terrain, point) + offset, point.y];
};
const chip = function (batch: Batch, terrain: FieldTerrain, p: Point, radius: number, rise: number, color: number, random: Random) {
	const turn = random() * Math.PI * 2, count = 4 + Math.floor(random() * 3);
	const low: Vertex[] = [], upper: Vertex[] = [];
	const h = groundHeight(terrain, p);
	for (let i = 0; i < count; i++) {
		const a = turn + i * (Math.PI * 2 / count), r = radius * (.67 + random() * .39);
		const dx = Math.cos(a) * r * 1.36, dy = Math.sin(a) * r * .79;
		low.push(heightVertex(terrain, { x: p.x + dx, y: p.y + dy }, -.50));
		upper.push(heightVertex(terrain, { x: p.x + dx * .62, y: p.y + dy * .62 }, rise * (.54 + random() * .41)));
	}
	const crest: Vertex = [p.x - radius * .17, h + rise, p.y + radius * .12];
	for (const [i, a] of upper.entries()) {
		const j = (i + 1) % count, b = upper[j], c = low[j], d = low[i];
		if (!b || !c || !d) continue;
		batch.quad([a, b, c, d], shade(color, .62 + .22 * Math.cos(turn + i * Math.PI * 2 / count)));
		batch.triangle(a, b, crest, shade(color, .86 + random() * .27));
	}
};

const addTalus = function (batch: Batch, survey: Survey, random: Random) {
	const { cut, style, first, last, terrain, stone } = survey;
	const terraced = style === 'strata';
	for (const side of [-1, 1]) {
		const lip = side < 0 ? 0 : 1;
		for (let along = first.along + 37 + random() * 42; along < last.along - 44; along += 61 + random() * 97) {
			const count = 1 + Math.floor(random() * 4);
			for (let i = 0; i < count; i++) {
				const row = sectionAt(survey, along + (random() - .5) * 24);
				const radius = 2.8 + random() ** 2 * (terraced ? 7 : 9);
				const at = pointOn(cut, row, lip, side * (radius + 2 + random() ** 2 * 24));
				chip(batch, terrain, at, radius, radius * (.21 + random() * .28), shade(stone.grit, .73 + random() * .33), random);
			}
		}
	}
	if (!terraced) return;
	for (let along = first.along + 35 + random() * 45; along < last.along - 31; along += 46 + random() * 68) {
		const bank = random() < .55;
		const shelf = bank ? .171 + random() * .07 : .85 + random() * .05;
		const row = sectionAt(survey, along);
		const at = pointOn(cut, row, random() < .66 ? shelf : .46 + random() * .16);
		const radius = 4 + random() ** 2 * 12;
		chip(batch, terrain, at, radius, radius * (.32 + random() * .31), shade(stone.grit, .73 + random() * .32), random);
	}
};

const connectRings = function (batch: Batch, a: readonly Vertex[], b: readonly Vertex[], color: number) {
	for (const [i, one] of a.entries()) {
		const j = (i + 1) % a.length, two = a[j], three = b[j], four = b[i];
		if (two && three && four) batch.quad([one, two, three, four], shade(color, .73 + .30 * Math.sin((i + .5) * Math.PI * 2 / a.length)));
	}
};
const cappedStrip = function (batch: Batch, a: Quad, b: Quad, color: number) {
	connectRings(batch, a, b, color);
	batch.quad(a, shade(color, .64)); batch.quad(b, shade(color, .64));
};

const addReinforcement = function (batch: Batch, survey: Survey, random: Random) {
	const { cut, terrain, first, last } = survey;
	const length = last.along - first.along;
	for (const side of [-1, 1]) {
		const across = function (fraction: number) { return side < 0 ? fraction : 1 - fraction; };
		const at = function (along: number, fraction: number, lift: number): Vertex {
			return heightVertex(terrain, pointOn(cut, sectionAt(survey, along), across(fraction)), lift);
		};
		const bays = Math.max(1, Math.round(length / (58 + random() * 9)));
		for (let i = 0; i < bays; i++) {
			const a = first.along + length * (i + .50) / bays;
			if (width(sectionAt(survey, a)) < 42 || a - first.along < 18 || last.along - a < 18) continue;
			// A counterfort sits on the sloped wall and flares at its toe.
			const cap: Quad = [at(a - 2.5, .067, -.4), at(a + 2.5, .067, -.4), at(a + 2.5, .076, 2.8), at(a - 2.5, .076, 2.8)];
			const toe: Quad = [at(a - 4.8, .168, -.6), at(a + 4.8, .168, -.6), at(a + 4.1, .187, 2.8), at(a - 4.1, .187, 2.8)];
			cappedStrip(batch, cap, toe, concrete.coping);
		}
		if (length < 100) continue;
		// A polygonal service pipe follows the wall beneath the rim. Split
		// at survey corners as well as along long reaches so it stays on the face.
		const start = first.along + 24, end = last.along - 24;
		const stops = [start, ...survey.sections.map(function (row) { return row.along; }).filter(function (a) { return a > start && a < end; }), end];
		const ring = function (along: number, radius: number): readonly Vertex[] {
			const row = sectionAt(survey, along);
			const attachment = pointOn(cut, row, across(.106));
			const height = groundHeight(terrain, attachment) + 1.7;
			return Array.from({ length: 6 }, function (_, i): Vertex {
				const angle = i * Math.PI / 3;
				const p = pointOn(cut, row, across(.106), -side * (2.6 + radius * Math.cos(angle)));
				return [p.x, height + radius * Math.sin(angle), p.y];
			});
		};
		for (const [i, next] of stops.entries()) {
			const before = stops[i - 1];
			if (before === undefined) continue;
			const spans = Math.ceil((next - before) / 15);
			for (let j = 0; j < spans; j++) {
				const a = lerp(before, next, j / spans), b = lerp(before, next, (j + 1) / spans);
				connectRings(batch, ring(a, 1.75), ring(b, 1.75), concrete.rail);
			}
		}
		for (let a = start; a <= end - 3; a += 56) {
			connectRings(batch, ring(a, 2.15), ring(a + 2.9, 2.15), concrete.trim);
			cappedStrip(batch,
				[at(a, .099, 0), at(a + 2.9, .099, 0), at(a + 2.9, .100, 2.1), at(a, .100, 2.1)],
				[at(a, .127, .8), at(a + 2.9, .127, .8), at(a + 2.9, .123, 7.2), at(a, .123, 7.2)], concrete.footing);
		}
		for (const along of [start, end]) {
			const points = ring(along, 1.75), base = points[0];
			if (!base) continue;
			for (let i = 1; i < points.length - 1; i++) {
				const a = points[i], b = points[i + 1];
				if (a && b) batch.triangle(base, a, b, concrete.shadow);
			}
		}
	}
};

export const createFissureDetails = function (map: MissionMap) {
	const root = new Group(); root.name = 'fissure-details';
	const batch = makeBatch();
	for (const survey of cutSurveys(map)) {
		const random = randomSource(survey.seed ^ 0x4d3c167e);
		if (survey.style === 'industrial') addReinforcement(batch, survey, random);
		else addTalus(batch, survey, random);
	}
	const mesh = batch.mesh();
	if (mesh) root.add(mesh);
	return { root, dispose: function () {
		mesh?.geometry.dispose(); mesh?.material.dispose();
		root.clear(); root.removeFromParent();
	} };
};
