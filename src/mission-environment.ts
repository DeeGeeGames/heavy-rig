import { createFissureDetails } from './fissure-art';
import { CONVOY_RELEASE_RADIUS } from './convoy';
import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RingGeometry, Vector3 } from 'three';
import { createRigBurstParticles } from './rig-burst-particles';
import { missionPickup, type Biome, type MissionMap, type MissionRuntime } from './campaign-types';
import type { BiomeLife } from './biome-life-layer';
import { createForestLife } from './forest-life';
import { createFrontierLife } from './frontier-life';
import { createSteppeLife } from './steppe-life';
import { createWetlandLife } from './wetland-life';
import { EXTRACTION_RADIUS, EXTRACTION_SECONDS, CAPTURE_RADIUS, RECOVERY_SECONDS, BEACON_SECONDS } from './missions';
import { createCutGround, createFieldStructures } from './field-terrain-3d';
import { DRY_EARTH_PALETTES, hasBiomeGround } from './biome-ground';
import { applyDrybrushedEarth } from './drybrushed-earth';
import { createMissionGroundPaint } from './mission-ground-paint';
import { createGullyScree, shadeGullyBanks } from './gully-art';
import { hangarRoofGeometry } from './site-scenery';
import { missionSiteName } from './mission-site-labels';
import { groundHeight } from './terrain-elevation';
import type { TerrainBakeSource } from './terrain-bake';
import { standingBuildingCover, type BuildingCover } from './player-cover-contour';
import { PERIMETER_RIDGE_HEIGHT } from './scenery-flight';
import { createMissionPerimeter } from './mission-perimeter';
import { createOreCrane } from './ore-crane';
import { commanderRouteTime } from './commander-transfer';
import { createEscapeBayExterior, createEscapeBayInterior, createPerimeterLights, createServiceLift } from './escape-bay-3d';
import { ESCAPE_WRECKS } from './intro';
import type { Point } from './simulation';
import { finishMiniature } from './painted-miniature';

interface SurfacePalette { ground: string; dust: string; rock: string; road: string; sky: string; haze: string; light: string }
export const SURFACE_PALETTES: Readonly<Record<Biome, SurfacePalette>> = {
	badlands: { ground: DRY_EARTH_PALETTES.badlands.clay, dust: '#b39a7b', rock: '#63564a', road: '#575047', sky: '#423832', haze: '#8e7865', light: '#ffe2ba' },
	volcanic: { ground: DRY_EARTH_PALETTES.volcanic.clay, dust: '#986e57', rock: '#484146', road: '#3c3739', sky: '#383033', haze: '#c39888', light: '#ffe3c1' },
	tundra: { ground: DRY_EARTH_PALETTES.tundra.clay, dust: '#d6e0d9', rock: '#617b81', road: '#758c8f', sky: '#30444c', haze: '#8aa9af', light: '#e1f5ff' },
	wetlands: { ground: DRY_EARTH_PALETTES.wetlands.clay, dust: '#aab187', rock: '#536959', road: '#817c60', sky: '#365956', haze: '#8aa698', light: '#e6e9c5' },
	forest: { ground: DRY_EARTH_PALETTES.forest.clay, dust: '#a4ab71', rock: '#435a45', road: '#866f51', sky: '#344941', haze: '#798e75', light: '#fff0c1' },
	steppe: { ground: DRY_EARTH_PALETTES.steppe.clay, dust: '#dbcc98', rock: '#716b5d', road: '#9f8963', sky: '#607779', haze: '#a9bfca', light: '#ffeac4' },
	crystal: { ground: DRY_EARTH_PALETTES.crystal.clay, dust: '#b6a7ba', rock: '#665a79', road: '#8b7f8f', sky: '#494359', haze: '#9c8ca6', light: '#efe1fc' },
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
	const operation = initial.meridian?.operation;
	const yard = initial.contract.id === 'intro-acceptance' || operation === 'deed' || operation === 'title';
	const breakout = initial.contract.id === 'intro-escape' && map.timeOfDay === 'night';
	const lift = yard ? createServiceLift(map) : undefined;
	const perimeterLights = breakout ? createPerimeterLights() : undefined;
	if (lift) { staticArt.add(lift.root); root.add(lift.lights); }
	if (perimeterLights) { staticArt.add(perimeterLights.root); root.add(perimeterLights.lights); }
	const geometries = new Set<BufferGeometry>(); const materials = new Set<Material>();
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
	const markings = createMissionGroundPaint(map, palette);
	const paintGround = function (surface: MeshStandardMaterial) { if (markings) applyDrybrushedEarth(surface, map, markings); };
	if (markings) {
		groundSurface.color.set('#ffffff'); groundSurface.map = markings.field;
		paintGround(groundSurface);
		// The old grain and windblown stamps shared the rock/skyline random stream.
		const legacyDraws = 24000 * 4 + (hasBiomeGround(map.biome) ? 0 : 260 * 5);
		for (let i = 0; i < legacyDraws; i++) random();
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
	root.add(perimeter.root);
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
		// Break the perimeter into eight stripes. Leave the inner progress
		// sweep continuous so its leading edge still indicates elapsed time.
		const perimeter = geometry(new RingGeometry(radius - 4, radius, 64));
		const triangles = perimeter.index;
		if (triangles) {
			const bands: number[] = [];
			for (let i = 0; i < triangles.count; i++) if (Math.floor(i / 6) % 8 !== 7) bands.push(triangles.getX(i));
			perimeter.setIndex(bands);
		}
		const outline = new Mesh(perimeter, surface);
		outline.rotation.x = -Math.PI / 2; outline.position.y = 0.12; markings.add(outline);
		const ticks = [-1, 1].flatMap(function (x) {
			return [-1, 1].map(function (z) { return box(markings, surface, x * radius * 0.58, 0.15, z * radius * 0.58, 26, 0.3, 6); });
		});
		return { value, markings, outline, ticks };
	};
	const dropPaint = material(new MeshBasicMaterial({ color: paint.color, transparent: true, opacity: .62, depthWrite: false }));
	if (!lift) pad('drop-zone', map.drop, dropPaint, 110);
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
	// Keep the red and white service equipment out of the static terrain bake.
	// Local +Z follows the feed line back to the installation.
	const weakPoints = (initial.raidWeakPoints ?? []).map(function (part) {
		const site = map.sites[part.siteIndex];
		const base = new Group(), equipment = new Group();
		base.name = part.component;
		base.position.set(part.x, groundHeight(map.terrain, part), part.y);
		if (site) base.rotation.y = Math.atan2(site.x - part.x, site.y - part.y);
		base.add(equipment); root.add(base);
		const red = material(new MeshStandardMaterial({ color: '#ef3620', emissive: '#6c0c03', roughness: .65 }));
		const stripe = material(new MeshBasicMaterial({ color: '#fff5df' }));
		box(base, dark, 0, -5, 0, 42, 12, 35);
		for (const x of [-10, 10]) {
			box(base, dark, x, 7, 0, 11, 7, 24);
			box(base, steel, x, 7, 40, 7, 7, 67);
		}
		if (part.component === 'Munition stack') {
			for (const y of [14, 30]) {
				box(equipment, red, 0, y, 0, 38, 15, 26);
				for (const x of [-11, 11]) box(equipment, stripe, x, y, 0, 4, 16, 27);
			}
		} else if (part.component === 'Power transformer') {
			box(equipment, red, 0, 14, 0, 36, 21, 24);
			box(equipment, stripe, 0, 25, 0, 37, 5, 25);
			for (const x of [-12, 0, 12]) {
				box(equipment, dark, x, 35, 0, 6, 13, 6);
				for (const y of [38, 44]) box(equipment, steel, x, y, 0, 10, 3, 10);
			}
		} else {
			const drum = geometry(new CylinderGeometry(1, 1, 1, 12));
			const pipe = function (surface: Material, x: number, y: number, radius: number, height: number) {
				const tube = new Mesh(drum, surface);
				tube.scale.set(radius, height, radius); tube.position.set(x, y, 0);
				tube.castShadow = true; equipment.add(tube);
			};
			const junction = part.component === 'Pipe junction';
			for (const x of junction ? [0] : [-11, 11]) {
				const radius = junction ? 14 : 9;
				pipe(red, x, 29, radius, 32);
				pipe(stripe, x, 34, radius + .6, 7);
				pipe(dark, x, 45, radius + 1, 3);
			}
			box(equipment, red, 0, 18, 0, 44, 10, 10);
			box(equipment, orange, 0, 22, -12, 10, 4, 9);
		}
		// Follow the pipe to the roof. Only a visible blast needs particle batches.
		const roof = part.component === 'Power transformer' ? 116 : 78;
		const ignition = [[0, 0, 26, 80], [.14, 52, 16, 58], [.28, 100, roof, 132]] as const;
		let particles: ReturnType<typeof createRigBurstParticles> | undefined;
		let next = 0;
		const blast = function (age: number) {
			if (age < 0 || age > 1.5) {
				particles?.root.removeFromParent();
				particles = undefined; next = 0;
				return;
			}
			if (!particles) {
				particles = createRigBurstParticles();
				particles.root.position.copy(base.position);
				particles.root.rotation.copy(base.rotation);
				root.add(particles.root);
			}
			for (let cue = ignition[next]; cue && age >= cue[0]; cue = ignition[++next]) {
				const [born, z, height, diameter] = cue;
				particles.emit({ born, origin: new Vector3(0, height, z), direction: new Vector3(.2, .9, .4).normalize(),
					armorVelocity: new Vector3(), diameter, seed: part.siteIndex * 11 + next + 1 });
			}
			particles.update(age);
		};
		return { base, equipment, blast };
	});
	const convoy = initial.convoy;
	const dispatchPoint = map.convoyRoute?.[0];
	const dispatchPad = dispatchPoint && pad('convoy-dispatch', dispatchPoint, green, CONVOY_RELEASE_RADIUS).value;
	const freightHauler = function (name: string, scorched = false) {
		const body = new Group(); body.name = name;
		const stripe = scorched ? steel : paint;
		box(body, dark, 0, 5, 0, 64, 7, 24);
		const cargo = new Group(); body.add(cargo);
		box(cargo, scorched ? dark : steel, -9, 12, 0, 40, 23, 28);
		for (const x of [-23, -8, 5]) box(cargo, stripe, x, 12, 0, 2, 24, 29);
		box(cargo, stripe, 22, 12, 0, 17, 19, 25);
		box(cargo, dark, 30, 21, 0, 2, 7, 23);
		if (!scorched) for (const z of [-9, 9]) box(cargo, green, 31, 15, z, 2, 3, 4);
		const wheel = geometry(new CylinderGeometry(6, 6, 4, 10));
		for (const x of [-22, -8, 19]) for (const z of [-13, 13]) {
			const tyre = new Mesh(wheel, dark); tyre.rotation.x = Math.PI / 2; tyre.position.set(x, 6, z); body.add(tyre);
		}
		return { body, cargo };
	};
	const trucks = (convoy?.haulers ?? []).map(function (_, index) {
		const truck = freightHauler(`freight-hauler-${index + 1}`);
		root.add(truck.body); return truck;
	});
	const wrecks = breakout ? ESCAPE_WRECKS : operation === 'freight'
		? [{ x: 2470, y: 1550, angle: .26 }, { x: 2660, y: 1800, angle: -.19 }] : [];
	for (const [index, point] of wrecks.entries()) {
		const { body, cargo } = freightHauler(`freight-wreck-${index + 1}`, true);
		body.position.set(point.x, groundHeight(map.terrain, point), point.y); body.rotation.y = point.angle;
		cargo.position.set(-3, -10, 4); cargo.rotation.set(.35, -.2, .17);
		box(body, dark, 36, .2, -15, 18, 4, 13).rotation.y = .42;
		box(body, steel, -38, .2, 22, 13, 2, 8).rotation.y = -.5;
		staticArt.add(body);
	}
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
	const bakeSource: TerrainBakeSource = { art: [staticArt], ground, paintGround, relief: Boolean(map.terrain?.elevation) };
	const buildingCover: BuildingCover[] = field?.buildingCover.roots.length ? [field.buildingCover] : [];
	if (initial.structure) buildingCover.push(standingBuildingCover(facility, intact));
	for (const { value, standing } of raidFacilities) if (standing) buildingCover.push(standingBuildingCover(value, standing));
	finishMiniature(root, 'structure');
	return {
		root, bakeSource, buildingCover, owner: initial,
		update: function (mission: MissionRuntime, time: number, combatTime: number, inSight: (point: Point) => boolean = function () { return true; }, observer: Point = map.drop, effectsTime = combatTime) {
			if (disposed) return;
			if (lift) lift.lights.visible = Boolean(mission.bayReturnToPad);
			perimeterLights?.update(time);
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
			for (const [index, { base, equipment, blast }] of weakPoints.entries()) {
				const part = mission.raidWeakPoints?.[index];
				base.visible = Boolean(part && inSight(part));
				equipment.visible = Boolean(part && part.hp > 0);
				blast(base.visible && part?.breachedAt !== undefined ? effectsTime - part.breachedAt : -1);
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
			cutDetails.dispose(); perimeter.dispose(); crane?.dispose(); bayExterior?.dispose();
			lift?.dispose(); perimeterLights?.dispose();
			life?.dispose(); field?.dispose();
			for (const batch of batches) batch.dispose();
			for (const asset of geometries) asset.dispose(); for (const asset of materials) asset.dispose(); markings?.dispose();
			root.removeFromParent(); root.clear();
		},
	};
};
