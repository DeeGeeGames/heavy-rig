import {
	BoxGeometry, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
	Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, TorusGeometry, TubeGeometry, Vector3,
} from 'three';
import { barrierPoint, horizontalBarrier, interpolateSection } from './barrier-shape';
import { createBiomeLifeLayer, type BiomeLife } from './biome-life-layer';
import type { MissionMap } from './campaign-types';
import type { FieldTerrain } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { mixSeed, randomSource } from './universe';
import { findWetlandOutflows, type OutflowSite } from './wetland-life-survey';

const tau = Math.PI * 2;
const clamp = function (x: number, lower: number, upper: number) { return Math.max(lower, Math.min(upper, x)); };
const fade = function (x: number) { return clamp(x, 0, 1); };
const lerp = function (a: number, b: number, t: number) { return a + (b - a) * t; };
const wrap = function (x: number, period: number) { return ((x % period) + period) % period; };
const worldHeight = function (terrain: FieldTerrain, p: Point, raise = 0) {
	return new Vector3(p.x, groundHeight(terrain, p) + raise, p.y);
};

const dischargePipe = function (root: Group, terrain: FieldTerrain, site: OutflowSite) {
	const { pump, anchor, channel, along, bank, side, downstream } = site;
	const at = function (across: number, shift = 0) { return barrierPoint(channel, along + downstream * shift, across); };
	const { low, high } = interpolateSection(site.sections, along);
	const depth = Math.min(31, (high - low) * .26);
	const endPoint = at(bank - side * depth, 7);
	const end = worldHeight(terrain, endPoint, 20);
	const nozzleHeight = (pump ? groundHeight(terrain, pump) + Math.round(pump.height * .48) : groundHeight(terrain, anchor) + 30);
	const path = new CatmullRomCurve3([
		new Vector3(anchor.x, nozzleHeight, anchor.y),
		worldHeight(terrain, at(bank + side * 23)).setY(Math.max(nozzleHeight, groundHeight(terrain, at(bank + side * 23)) + 24)),
		worldHeight(terrain, at(bank - side * 4)).setY(Math.max(end.y + 6, groundHeight(terrain, at(bank - side * 4)) + 24)),
		worldHeight(terrain, at(bank - side * (depth * .56), 2)).setY(end.y + 4),
		end,
	]);
	const plumbing = new MeshStandardMaterial({ color: 0x7f9290, roughness: .66, metalness: .18, emissive: 0x101717 });
	const coupler = new MeshStandardMaterial({ color: 0xa78b62, roughness: .85 });
	const cement = new MeshStandardMaterial({ color: 0x797c70, roughness: .95 });
	const tube = new Mesh(new TubeGeometry(path, 28, 9.8, 10, false), plumbing);
	tube.castShadow = true; tube.receiveShadow = true;
	tube.name = 'wetland-pump-discharge-line';
	root.add(tube);
	const up = new Vector3(0, 0, 1), pose = new Object3D(), tint = new Color();
	const collars = new InstancedMesh(new TorusGeometry(10.2, 1.8, 5, 12), coupler, 5);
	for (const [i, t] of [.08, .41, .66, .88, 1].entries()) {
		pose.position.copy(path.getPointAt(t));
		pose.quaternion.setFromUnitVectors(up, path.getTangentAt(t));
		pose.scale.setScalar(i === 4 ? 1.09 : 1);
		pose.updateMatrix(); collars.setMatrixAt(i, pose.matrix);
		collars.setColorAt(i, tint.setHex(i === 0 ? 0xe9b293 : i === 3 ? 0x888e88 : 0xffffff));
	}
	collars.castShadow = true; root.add(collars);
	const direction = path.getTangentAt(1);
	const mouth = new Mesh(new CircleGeometry(9.9, 14), new MeshBasicMaterial({ color: 0x2e4744, side: DoubleSide, toneMapped: false }));
	mouth.position.copy(end).addScaledVector(direction, .75);
	mouth.quaternion.setFromUnitVectors(up, direction);
	root.add(mouth);
	const anchorGap = Math.hypot(anchor.x - end.x, anchor.y - end.z);
	const placements = pump && anchorGap > 118 ? [path.getPointAt(.29), path.getPointAt(.60)] : [path.getPointAt(.44)];
	const supports = new InstancedMesh(new BoxGeometry(1, 1, 1), cement, placements.length * 2);
	pose.rotation.set(0, 0, 0);
	for (const [i, support] of placements.entries()) {
		const { x, z } = support;
		const base = groundHeight(terrain, { x, y: z });
		const column = Math.max(4, support.y - base - 8);
		pose.position.set(x, base + 2.5, z); pose.scale.set(21, 5, 26);
		pose.updateMatrix(); supports.setMatrixAt(i * 2, pose.matrix);
		supports.setColorAt(i * 2, tint.setHex(0xffffff));
		pose.position.set(x, base + column / 2, z); pose.scale.set(10, column, 15);
		pose.updateMatrix(); supports.setMatrixAt(i * 2 + 1, pose.matrix);
		supports.setColorAt(i * 2 + 1, tint.setHex(0x91a39b));
	}
	supports.castShadow = true; supports.receiveShadow = true; root.add(supports);
	if (!pump) {
		const pad = new Mesh(new BoxGeometry(42, 7, 39), cement);
		pad.position.copy(worldHeight(terrain, anchor, 3.5)); pad.receiveShadow = true; root.add(pad);
		const casing = new Mesh(new CylinderGeometry(13, 16, 31, 10), new MeshStandardMaterial({ color: 0x454c47, roughness: .74 }));
		casing.position.copy(worldHeight(terrain, anchor, 21)); casing.castShadow = true; root.add(casing);
		const lid = new Mesh(new CylinderGeometry(13.4, 13.4, 6, 10), coupler);
		lid.position.copy(worldHeight(terrain, anchor, 36)); lid.castShadow = true; root.add(lid);
	}
	return { end, direction, depth };
};

const weedShape = function (random: () => number) {
	const xyz: number[] = [], rgb: number[] = [];
	const color = new Color();
	const greens = [0x607647, 0x748951, 0x8b9659, 0x929963, 0x536947, 0x475c3f] as const;
	for (let i = 0; i < 8; i++) {
		const a = random() * tau, push = random() * 8;
		const x = Math.cos(a) * (push + i * .22), z = Math.sin(a) * push;
		const radius = 1.8 + random() * 3.7;
		for (let j = 0; j < 5; j++) {
			const p = a + j * tau / 5, q = a + (j + 1) * tau / 5;
			xyz.push(x, 1.1, z, x + Math.cos(p) * radius, .2, z + Math.sin(p) * radius * .7,
				x + Math.cos(q) * radius, .2, z + Math.sin(q) * radius * .7);
			color.setHex(greens[(i + j % 2) % greens.length] ?? greens[0]);
			for (let k = 0; k < 3; k++) rgb.push(color.r, color.g, color.b);
		}
	}
	const geometry = new BufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
	geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3));
	return geometry;
};

const surfaceMaterial = function (color: number, opacity: number) {
	return new MeshBasicMaterial({ color, side: DoubleSide, forceSinglePass: true, toneMapped: false, transparent: true, opacity, depthWrite: false });
};

const waterMotion = function (terrain: FieldTerrain, site: OutflowSite, pipe: ReturnType<typeof dischargePipe>, random: () => number) {
	const { channel, along, downstream, side, reach, sections } = site;
	const { end, direction, depth } = pipe;
	const horizontal = horizontalBarrier(channel), runoff = Math.max(85, reach - 34);
	const slip = Math.min(24, depth * .84);
	const spillAlong = along + downstream * 22;
	const spillRow = interpolateSection(sections, spillAlong);
	const spillAcross = (side < 0 ? spillRow.low : spillRow.high) - side * (depth + slip);
	const spill = barrierPoint(channel, spillAlong, spillAcross);
	const waterLevel = groundHeight(terrain, spill);
	const look = barrierPoint(channel, spillAlong + downstream * runoff * .44, (spillRow.high + spillRow.low) / 2);
	const root = new Group(); root.name = 'wetland-living-outflow';
	const currentCenter = function (s: number, low: number, high: number) {
		return lerp(spillAcross, (high + low) * .5, 1 - Math.exp(-Math.max(0, s) / 111));
	};
	const currentWidth = function (s: number) { return 12 + 61 * (1 - Math.exp(-Math.max(0, s) / 114)); };
	// A single world-to-channel transform rotates or reflects the entire
	// water system with the surveyed bank.
	const gentlySway = function (offset: number, run: number) {
		const a = spillAlong + downstream * run;
		const { low, high } = interpolateSection(sections, a);
		const center = currentCenter(run, low, high), width = currentWidth(run);
		return barrierPoint(channel, a, clamp(center + offset * width, low + 8, high - 8));
	};

	const jetAcross = new Vector3(-direction.z, 0, direction.x).normalize();
	const jetPoint = function (out: Vector3, p: number, n: number, time: number) {
		const width = 6.5 + p * 1.9;
		const wave = Math.sin(p * 24 - time * 10.1 + n * 4) * p * 2.1;
		return out.set(lerp(end.x + direction.x * 2, spill.x, p) + (n * width + wave) * jetAcross.x,
			lerp(end.y - 1, waterLevel + 1.1, p * p) + wave * .48 * (1 - p),
			lerp(end.z + direction.z * 2, spill.y, p) + (n * width + wave) * jetAcross.z);
	};
	const q = new Vector3(), jetGeometry = new BufferGeometry();
	const ink = new Color(0x5f928f), shine = new Color(0xadc3ad), color = new Color();
	const jetSteps = 12, jetWidth = 6, jetStride = jetWidth + 1;
	const jetPositions = new Float32BufferAttribute(new Float32Array((jetSteps + 1) * jetStride * 3), 3);
	jetPositions.setUsage(DynamicDrawUsage);
	const jetColors: number[] = [], indices: number[] = [];
	for (let i = 0; i <= jetSteps; i++) for (let j = 0; j <= jetWidth; j++) {
		color.copy(ink).lerp(shine, Math.abs(j / jetWidth * 2 - 1) * .53 + random() * .23);
		jetColors.push(color.r, color.g, color.b);
		if (i === jetSteps || j === jetWidth) continue;
		const a = i * jetStride + j, b = a + jetStride;
		indices.push(a, b, b + 1, a, b + 1, a + 1);
	}
	jetGeometry.setAttribute('position', jetPositions);
	jetGeometry.setAttribute('color', new Float32BufferAttribute(jetColors, 3));
	jetGeometry.setIndex(indices);
	const jetMat = surfaceMaterial(0xffffff, .92); jetMat.vertexColors = true;
	const jet = new Mesh(jetGeometry, jetMat);
	jet.name = 'wetland-pump-water'; jet.frustumCulled = false; jet.renderOrder = 4; root.add(jet);

	const upstream = Math.min(255, Math.max(0, (spillAlong - (downstream > 0 ? sections[0]?.along ?? along : sections.at(-1)?.along ?? along)) * downstream - 35));
	const weed = Array.from({ length: Math.round(140 + runoff * .34) }, function (_, i) {
		const shore = i % 4 ? .51 + .47 * random() ** .57 : .88 * random();
		return { where: random(), fraction: .5 + (random() > .48 ? 1 : -1) * shore * .5,
			lean: random() * tau, scale: .44 + random() ** 1.3 * 1.04, phase: random() * tau, drift: random() * 1.65 };
	});
	const pose = new Object3D();
	const weeds = new InstancedMesh(weedShape(random), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false }), weed.length);
	weeds.instanceMatrix.setUsage(DynamicDrawUsage); weeds.frustumCulled = false;
	weeds.name = 'wetland-parted-floating-weed'; root.add(weeds);

	const pipeSpecks = Array.from({ length: 24 }, function () {
		return { p: random(), offset: random() * 2 - 1, rate: .8 + random() * .83, size: 1.1 + random() * 2 };
	});
	const sparkling = new InstancedMesh(new BoxGeometry(1, 1, 1), surfaceMaterial(0xb4cbb2, .72), pipeSpecks.length);
	sparkling.frustumCulled = false; sparkling.renderOrder = 5; root.add(sparkling);
	sparkling.instanceMatrix.setUsage(DynamicDrawUsage);

	const rippleSteps = 16;
	// The broken chevrons bend down the channel and spread with the fan.
	// One short indexed strip per crest lets it fade naturally at each end.
	const ripples = Array.from({ length: 6 }, function (_, i) {
		const strip = new BufferGeometry(), material = surfaceMaterial(0x9dbab1, .5);
		const verts = new Float32BufferAttribute(new Float32Array((rippleSteps + 1) * 2 * 3), 3);
		verts.setUsage(DynamicDrawUsage);
		const faces: number[] = [];
		for (let j = 0; j < rippleSteps * 2; j += 2) faces.push(j, j + 1, j + 2, j + 1, j + 3, j + 2);
		strip.setIndex(faces); strip.setAttribute('position', verts);
		const mesh = new Mesh(strip, material); mesh.frustumCulled = false; mesh.renderOrder = 2; root.add(mesh);
		return { offset: i / 6, material, verts };
	});
	const flecks = Array.from({ length: 76 }, function () {
		return { offset: random(), side: (random() - .5) * 1.9, rate: .8 + random() * .43,
			span: 3.2 + random() ** 2 * 16, width: .8 + random() * .9 };
	});
	const movingFoam = new InstancedMesh(new BoxGeometry(1, .1, 1), surfaceMaterial(0xc3cec0, .56), flecks.length);
	movingFoam.instanceMatrix.setUsage(DynamicDrawUsage);
	movingFoam.frustumCulled = false; movingFoam.renderOrder = 3; root.add(movingFoam);

	const update = function (seconds: number) {
		for (let i = 0; i <= jetSteps; i++) for (let j = 0; j <= jetWidth; j++) {
			jetPoint(q, i / jetSteps, j / jetWidth * 2 - 1, seconds);
			jetPositions.setXYZ(i * jetStride + j, q.x, q.y, q.z);
		}
		jetPositions.needsUpdate = true;
		for (const [i, leaf] of weed.entries()) {
			const span = upstream + runoff;
			const progress = wrap(leaf.where * span + (1 + leaf.drift) * seconds, span);
			const s = clamp(progress - upstream + Math.sin(leaf.phase + seconds * .6) * 1.15, -upstream, runoff);
			const a = spillAlong + downstream * s;
			const { low, high } = interpolateSection(sections, a);
			const direct = currentCenter(s, low, high), gap = currentWidth(s) * .81;
			const inset = Math.min(10, (high - low) * .23);
			const across = lerp(low + inset, high - inset, leaf.fraction);
			const eased = fade((s + 21) / 38) * fade((runoff - s) / 102);
			const pushed = across + Math.sign(across - direct) * Math.max(0, gap - Math.abs(across - direct)) * eased
				* (.94 + .06 * Math.sin(seconds * 1.37 + s * .021));
			const p = barrierPoint(channel, a, clamp(pushed, low + inset, high - inset));
			pose.position.set(p.x, groundHeight(terrain, p) + 1.1 + .35 * Math.sin(leaf.phase + seconds * 2), p.y);
			pose.scale.setScalar(leaf.scale * Math.min(1, (high - low) / 130) * fade(progress / 19) * fade((span - progress) / 28));
			pose.rotation.set(0, leaf.lean + Math.sin(seconds + leaf.phase) * .12, 0);
			pose.updateMatrix(); weeds.setMatrixAt(i, pose.matrix);
		}
		weeds.instanceMatrix.needsUpdate = true;
		for (const [i, p] of pipeSpecks.entries()) {
			const f = wrap(p.p + p.rate * seconds * 1.7, 1);
			jetPoint(q, f, p.offset, seconds);
			pose.position.set(q.x, q.y + Math.sin(f * Math.PI) * p.size, q.z);
			pose.scale.set(p.size * (1.1 + f), p.size, p.size * .52);
			pose.rotation.set(0, horizontal ? 1.75 : .32, Math.atan(-f));
			pose.updateMatrix(); sparkling.setMatrixAt(i, pose.matrix);
		}
		sparkling.instanceMatrix.needsUpdate = true;
		for (const { offset, material, verts } of ripples) {
			const p = wrap(offset + seconds * .21, 1), front = 11 + (runoff - 18) * p;
			material.opacity = Math.min(.68, (.81 - .66 * p) * fade(p * 20) * fade((1 - p) * 8));
			for (let i = 0; i <= rippleSteps; i++) {
				const u = (i / rippleSteps * 2 - 1) * (.65 + p * .26);
				for (let edge = 0; edge < 2; edge++) {
					const s = front - (.7 + p * 1.4) * 16 * u * u + edge * (1.3 + (1 - p) * 2.9) * (1 - Math.abs(u) * .92);
					const q = gentlySway(u, s);
					verts.setXYZ(i * 2 + edge, q.x, groundHeight(terrain, q) + .75 + (1 - p) * .9, q.y);
				}
			}
			verts.needsUpdate = true;
		}
		for (const [i, f] of flecks.entries()) {
			const t = wrap(f.offset + seconds * .29 * f.rate, 1);
			const s = 7 + t * (runoff - 21);
			const at = gentlySway(f.side + Math.sin(seconds * .77 + f.offset * 9) * .06, s), next = gentlySway(f.side, s + 5);
			pose.position.set(at.x, groundHeight(terrain, at) + 1.12, at.y);
			pose.rotation.set(0, Math.atan2(next.x - at.x, next.y - at.y), 0);
			const life = fade(t * 16) * fade((1 - t) * 5);
			pose.scale.set(f.width * life, 1, f.span * life * (1 - t * .42));
			pose.updateMatrix(); movingFoam.setMatrixAt(i, pose.matrix);
			movingFoam.setColorAt(i, color.setRGB(1 - t * .73, 1 - t * .53, 1 - t * .48));
		}
		movingFoam.instanceMatrix.needsUpdate = true;
		if (movingFoam.instanceColor) movingFoam.instanceColor.needsUpdate = true;
	};
	update(0);
	return { root, spill, look, update };
};

export const createWetlandLife = function (map: MissionMap): BiomeLife | undefined {
	const terrain = map.terrain;
	if (map.biome !== 'wetlands' || !terrain) return undefined;
	const sites = findWetlandOutflows(map);
	if (!sites.length) return undefined;
	const layer = createBiomeLifeLayer();
	const scenes = sites.map(function (site) {
		const seed = mixSeed(mixSeed(map.seed, Math.round(site.anchor.x)), Math.round(site.anchor.y));
		const pipe = dischargePipe(layer.staticArt, terrain, site);
		const water = waterMotion(terrain, site, pipe, randomSource(seed ^ 0x57415452));
		layer.liveArt.add(water.root);
		return { ...water, phase: randomSource(seed)() * 5, frame: -1 };
	});
	const update = function (time: number, observer: Point, inSight: (point: Point) => boolean) {
		const frame = Math.floor(time * 32);
		for (const scene of scenes) {
			const nearby = function (p: Point) { return Math.hypot(p.x - observer.x, p.y - observer.y) < 1450 && inSight(p); };
			scene.root.visible = nearby(scene.spill) || nearby(scene.look);
			if (!scene.root.visible || scene.frame === frame) continue;
			scene.frame = frame;
			scene.update(frame / 32 + scene.phase);
		}
	};
	update(0, map.drop, function () { return true; });
	return { ...layer, update };
};
