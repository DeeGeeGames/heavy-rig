import { Box3, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Path, Shape, ShapeGeometry } from 'three';
import { horizontalBarrier } from './barrier-shape';
import type { Biome, MissionMap } from './campaign-types';
import type { FieldTerrain, TerrainObstacle } from './field-terrain';
import { hasBiomeGround, type SurfaceBiome } from './biome-ground';
import { createBiomeScenery } from './biome-scenery';
import { paintTrackWear } from './ground-wear';
import { addRoadSegment, hardRoadRadius } from './road-paint';
import { fissureBand } from './mission-elevation';
import { addSiteBuilding, hangarRoofGeometry, type BuildingPart, type BuildingParts } from './site-scenery';
import { groundHeight, type HeightGrid } from './terrain-elevation';
import { randomSource } from './universe';

export const FIELD_ROAD_MARKINGS = { haul: '#e7ac67', service: '#8dc7c9' } as const;

export const paintFieldRoads = function (ctx: CanvasRenderingContext2D, terrain: FieldTerrain, { seed, width, height }: Pick<MissionMap, 'seed' | 'width' | 'height'>) {
	ctx.save();
	ctx.globalAlpha = 1; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
	const random = randomSource(seed ^ 0x3e6b5a37);
	const cut = terrain.obstacles.find(function (obstacle) { return obstacle.kind === 'fissure'; });
	const shoulders = new Path2D(), pavement = new Path2D();
	const routes = terrain.roads.map(function (road, index) {
		const haul = index === 0;
		const centerline = new Path2D(), markingClips: Path2D[] = [];
		const shoulder = hardRoadRadius(index);
		for (const [i, p] of road.entries()) {
			const from = road[i - 1];
			if (!from) { centerline.moveTo(p.x, p.y); continue; }
			centerline.lineTo(p.x, p.y);
			addRoadSegment(shoulders, from, p, shoulder);
			addRoadSegment(pavement, from, p, haul ? 50.5 : 40);
			const outside = new Path2D();
			outside.rect(0, 0, width, height);
			addRoadSegment(outside, from, p, shoulder + 8);
			markingClips.push(outside);
		}
		return { road, haul, centerline, markingClips };
	});
	ctx.fillStyle = '#656258'; ctx.fill(shoulders);
	ctx.fillStyle = '#484b49'; ctx.fill(pavement);
	for (const { road, haul } of routes) {
		for (const [i, p] of road.entries()) {
			const from = road[i - 1];
			if (from) paintTrackWear(ctx, from, p, haul ? 34 : 27, random);
		}
	}
	for (const route of routes) {
		const { road, haul, centerline } = route;
		// Leave junctions unmarked while retaining the dash phase on either approach.
		ctx.save();
		for (const other of routes) if (other !== route) {
			for (const outside of other.markingClips) ctx.clip(outside, 'evenodd');
		}
		ctx.lineWidth = haul ? 6 : 5; ctx.strokeStyle = haul ? FIELD_ROAD_MARKINGS.haul : FIELD_ROAD_MARKINGS.service;
		ctx.setLineDash(haul ? [26, 55] : [9, 12, 9, 52]); ctx.stroke(centerline);
		ctx.restore();
		// Painted shoulder stripes mark both banks of the level crossing.
		if (!cut) continue;
		const across = horizontalBarrier(cut) ? 'y' : 'x';
		const bankWidth = across === 'x' ? cut.width : cut.depth;
		for (const [i, p] of road.entries()) {
			const from = road[i - 1];
			if (!from || p[across] === from[across]) continue;
			const fraction = (cut[across] - from[across]) / (p[across] - from[across]);
			if (fraction < 0 || fraction > 1) continue;
			const dx = p.x - from.x; const dy = p.y - from.y;
			ctx.save(); ctx.translate(from.x + fraction * dx, from.y + fraction * dy); ctx.rotate(Math.atan2(dy, dx));
			ctx.fillStyle = haul ? FIELD_ROAD_MARKINGS.haul : FIELD_ROAD_MARKINGS.service;
			for (const bank of [-1, 1]) for (const shoulder of [-1, 1]) {
				for (const stripe of [-11, 0, 11]) ctx.fillRect(bank * bankWidth / 2 + stripe - 3, shoulder * (haul ? 42 : 32) - 10, 6, 20);
			}
			ctx.restore(); break;
		}
	}
	ctx.restore();
};

type Footprint = Pick<TerrainObstacle, 'x' | 'y' | 'width' | 'depth'>;
// Terrain and ballistic queries use the same diagonal in every surveyed cell.
const surveyCells = function <T extends Footprint>(grid: HeightGrid, cuts: readonly T[], visit: (a: number, b: number, c: number, d: number, cut: T | undefined, x: number, y: number) => void) {
	const nx = grid.xs.length;
	for (let row = 0; row < grid.ys.length - 1; row++) for (let col = 0; col < nx - 1; col++) {
		const x = ((grid.xs[col] ?? 0) + (grid.xs[col + 1] ?? 0)) / 2;
		const y = ((grid.ys[row] ?? 0) + (grid.ys[row + 1] ?? 0)) / 2;
		const cut = cuts.find(function (o) { return Math.abs(x - o.x) < o.width / 2 && Math.abs(y - o.y) < o.depth / 2; });
		const a = row * nx + col;
		visit(a, a + 1, a + nx, a + nx + 1, cut, x, y);
	}
};

export const createCutGround = function (map: MissionMap, terrain: FieldTerrain) {
	const grid = terrain.elevation;
	if (grid) {
		const positions: number[] = [], uv: number[] = [], indices: number[] = [];
		const append = function (patch: HeightGrid, holes: readonly Footprint[]) {
			const offset = positions.length / 3;
			for (const y of patch.ys) for (const x of patch.xs) {
				positions.push(x - map.width / 2, map.height / 2 - y, patch.heights[positions.length / 3 - offset] ?? 0);
				uv.push(x / map.width, 1 - y / map.height);
			}
			surveyCells(patch, holes, function (a, b, c, d, hole) {
				if (!hole) indices.push(offset + a, offset + c, offset + d, offset + a, offset + d, offset + b);
			});
		};
		const patches = grid.patches ?? [];
		const legacyCuts = terrain.obstacles.filter(function (o) { return o.kind === 'fissure' && !o.sections; });
		const holes = patches.map(function (p) {
			return { x: (p.left + p.right) / 2, y: (p.top + p.bottom) / 2, width: p.right - p.left, depth: p.bottom - p.top };
		});
		append(grid, [...legacyCuts, ...holes]);
		for (const patch of patches) append(patch, []);
		const surface = new BufferGeometry();
		surface.setIndex(indices); surface.setAttribute('position', new Float32BufferAttribute(positions, 3));
		surface.setAttribute('uv', new Float32BufferAttribute(uv, 2)); surface.computeVertexNormals();
		return surface;
	}
	const shape = new Shape();
	const rectangle = function (path: Path, left: number, bottom: number, width: number, height: number) {
		path.moveTo(left, bottom); path.lineTo(left, bottom + height); path.lineTo(left + width, bottom + height);
		path.lineTo(left + width, bottom); path.closePath();
	};
	rectangle(shape, -map.width / 2, -map.height / 2, map.width, map.height);
	for (const cut of terrain.obstacles) {
		if (cut.kind !== 'fissure' || cut.sections) continue;
		const hole = new Path();
		rectangle(hole, cut.x - (map.width + cut.width) / 2, (map.height - cut.depth) / 2 - cut.y, cut.width, cut.depth);
		shape.holes.push(hole);
	}
	const ground = new ShapeGeometry(shape);
	const positions = ground.getAttribute('position'); const uv = ground.getAttribute('uv');
	for (let i = 0; i < positions.count; i++) uv.setXY(i, positions.getX(i) / map.width + .5, positions.getY(i) / map.height + .5);
	return ground;
};

type Vertex = readonly [number, number, number];
type FissureBiome = Exclude<Biome, SurfaceBiome>;
const CUT_BANDS: Readonly<Record<FissureBiome, readonly number[]>> = {
	volcanic: [0xa5694d, 0x635152, 0x443e49, 0x685550, 0x3b3642, 0x422e32, 0xc95b37, 0xffa25b, 0x552f30, 0x35313b, 0x5f4c49, 0x4c4349, 0x945a45],
	badlands: [0xc39268, 0x926346, 0x81553e, 0xb78054, 0x875741, 0x704936, 0x684b3d, 0x87684c, 0x704c37, 0x80543d, 0xae7752, 0x966443, 0xc5966d],
	tundra: [0xaad1d9, 0x719eaf, 0x557c9e, 0x74aabd, 0x486c89, 0x417990, 0x32617e, 0x2a526e, 0x396f90, 0x4f81a4, 0x6aa5b8, 0x83b7c2, 0xc6e2df],
};
const createFissures = function (terrain: FieldTerrain, seed: number, biome: FissureBiome) {
	const cuts = terrain.obstacles.filter(function (o) { return o.kind === 'fissure' && !o.sections; });
	if (!cuts.length) return undefined;
	const vertices: number[] = []; const pigments: number[] = [];
	const tone = new Color();
	const face = function (a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: number) {
		tone.setHex(color);
		for (const corner of [a, b, c, a, c, d]) { vertices.push(...corner); pigments.push(tone.r, tone.g, tone.b); }
	};
	const bands = CUT_BANDS[biome];
	let sample = seed >>> 0;
	const random = function () { sample = (Math.imul(sample, 1664525) + 1013904223) >>> 0; return sample / 4294967296; };
	const grid = terrain.elevation;
	if (grid) {
		const vertex = function (i: number): Vertex {
			return [grid.xs[i % grid.xs.length] ?? 0, (grid.heights[i] ?? 0) - .03, grid.ys[Math.floor(i / grid.xs.length)] ?? 0];
		};
		surveyCells(grid, cuts, function (a, b, c, d, cut, x, y) {
			if (!cut) return;
			const vertical = cut.width < cut.depth;
			const u = .5 + (vertical ? (x - cut.x) / cut.width : (y - cut.y) / cut.depth);
			const along = vertical ? y - cut.y : x - cut.x, end = Math.max(cut.width, cut.depth) / 2 - Math.abs(along);
			const band = fissureBand(u);
			const color = end < 24 ? bands[3] : biome === 'volcanic' && band === 7 && Math.sin(along / 95 + seed) > .61 ? 0xc46243 : bands[band];
			face(vertex(a), vertex(c), vertex(d), vertex(b), color ?? bands[0] ?? 0x665449);
		});
	} else for (const cut of cuts) {
		const vertical = cut.depth >= cut.width;
		const length = Math.max(cut.width, cut.depth); const width = Math.min(cut.width, cut.depth);
		const steps = Math.max(3, Math.ceil(length / 77));
		const row = function (index: number) {
			const along = (index / steps - .5) * length;
			const shift = (random() - .5) * .17; const ledge = random() * .06;
			const depth = Math.min(96, width * .56) * (.85 + random() * .15);
			const vertex = function (across: number, level: number): Vertex {
				const v = (across - .5) * width;
				return [cut.x + (vertical ? v : along), -.03 - level * depth, cut.y + (vertical ? along : v)];
			};
			return [
				vertex(0, 0), vertex(.025, .035), vertex(.08 + ledge, .23), vertex(.16 + ledge, .48),
				vertex(.22 + ledge, .46), vertex(.33 + ledge, .86), vertex(.475 + shift, .96),
				vertex(.5 + shift, .99), vertex(.525 + shift, .97), vertex(.68 - ledge, .87),
				vertex(.82 - ledge, .51), vertex(.88 - ledge, .5), vertex(.966, .11), vertex(1, 0),
			];
		};
		const cap = function (section: readonly Vertex[]) {
			for (const [i, a] of section.entries()) {
				const b = section[i + 1]; if (!b) continue;
				face(a, b, [b[0], -.03, b[2]], [a[0], -.03, a[2]], biome === 'volcanic' ? i % 3 === 0 ? 0x4a3938 : 0x352c32 : bands[i] ?? 0x352c32);
			}
		};
		let previous = row(0); cap(previous);
		for (let i = 1; i <= steps; i++) {
			const next = row(i);
			for (const [j, a] of previous.entries()) {
				const b = previous[j + 1]; const c = next[j + 1]; const d = next[j]; const color = biome === 'volcanic' && i % 5 === 1 && j === 6 ? 0x925036
					: biome === 'volcanic' && i % 5 === 1 && j === 7 ? 0x68423a : bands[j];
				if (b && c && d && color !== undefined) face(a, b, c, d, color);
			}
			previous = next;
		}
		cap(previous);
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
	geometry.setAttribute('color', new Float32BufferAttribute(pigments, 3));
	geometry.computeVertexNormals();
	const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
	mesh.name = { volcanic: 'basalt-fissures', badlands: 'sandstone-canyons', tundra: 'ice-crevasses' }[biome]; return mesh;
};

const SHED_COLORS: Readonly<Record<Biome, { base: number; wall: number; trim: number; roof: number }>> = {
	volcanic: { base: 0x585459, wall: 0x858f91, trim: 0x414b50, roof: 0x838c89 },
	badlands: { base: 0x675344, wall: 0xb59976, trim: 0x674637, roof: 0x87604d },
	tundra: { base: 0x425764, wall: 0x879da7, trim: 0x3c5463, roof: 0xd0dedb },
	wetlands: { base: 0x4c6260, wall: 0x9b7663, trim: 0x495c59, roof: 0xb3a98b },
	forest: { base: 0x52594a, wall: 0x9a8963, trim: 0x4e5a4c, roof: 0x8d9a88 },
	steppe: { base: 0x746c58, wall: 0xb8a687, trim: 0x6a6351, roof: 0xb7b5a5 },
	crystal: { base: 0x544e5f, wall: 0x8e899e, trim: 0x4c495c, roof: 0xb1afbe },
};
const addShed = function (parts: BuildingPart[], shed: TerrainObstacle, biome: Biome, base: number) {
	const { width: w, depth: d, height: h } = shed;
	const colors = SHED_COLORS[biome];
	const add = function (x: number, y: number, z: number, width: number, height: number, depth: number, color: number) {
		parts.push({ x: shed.x + x, y: base + y + height / 2, z: shed.y + z, width, height, depth, color });
	};
	// The main mass, eaves and roof equipment stay inside the combat volume.
	add(0, 0, 0, w, h * .12, d, colors.base);
	add(0, h * .12, 0, w - 5, h * .74, d - 5, colors.wall);
	add(0, h * .86, 0, w, h * .08, d, colors.trim);
	const roof = h * .97;
	add(0, h * .94, 0, w, h * .03, d, colors.roof);
	const rim = 0x424952, rust = 0xa55835;
	for (const end of [-1, 1]) {
		// Banded corner posts, side ribs and a painted course below the eaves.
		for (const side of [-1, 1]) {
			add(side * (w / 2 - 4), h * .12, end * (d / 2 - 3.8), 5, h * .74, 5.2, rim);
			add(side * (w / 2 - 4), h * .132, end * (d / 2 - 3.8), 5.4, h * .14, 5.7, rust);
		}
		for (const bay of [-.32, 0, .32]) add(end * (w / 2 - 1.3), h * .14, d * bay, 2.5, h * .63, 4, 0x4b595e);
		for (const bay of [-.16, .16]) add(end * (w / 2 - 2.35), h * .16, d * bay, .95, h * .61, 1.2, 0x697378);
		add(0, h * .77, end * (d / 2 - 2.1), w * .96, h * .06, 1.4, rust);
		add(end * (w / 2 - 2.1), h * .77, 0, 1.4, h * .06, d * .94, rust);

		// Roll-up freight doors and a smaller glazed service door at each end.
		add(w * .12, h * .12, end * (d / 2 - 1.55), w * .38, h * .51, 2.3, 0x3b454a);
		for (let rail = 0; rail < 4; rail++) add(w * .12, h * (.18 + rail * .1), end * (d / 2 - .7), w * .32, 1.8, 1, 0x657275);
		add(w * .12, h * .63, end * (d / 2 - 1.5), w * .38, h * .038, 2.6, 0xdf9245);
		add(w * .12, h * .668, end * (d / 2 - 1.6), w * .445, h * .046, 3.2, rim);
		for (const side of [-1, 1]) add(w * (.12 + .209 * side), h * .12, end * (d / 2 - 1.4), 3.7, h * .548, 2.6, rim);
		add(-w * .293, h * .139, end * (d / 2 - 2), w * .143, h * .4, 1.8, 0x485963);
		add(-w * .293, h * .38, end * (d / 2 - 1.1), w * .082, h * .085, 1.9, 0x233138);
		add(-w * .293, h * .569, end * (d / 2 - 1.55), w * .148, 2.2, 2.5, 0xe7ba79);

		add(w * .36, roof, end * d * .365, w * .152, h * .012, d * .038, rust);
		add(-w * .27, roof, end * d * .365, w * .32, h * .012, d * .038, rust);
	}
	// Raise seams above the stripes and louvers above their dark vent beds.
	for (const seam of [-.4, 0, .4]) add(w * seam, roof, 0, 1.4, h * .024, d * .94, 0x8c887a);
	for (const x of [-.22, .22]) {
		add(w * x, roof, -d * .12, w * .21, h * .012, d * .26, 0x414d53);
		add(w * x, roof, d * .17, w * .23, h * .015, d * .07, 0x718085);
		for (const slat of [-1, 0, 1]) add(w * x, h * .982, d * (-.12 + slat * .065), w * .2, h * .018, 1.8, 0x667678);
	}
};

// Fold alternating points of the skirt inward. Neighbouring tiers are
// rotated so the shaded creases between branches break up the outline.
const coniferTier = function () {
	const geometry = new CylinderGeometry(.016, .5, 1, 12);
	const vertices = geometry.getAttribute('position');
	for (let i = 0; i < vertices.count; i++) {
		const x = vertices.getX(i), y = vertices.getY(i), z = vertices.getZ(i);
		if (y >= 0 || Math.hypot(x, z) < .1) continue;
		const fold = Math.cos(Math.atan2(x, z) * 6) < 0;
		if (fold) vertices.setXYZ(i, x * .65, y + .19, z * .65);
	}
	geometry.computeVertexNormals();
	return geometry;
};

export const createFieldStructures = function (terrain: FieldTerrain, seed: number, biome: Biome) {
	const compoundBuildings = biome === 'steppe' || biome === 'crystal'
		? new Set(terrain.compounds?.flatMap(function (compound) { return compound.buildings; })) : undefined;
	const surface = hasBiomeGround(biome) ? createBiomeScenery(terrain, seed, biome, compoundBuildings) : undefined;
	const fissures = hasBiomeGround(biome) ? undefined : createFissures(terrain, seed, biome);
	const root = new Group();
	if (surface) root.add(surface.root);
	if (fissures) root.add(fissures);
	const buildings: { parts: BuildingParts; bounds: Box3 }[] = [];
	for (const o of terrain.obstacles) {
		const shed = o.kind === 'shed' && (!surface || compoundBuildings?.has(o));
		if (!shed && o.kind !== 'housing' && o.kind !== 'hangar' && o.kind !== 'tank-bank' && o.kind !== 'wall') continue;
		const parts: BuildingParts = { box: [], drum: [], vault: [] };
		const base = groundHeight(terrain, o);
		if (shed) addShed(parts.box, o, biome, base);
		else addSiteBuilding(parts, o, base);
		buildings.push({ parts, bounds: new Box3() });
	}
	const pose = new Object3D(); const color = new Color(), partBounds = new Box3();
	const buildingSurface = new MeshStandardMaterial({ roughness: .84, metalness: .18 });
	const buildingBatches: InstancedMesh[] = [];
	const batch = function (name: string, shape: keyof BuildingParts, makeGeometry: () => BufferGeometry) {
		const count = buildings.reduce(function (total, building) { return total + building.parts[shape].length; }, 0);
		if (!count) return;
		const geometry = makeGeometry();
		geometry.computeBoundingBox();
		const mesh = new InstancedMesh(geometry, buildingSurface, count);
		let index = 0;
		for (const { parts, bounds } of buildings) for (const part of parts[shape]) {
			pose.position.set(part.x, part.y, part.z); pose.scale.set(part.width, part.height, part.depth);
			pose.rotation.set(0, part.yaw ?? 0, 0); pose.updateMatrix();
			mesh.setMatrixAt(index, pose.matrix); mesh.setColorAt(index++, color.setHex(part.color));
			if (geometry.boundingBox) bounds.union(partBounds.copy(geometry.boundingBox).applyMatrix4(pose.matrix));
		}
		mesh.name = name; mesh.castShadow = true; mesh.receiveShadow = true; root.add(mesh); buildingBatches.push(mesh);
	};
	const names = { volcanic: 'ore-sheds', badlands: 'frontier-outbuildings', tundra: 'winter-shelters' };
	batch(hasBiomeGround(biome) ? 'compound-buildings' : names[biome], 'box', function () { return new BoxGeometry(1, 1, 1); });
	batch('storage-tanks', 'drum', function () { return new CylinderGeometry(.5, .5, 1, 16); });
	batch('hangar-roofs', 'vault', hangarRoofGeometry);
	const bounds = buildings.map(function (building) { return building.bounds; });
	const buildingCover = { bounds: [...bounds, ...(surface?.buildingCover.bounds ?? [])], roots: [...buildingBatches, ...(surface?.buildingCover.roots ?? [])] };
	const trees = surface ? [] : terrain.obstacles.filter(function (obstacle) { return obstacle.kind === 'tree'; });
	const conifers = trees.length ? new InstancedMesh(coniferTier(), new MeshStandardMaterial({ roughness: .95, flatShading: true }), trees.length * 5) : undefined;
	if (conifers) {
		for (const [i, tree] of trees.entries()) {
			const base = groundHeight(terrain, tree);
			for (const [j, [bottom, height, scale, pigment]] of ([
				[0, .53, .25, 0x5b5347], [.15, .43, 1, 0x324b49], [.29, .43, .89, 0x3e5b56],
				[.44, .41, .76, 0x58746c], [.60, .40, .55, 0x879e95],
			] as const).entries()) {
				pose.rotation.set(0, i * 2.4 + j * .47, 0);
				pose.position.set(tree.x, base + tree.height * (bottom + height / 2), tree.y);
				pose.scale.set(tree.width * scale, tree.height * height, tree.depth * scale);
				pose.updateMatrix();
				conifers.setMatrixAt(i * 5 + j, pose.matrix); conifers.setColorAt(i * 5 + j, color.setHex(pigment));
			}
		}
		conifers.name = 'tundra-conifers'; conifers.castShadow = true; conifers.receiveShadow = true; root.add(conifers);
	}
	return { root, buildingCover, rotors: surface?.rotors, dispose: function () {
		surface?.dispose(); fissures?.geometry.dispose(); fissures?.material.dispose();
		for (const mesh of buildingBatches) { mesh.geometry.dispose(); mesh.dispose(); }
		buildingSurface.dispose();
		conifers?.geometry.dispose(); conifers?.material.dispose(); conifers?.dispose(); root.removeFromParent();
	} };
};
