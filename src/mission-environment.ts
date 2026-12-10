import { createFissureDetails, paintFissureGround } from './fissure-art';
import { CONVOY_RELEASE_RADIUS } from './convoy';
import { BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RingGeometry, SRGBColorSpace, Texture } from 'three';
import { missionPickup, type Biome, type MissionMap, type MissionRuntime } from './campaign-types';
import type { BiomeLife } from './biome-life-layer';
import { createForestLife } from './forest-life';
import { createFrontierLife } from './frontier-life';
import { createSteppeLife } from './steppe-life';
import { createWetlandLife } from './wetland-life';
import { EXTRACTION_RADIUS, EXTRACTION_SECONDS, CAPTURE_RADIUS, RECOVERY_SECONDS, BEACON_SECONDS } from './missions';
import { createCutGround, createFieldStructures, paintFieldRoads } from './field-terrain-3d';
import { hasBiomeGround, paintBiomeGround, paintWindblownGround } from './biome-ground';
import { createGullyScree, paintGullyWash, shadeGullyBanks } from './gully-art';
import { hangarRoofGeometry, paintCompoundLabels, paintCompoundPavement, paintRelaySquare, paintSitePavement } from './site-scenery';
import { missionSiteName } from './mission-site-labels';
import { groundHeight } from './terrain-elevation';
import type { TerrainBakeSource } from './terrain-bake';
import { standingBuildingCover, type BuildingCover } from './player-cover-contour';
import { PERIMETER_RIDGE_HEIGHT } from './scenery-flight';
import { createMissionPerimeter } from './mission-perimeter';
import { createOreCrane } from './ore-crane';
import { commanderRouteTime } from './commander-transfer';
import { createEscapeBayExterior, createEscapeBayInterior } from './escape-bay-3d';
import type { Point } from './simulation';
import { finishMiniature } from './painted-miniature';

interface SurfacePalette { ground: string; dust: string; rock: string; road: string; sky: string; haze: string; light: string }
export const SURFACE_PALETTES: Readonly<Record<Biome, SurfacePalette>> = {
	badlands: { ground: '#786653', dust: '#b39a7b', rock: '#63564a', road: '#575047', sky: '#423832', haze: '#8e7865', light: '#ffe2ba' },
	volcanic: { ground: '#695450', dust: '#986e57', rock: '#484146', road: '#3c3739', sky: '#383033', haze: '#766264', light: '#ffddc0' },
	tundra: { ground: '#a3b6b8', dust: '#d6e0d9', rock: '#617b81', road: '#758c8f', sky: '#30444c', haze: '#8aa9af', light: '#e1f5ff' },
	wetlands: { ground: '#73774f', dust: '#aab187', rock: '#536959', road: '#817c60', sky: '#365956', haze: '#8aa698', light: '#e6e9c5' },
	forest: { ground: '#5c6b49', dust: '#a4ab71', rock: '#435a45', road: '#866f51', sky: '#344941', haze: '#798e75', light: '#fff0c1' },
	steppe: { ground: '#ba9d56', dust: '#dbcc98', rock: '#716b5d', road: '#9f8963', sky: '#607779', haze: '#b7afa0', light: '#ffe6ad' },
	crystal: { ground: '#716678', dust: '#b6a7ba', rock: '#665a79', road: '#8b7f8f', sky: '#494359', haze: '#9c8ca6', light: '#efe1fc' },
};

const biomeLife: Record<Biome, ((map: MissionMap) => BiomeLife | undefined) | undefined> = {
	badlands: createFrontierLife, volcanic: createFrontierLife, tundra: createFrontierLife,
	forest: createForestLife, wetlands: createWetlandLife, steppe: createSteppeLife, crystal: undefined,
};

// The mission owns all ground, markers, and obstacle assets for its field.
export const createMissionEnvironment = function (initial: MissionRuntime) {
	const map = initial.map;
	if (map.rigBay?.kind === 'interior') return createEscapeBayInterior(initial, map.rigBay);
	const palette = SURFACE_PALETTES[map.biome];
	const heightAt = function (x: number, y: number) { return groundHeight(map.terrain, { x, y }); };
	const root = new Group(); root.name = 'mission-terrain';
	const staticArt = new Group(); staticArt.name = 'mission-static-terrain'; root.add(staticArt);
	const bayExterior = map.rigBay && createEscapeBayExterior(map.rigBay);
	if (bayExterior) staticArt.add(bayExterior.root);
	const geometries = new Set<BufferGeometry>(); const materials = new Set<Material>(); const textures = new Set<Texture>();
	const batches: InstancedMesh[] = [];
	const geometry = function <T extends BufferGeometry>(value: T) { geometries.add(value); return value; };
	const material = function <T extends Material>(value: T) { materials.add(value); return value; };
	const cube = geometry(new BoxGeometry(1, 1, 1)); const rockShape = geometry(new CylinderGeometry(0.65, 1, 1, 5));
	const steel = material(new MeshStandardMaterial({ color: '#879494', roughness: 0.85, metalness: 0.16 }));
	const dark = material(new MeshStandardMaterial({ color: '#28383c', roughness: 0.95 }));
	const paint = material(new MeshBasicMaterial({ color: '#b4c8ba' }));
	const orange = material(new MeshBasicMaterial({ color: '#ffb070' }));
	const green = material(new MeshBasicMaterial({ color: '#b9f5ca' }));
	let seed = map.seed;
	const random = function () { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
	const box = function (parent: Group, surface: Material, x: number, y: number, z: number, width: number, height: number, depth: number) {
		const mesh = new Mesh(cube, surface); mesh.position.set(x, y + height / 2, z); mesh.scale.set(width, height, depth); mesh.castShadow = height > 10; mesh.receiveShadow = true; parent.add(mesh); return mesh;
	};
	const groundSurface = material(new MeshStandardMaterial({ color: palette.ground, roughness: 1, metalness: 0 }));
	if (typeof document !== 'undefined') {
		const canvas = document.createElement('canvas'); canvas.width = 2048; canvas.height = Math.round(2048 * map.height / map.width);
		const ctx = canvas.getContext('2d');
		if (ctx) {
			ctx.scale(canvas.width / map.width, canvas.height / map.height);
			ctx.fillStyle = palette.ground; ctx.fillRect(0, 0, map.width, map.height);
			if (hasBiomeGround(map.biome)) paintBiomeGround(ctx, map, map.biome);
			else {
				paintWindblownGround(ctx, map, map.biome);
				paintGullyWash(ctx, map);
				paintFissureGround(ctx, map);
				// Keep the existing grain, rock scatter and skyline after removing the 260 five-draw stamps.
				for (let i = 0; i < 260 * 5; i++) random();
				// Tracks connect the generated combat sites, so each field has a
				// readable travel network instead of a scaled-up empty apron.
				if (!map.terrain) {
					const route = [map.drop, ...map.sites, map.objective, map.extraction];
					ctx.lineJoin = 'round'; ctx.lineCap = 'round';
					for (const [width, opacity] of [[108, 0.3], [80, 0.28], [52, 0.16]]) {
						ctx.strokeStyle = palette.road; ctx.lineWidth = width ?? 1; ctx.globalAlpha = opacity ?? 1; ctx.beginPath();
						for (const [index, point] of route.entries()) { if (index === 0) ctx.moveTo(point.x, point.y); else ctx.lineTo(point.x, point.y); }
						ctx.stroke();
					}
				}
				ctx.globalAlpha = 1;
				for (const landmark of map.landmarks) {
					if (landmark.kind !== 'depot') continue;
					ctx.save(); ctx.translate(landmark.x, landmark.y); ctx.rotate(landmark.rotation);
					const radius = landmark.radius;
					ctx.fillStyle = palette.road; ctx.globalAlpha = 0.7; ctx.fillRect(-radius, -radius * 0.6, radius * 2, radius * 1.2);
					ctx.strokeStyle = palette.dust; ctx.lineWidth = 3; ctx.strokeRect(-radius + 8, -radius * 0.6 + 8, radius * 2 - 16, radius * 1.2 - 16);
					ctx.setLineDash([12, 12]); ctx.beginPath(); ctx.moveTo(-radius, 0); ctx.lineTo(radius, 0); ctx.stroke();
					ctx.restore();
				}
			}
			if (map.terrain?.site) paintSitePavement(ctx, map.terrain.site, map.terrain.obstacles);
			if (!hasBiomeGround(map.biome)) paintCompoundPavement(ctx, map);
			for (const [index, site] of map.sites.entries()) {
				if (missionSiteName(map, index)) continue;
				ctx.strokeStyle = palette.dust; ctx.globalAlpha = 0.35; ctx.lineWidth = 3; ctx.strokeRect(site.x - 110, site.y - 90, 220, 180);
				ctx.font = 'bold 25px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = palette.dust; ctx.fillText(`SECTOR ${String(index + 1).padStart(2, '0')}`, site.x, site.y + 118);
			}
			if (map.terrain && !hasBiomeGround(map.biome)) paintFieldRoads(ctx, map.terrain, map);
			if (map.terrain?.site?.kind === 'city') paintRelaySquare(ctx, map.objective);
			paintCompoundLabels(ctx, map);
			// Keep this tooth in the paint, not as a visible pixel stipple.
			ctx.globalAlpha = 0.09;
			for (let i = 0; i < 24000; i++) { ctx.fillStyle = i % 3 ? palette.rock : palette.dust; ctx.fillRect(random() * map.width, random() * map.height, 1 + random() * 4, 1 + random() * 3); }
			ctx.globalAlpha = 1;
			const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; texture.anisotropy = 4; textures.add(texture);
			groundSurface.color.set('#ffffff'); groundSurface.map = texture;
		}
	}
	const surface = geometry(map.terrain ? createCutGround(map, map.terrain) : new PlaneGeometry(map.width, map.height));
	if (map.terrain?.elevation) {
		// Raking light from the northwest makes adjacent slopes readable even in
		// the distant terrain bake. Local +Y points north after rotating the mesh.
		const normals = surface.getAttribute('normal'), positions = surface.getAttribute('position');
		const colors: number[] = [];
		for (let i = 0; i < normals.count; i++) {
			const facing = normals.getY(i) - normals.getX(i);
			const relief = Math.min(.17, Math.max(-.17, positions.getZ(i) / 650));
			const shade = Math.min(1.28, Math.max(.68, 1 + facing * .64 + relief));
			colors.push(shade * (1 + relief * .10), shade, shade * (1 - relief * .18));
		}
		surface.setAttribute('color', new Float32BufferAttribute(colors, 3));
		shadeGullyBanks(map, surface);
		groundSurface.vertexColors = true;
	}
	const ground = new Mesh(surface, groundSurface);
	ground.name = 'planet-surface'; ground.rotation.x = -Math.PI / 2; ground.position.set(map.width / 2, -0.03, map.height / 2); ground.receiveShadow = true; staticArt.add(ground);
	ground.userData['inkGround'] = true;
	// Keep the distant perimeter outside the playable field's bake bounds.
	const perimeter = createMissionPerimeter(map, ground);
	if (perimeter) root.add(perimeter.root);
	const cutDetails = createFissureDetails(map);
	staticArt.add(cutDetails.root);
	const crane = createOreCrane(map);
	if (crane) staticArt.add(crane.root);
	const field = map.terrain ? createFieldStructures(map.terrain, map.seed, map.biome) : undefined;
	if (field) staticArt.add(field.root);
	if (field?.rotors) root.add(field.rotors.mesh);
	const life = map.terrain && !map.rigBay ? biomeLife[map.biome]?.(map) : undefined;
	if (life) { staticArt.add(life.staticArt); root.add(life.liveArt); }
	const scratch = new Object3D(); const color = new Color();
	const rocks = map.landmarks.filter(function (landmark) { return landmark.kind === 'rocks'; });
	const stoneMaterial = material(new MeshStandardMaterial({ color: '#ffffff', roughness: 1 }));
	const stones = new InstancedMesh(rockShape, stoneMaterial, rocks.length * 6);
	stones.name = 'surface-relief'; stones.receiveShadow = true; staticArt.add(stones); batches.push(stones);
	const scree = createGullyScree(map, rockShape, stoneMaterial);
	if (scree) { staticArt.add(scree); batches.push(scree); }
	for (const [index, rock] of rocks.entries()) for (let piece = 0; piece < 6; piece++) {
		const angle = random() * Math.PI * 2; const spread = random() * rock.radius * 0.7;
		const radius = 5 + random() * 15; const height = 1 + random() * 4;
		const x = rock.x + Math.cos(angle) * spread, y = rock.y + Math.sin(angle) * spread;
		scratch.position.set(x, heightAt(x, y) + height / 2, y);
		scratch.rotation.set(0, random() * Math.PI, 0); scratch.scale.set(radius, height, radius * 0.7); scratch.updateMatrix();
		stones.setMatrixAt(index * 6 + piece, scratch.matrix); stones.setColorAt(index * 6 + piece, color.set(piece % 2 ? palette.rock : palette.dust));
	}
	const boundaryCount = 2 * (Math.ceil(map.width / 180) + Math.ceil(map.height / 180));
	const boundary = new InstancedMesh(cube, paint, boundaryCount); boundary.name = 'mission-boundary'; staticArt.add(boundary); batches.push(boundary);
	let boundaryIndex = 0;
	const boundaryMark = function (x: number, y: number, angle: number) {
		scratch.position.set(x, heightAt(x, y) + 0.15, y); scratch.rotation.set(0, angle, 0); scratch.scale.set(72, 0.2, 8); scratch.updateMatrix(); boundary.setMatrixAt(boundaryIndex++, scratch.matrix);
	};
	for (let x = 60; x < map.width; x += 180) { boundaryMark(x, 28, 0); boundaryMark(x, map.height - 28, 0); }
	for (let y = 60; y < map.height; y += 180) { boundaryMark(28, y, Math.PI / 2); boundaryMark(map.width - 28, y, Math.PI / 2); }
	boundary.count = boundaryIndex;
	// Silhouettes outside navigation bounds give each biome a horizon without
	// adding invisible collision inside the traversable contract area.
	const hills = new InstancedMesh(rockShape, material(new MeshStandardMaterial({ color: palette.rock, roughness: 1 })), 36);
	hills.name = 'distant-ridges'; hills.receiveShadow = true; staticArt.add(hills); batches.push(hills);
	for (let i = 0; i < 36; i++) {
		const side = i % 4; const radius = 100 + random() * 180; const height = 80 + random() * (PERIMETER_RIDGE_HEIGHT - 80); const offset = radius + 90;
		const x = side < 2 ? random() * map.width : side === 2 ? -offset : map.width + offset;
		const y = side >= 2 ? random() * map.height : side === 0 ? -offset : map.height + offset;
		scratch.position.set(x, height / 2 - 3, y); scratch.rotation.set(0, random() * Math.PI, 0); scratch.scale.set(radius, height, radius); scratch.updateMatrix(); hills.setMatrixAt(i, scratch.matrix);
	}
	const pad = function (name: string, at: { x: number; y: number }, surface: Material, radius: number) {
		const value = new Group(); value.name = name; value.position.set(at.x, groundHeight(map.terrain, at), at.y); root.add(value);
		// Keep objective rings and progress ticks at display resolution over the terrain.
		const markings = new Group(); markings.userData['nativeEffects'] = true; value.add(markings);
		const outline = new Mesh(geometry(new RingGeometry(radius - 3, radius, 64)), surface); outline.rotation.x = -Math.PI / 2; outline.position.y = 0.12; markings.add(outline);
		const ticks = [-1, 1].flatMap(function (x) {
			return [-1, 1].map(function (z) { return box(markings, surface, x * radius * 0.58, 0.15, z * radius * 0.58, 26, 0.3, 6); });
		});
		return { value, markings, outline, ticks };
	};
	pad('drop-zone', map.drop, paint, 110);
	const extraction = pad('extraction-zone', map.extraction, green, EXTRACTION_RADIUS);
	const progress = new Mesh(geometry(new RingGeometry(EXTRACTION_RADIUS - 12, EXTRACTION_RADIUS - 7, 64)), green); progress.rotation.x = -Math.PI / 2; progress.position.y = 0.16; extraction.markings.add(progress);
	let renderedPickup = map.extraction;
	const placePickup = function (at: Point) {
		if (at === renderedPickup) return;
		renderedPickup = at;
		const height = groundHeight(map.terrain, at);
		const relief = function (x: number, y: number) { return groundHeight(map.terrain, { x: at.x + x, y: at.y + y }) - height; };
		extraction.value.position.set(at.x, height, at.y);
		// The fallback circle is graded at map generation, but a field pickup
		// can be on natural relief. Lay its markings on the surface.
		for (const mesh of [extraction.outline, progress]) {
			const vertices = mesh.geometry.getAttribute('position');
			for (let i = 0; i < vertices.count; i++) vertices.setZ(i, relief(vertices.getX(i), -vertices.getY(i)) + 1);
			vertices.needsUpdate = true;
			mesh.geometry.computeBoundingSphere();
		}
		for (const tick of extraction.ticks) tick.position.y = relief(tick.position.x, tick.position.z) + 1;
	};
	const objective = pad('mission-objective', map.objective, orange, 100).value;
	const transferCrossing = map.commanderRoute && pad('transfer-crossing', map.commanderRoute.crossing, orange, 78).value;
	const transferDeparture = map.commanderRoute && pad('transfer-departure', map.commanderRoute.departure, orange, 74).value;
	const facility = new Group(); facility.name = initial.contract.reserveFlight ? 'recovery-transmitter' : 'mission-facility'; root.add(facility);
	const intact = new Group(); intact.name = 'facility-intact'; facility.add(intact);
	const rubble = new Group(); rubble.name = 'facility-rubble'; facility.add(rubble);
	rubble.visible = false;
	if (initial.contract.reserveFlight) {
		// An offset equipment hut and broad microwave dish distinguish the
		// transmitter from the cache and the surrounding outpost buildings.
		box(intact, dark, 0, 0, 0, 98, 7, 72);
		box(intact, steel, -22, 7, 3, 46, 27, 47);
		box(intact, dark, -22, 34, 3, 51, 4, 52);
		const mast = new Group(); mast.position.set(13, 7, 0); intact.add(mast);
		for (const x of [-11, 11]) for (const z of [-11, 11]) box(mast, steel, x, 0, z, 5, 105, 5);
		for (const y of [14, 43, 72]) {
			for (const z of [-11, 11]) box(mast, steel, 0, y - 6, z, 4, 36, 4).rotation.z = (z < 0 ? -1 : 1) * .64;
			box(mast, dark, 0, y + 19, 0, 27, 4, 27);
		}
		const dish = new Mesh(geometry(new CylinderGeometry(25, 8, 11, 16)), paint);
		dish.position.set(13, 97, 0); dish.rotation.z = -1.02; dish.castShadow = true; mast.add(dish);
		box(mast, steel, 0, 104, 0, 5, 20, 5); box(mast, orange, 0, 124, 0, 8, 6, 8);
		box(rubble, dark, 0, 0, 0, 98, 7, 72);
		box(rubble, dark, -22, 7, 3, 46, 14, 47);
		box(rubble, steel, 16, 7, -14, 82, 8, 14).rotation.y = -.48;
		const fallen = new Mesh(dish.geometry, steel); fallen.position.set(31, 13, 21); fallen.rotation.z = -.32; rubble.add(fallen);
	} else {
		box(intact, dark, 0, 0, 0, 106, 8, 100); box(intact, steel, 0, 8, 0, 88, 64, 80);
		box(intact, dark, 0, 72, 0, 96, 7, 88); box(intact, orange, 0, 60, 0, 91, 7, 83);
		for (const x of [-27, 27]) { box(intact, dark, x, 79, 0, 17, 18, 55); box(intact, steel, x, 97, 0, 19, 3, 57); }
		if (map.terrain?.site?.kind === 'garrison') {
			for (const [x, height] of [[-27, 33], [27, 23]] as const) {
				box(intact, dark, x, 100, 0, 15, height, 18);
				box(intact, steel, x, 100 + height, 0, 19, 4, 22);
				box(intact, dark, x, 104 + height, 0, 13, 1, 16);
			}
		}
		for (const z of [-41, 41]) for (const x of [-30, 0, 30]) box(intact, dark, x, 12, z, 7, 46, 2);
		box(rubble, dark, 0, 0, 0, 112, 7, 104);
		for (let i = 0; i < 9; i++) { const piece = box(rubble, i % 2 ? steel : dark, Math.cos(i * 2.4) * 38, 7, Math.sin(i * 2.4) * 35, 18 + i * 2, 7 + i % 3 * 9, 23); piece.rotation.y = i * 1.8; }
	}
	const raidFacilities = (initial.raidTargets ?? []).map(function (site, index) {
		const value = facility.clone(true); value.name = `raid-site-${index + 1}`;
		const standing = value.getObjectByName('facility-intact');
		const debris = value.getObjectByName('facility-rubble');
		if (standing instanceof Group && missionSiteName(map, index)) {
			standing.clear();
			// Visually distinct targets share the same location and combat volume.
			box(standing, dark, 0, 0, 0, 82, 11, 65);
			if (index === 0) {
				const drum = geometry(new CylinderGeometry(.5, .5, 1, 16));
				const tank = function (surface: Material, x: number, y: number, height: number, diameter: number) {
					const mesh = new Mesh(drum, surface);
					mesh.position.set(x, y + height / 2, 0); mesh.scale.set(diameter, height, diameter);
					mesh.castShadow = true; mesh.receiveShadow = true; standing.add(mesh);
				};
				for (const [x, height] of [[-23, 64], [23, 83]] as const) {
					tank(steel, x, 11, height, 36);
					tank(dark, x, 24, 5, 38);
					tank(orange, x, height, 5, 38);
					tank(dark, x, 10 + height, 6, 16);
				}
				box(standing, dark, 0, 42, 0, 20, 12, 14);
			} else if (index === 1) {
				box(standing, steel, 0, 11, 0, 96, 49, 58);
				const roof = new Mesh(geometry(hangarRoofGeometry()), dark);
				roof.scale.set(98, 26, 62); roof.position.y = 72;
				roof.castShadow = true; roof.receiveShadow = true; standing.add(roof);
				for (const z of [-29, 29]) for (const x of [-28, 0, 28]) {
					box(standing, dark, x, 12, z, 21, 29, 2);
					box(standing, orange, x, 42, z, 21, 3, 2.5);
				}
			} else if (index === 3) {
				// Loading manifolds and overhead headers read differently from the
				// tank farm's storage drums, even at the tactical zoom.
				for (const x of [-26, 0, 26]) {
					box(standing, steel, x, 11, 0, 20, 34, 64);
					box(standing, orange, x, 45, 0, 21, 8, 65);
				}
				for (const z of [-19, 19]) box(standing, dark, 0, 54, z, 80, 11, 9);
			} else {
				box(standing, steel, 0, 11, 0, 48, 65, 48);
				box(standing, dark, 0, 76, 0, 51, 18, 51);
				box(standing, orange, 0, 91, 0, 50, 4, 50);
				box(standing, steel, 0, 95, 0, 25, 28, 25);
				box(standing, dark, 0, 123, 0, 31, 7, 31);
				for (const x of [-32, 32]) {
					box(standing, dark, x, 11, 0, 19, 43, 30);
					for (const y of [25, 34, 43]) box(standing, steel, x, y, 0, 21, 4, 32);
				}
			}
		}
		value.position.set(site.x, groundHeight(map.terrain, site), site.y); root.add(value); return { value, standing, debris };
	});
	const convoy = initial.convoy;
	const dispatchPoint = map.convoyRoute?.[0];
	const dispatchPad = dispatchPoint && pad('convoy-dispatch', dispatchPoint, green, CONVOY_RELEASE_RADIUS).value;
	const trucks = (convoy?.haulers ?? []).map(function (_, index) {
		const body = new Group(); body.name = `freight-hauler-${index + 1}`; root.add(body);
		box(body, dark, 0, 5, 0, 64, 7, 24);
		const cargo = new Group(); body.add(cargo);
		box(cargo, steel, -9, 12, 0, 40, 23, 28);
		for (const x of [-23, -8, 5]) box(cargo, paint, x, 12, 0, 2, 24, 29);
		box(cargo, paint, 22, 12, 0, 17, 19, 25);
		box(cargo, dark, 30, 21, 0, 2, 7, 23);
		for (const z of [-9, 9]) box(cargo, green, 31, 15, z, 2, 3, 4);
		const wheel = geometry(new CylinderGeometry(6, 6, 4, 10));
		for (const x of [-22, -8, 19]) for (const z of [-13, 13]) {
			const tyre = new Mesh(wheel, dark); tyre.rotation.x = Math.PI / 2; tyre.position.set(x, 6, z); body.add(tyre);
		}
		return { body, cargo };
	});
	const capturePads = (initial.captureSites ?? []).map(function (site, index) {
		const { value, markings } = pad(`capture-site-${index + 1}`, site, orange, CAPTURE_RADIUS);
		const filled = new Mesh(geometry(new RingGeometry(CAPTURE_RADIUS - 12, CAPTURE_RADIUS - 7, 64)), green);
		filled.rotation.x = -Math.PI / 2; filled.position.y = .2; markings.add(filled);
		const crate = new Group(); value.add(crate);
		box(crate, dark, 0, 0, 0, 42, 25, 34); box(crate, paint, 0, 25, 0, 44, 4, 36);
		const beacon = new Group(); value.add(beacon);
		box(beacon, dark, 0, 0, 0, 28, 8, 28); box(beacon, steel, 0, 8, 0, 7, 65, 7); box(beacon, green, 0, 65, 0, 20, 9, 20);
		crate.visible = initial.contract.kind === 'recovery'; beacon.visible = initial.contract.kind === 'acquisition'; filled.visible = false;
		return { value, filled, crate, beacon };
	});
	let disposed = false;
	const bakeSource: TerrainBakeSource = { art: [staticArt], ground, relief: Boolean(map.terrain?.elevation) };
	const buildingCover: BuildingCover[] = field?.buildingCover.roots.length ? [field.buildingCover] : [];
	if (initial.structure) buildingCover.push(standingBuildingCover(facility, intact));
	for (const { value, standing } of raidFacilities) if (standing) buildingCover.push(standingBuildingCover(value, standing));
	finishMiniature(root, 'structure');
	return {
		root, bakeSource, buildingCover, owner: initial,
		update: function (mission: MissionRuntime, time: number, combatTime: number, inSight: (point: Point) => boolean = function () { return true; }, observer: Point = map.drop) {
			if (disposed) return;
			field?.rotors?.update(time, inSight);
			life?.update(time, observer, inSight);
			const ready = mission.stage === 'extract';
			if (ready) placePickup(missionPickup(mission));
			extraction.value.visible = ready; objective.visible = !ready && (mission.contract.kind === 'defend' || mission.contract.kind === 'demolition' || Boolean(mission.convoy?.released) || Boolean(map.commanderRoute));
			if (map.commanderRoute && transferCrossing && transferDeparture) {
				const routeTime = commanderRouteTime(mission, combatTime);
				transferCrossing.visible = !ready && routeTime < map.commanderRoute.crossing.time;
				transferDeparture.visible = !ready && routeTime < map.commanderRoute.departure.time;
			}
			progress.visible = mission.extractTime > 0;
			const fraction = Math.min(1, mission.extractTime / EXTRACTION_SECONDS);
			if (renderedPickup === map.extraction) {
				extraction.value.scale.setScalar(1 + Math.sin(time * 2) * 0.015);
				progress.scale.setScalar(Math.max(0.03, fraction));
			} else {
				extraction.value.scale.setScalar(1);
				progress.scale.setScalar(1);
				progress.geometry.setDrawRange(0, 6 * Math.ceil(64 * fraction));
			}
			for (const [index, { value, standing, debris }] of raidFacilities.entries()) {
				const target = mission.raidTargets?.[index]; value.visible = Boolean(target);
				if (target && inSight(target)) { if (standing) standing.visible = target.hp > 0; if (debris) debris.visible = target.hp <= 0; }
			}
			if (dispatchPad) dispatchPad.visible = !mission.convoy?.released;
			for (const [index, { body, cargo }] of trucks.entries()) {
				const hauler = mission.convoy?.haulers[index];
				body.visible = Boolean(hauler && !hauler.delivered);
				if (!hauler || !body.visible) continue;
				body.position.set(hauler.x, groundHeight(map.terrain, hauler), hauler.y);
				body.rotation.y = -hauler.heading;
				cargo.rotation.z = hauler.hp <= 0 ? .14 : 0;
				cargo.position.y = hauler.hp <= 0 ? -9 : 0;
			}
			for (const [index, pad] of capturePads.entries()) {
				const site = mission.captureSites?.[index]; pad.value.visible = Boolean(site);
				if (!site) continue;
				pad.value.position.set(site.x, groundHeight(map.terrain, site), site.y);
				if (!inSight(site)) continue;
				pad.crate.visible = mission.contract.kind === 'recovery' && !site.complete;
				pad.filled.visible = site.holdTime > 0;
				pad.filled.scale.setScalar(Math.max(.03, site.holdTime / (mission.contract.kind === 'recovery' ? RECOVERY_SECONDS : BEACON_SECONDS)));
			}
			facility.visible = Boolean(mission.structure);
			if (mission.structure) {
				facility.position.set(mission.structure.x, groundHeight(map.terrain, mission.structure), mission.structure.y);
				if (inSight(mission.structure)) { intact.visible = mission.structure.hp > 0; rubble.visible = !intact.visible; }
			}
		},
		dispose: function () {
			if (disposed) return; disposed = true;
			cutDetails.dispose(); perimeter?.dispose(); crane?.dispose(); bayExterior?.dispose();
			life?.dispose(); field?.dispose();
			for (const batch of batches) batch.dispose();
			for (const asset of geometries) asset.dispose(); for (const asset of materials) asset.dispose(); for (const asset of textures) asset.dispose();
			root.removeFromParent(); root.clear();
		},
	};
};
