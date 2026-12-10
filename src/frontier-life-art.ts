import {
	BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, LatheGeometry,
	Mesh, MeshStandardMaterial, TorusGeometry, TubeGeometry, Vector2, Vector3, type Material,
} from 'three';
import type { FieldTerrain, TerrainObstacle } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { listeningPostHeadroom, waterVerge, type WaterMainSite } from './frontier-life-sites';

const up = new Vector3(0, 1, 0);
const tau = Math.PI * 2;
const paint = function (color: number) { return new MeshStandardMaterial({ color, roughness: .91, metalness: .10 }); };

export const stagePoint = function (origin: Point, right: number, near: number): Point {
	return { x: origin.x + (right + near) * Math.SQRT1_2, y: origin.y + (near - right) * Math.SQRT1_2 };
};

const fixture = function (root: Group) {
	let cube: BoxGeometry | undefined;
	let cylinder: CylinderGeometry | undefined;
	const dry = function (geometry: BufferGeometry, material: Material) {
		const mesh = new Mesh(geometry, material);
		mesh.castShadow = true;
		mesh.receiveShadow = true;
		root.add(mesh);
		return mesh;
	};
	const box = function (material: Material, x: number, y: number, z: number, w: number, h: number, d: number) {
		const mesh = dry(cube ??= new BoxGeometry(1, 1, 1), material);
		mesh.position.set(x, y, z);
		mesh.scale.set(w, h, d);
		return mesh;
	};
	const drum = function (material: Material, at: Vector3, axis: Vector3, radius: number, length: number) {
		const mesh = dry(cylinder ??= new CylinderGeometry(1, 1, 1, 10), material);
		mesh.position.copy(at);
		mesh.quaternion.setFromUnitVectors(up, axis);
		mesh.scale.set(radius, length, radius);
		return mesh;
	};
	const bar = function (material: Material, a: Vector3, b: Vector3, radius: number) {
		const axis = b.clone().sub(a);
		const length = axis.length();
		return drum(material, a.clone().lerp(b, .5), axis.normalize(), radius, length);
	};
	return { dry, box, drum, bar };
};

export const addWaterMain = function (root: Group, terrain: FieldTerrain, { at, side, span }: WaterMainSite) {
	const parts = new Group();
	parts.name = 'Meridian pressure water main';
	root.add(parts);
	const { dry, box, drum } = fixture(parts);
	const pigment = paint(0xae8963), stripe = paint(0x627b7c), collar = paint(0x685545);
	const saddle = paint(0x777061), concrete = paint(0x8a7b67), oldRed = paint(0x986447);
	const line = new CatmullRomCurve3(Array.from({ length: 73 }, function (_, i) {
		const along = (i / 72 - .5) * 654;
		const p = at(along * span, side * waterVerge(along));
		// Sink both ends and keep the flanges low enough for a rig to step over.
		const shoulderLift = Math.min(1, (327 - Math.abs(along)) / 20) * 11 - 9;
		return new Vector3(p.x, groundHeight(terrain, p) + shoulderLift, p.y);
	}));
	const pipe = dry(new TubeGeometry(line, 92, 8.9, 12), pigment);
	pipe.name = 'buried water line with exposed fittings';
	for (const t of [0, 1]) {
		const p = line.getPoint(t);
		const ground = groundHeight(terrain, { x: p.x, y: p.z });
		drum(concrete, p.setY(ground + 1.1), up, 15, 4);
	}
	for (const [i, t] of [.09, .215, .345, .45, .61, .725, .87, .925].entries()) {
		const p = line.getPointAt(t), axis = line.getTangentAt(t);
		drum(collar, p, axis, 10.8, 5.7);
		if (i % 2 === 0) {
			const ground = groundHeight(terrain, { x: p.x, y: p.z });
			box(concrete, p.x, ground + .1, p.z, 15, 4, 27).rotation.y = Math.atan2(-axis.z, axis.x);
			drum(saddle, p.clone().addScaledVector(axis, 6), axis, 9.5, 10);
		}
		if (i % 2 === 1) for (const offset of [9, 15]) {
			drum(stripe, p.clone().addScaledVector(axis, offset), axis, 9.3, offset === 9 ? 3.7 : 2.15);
		}
	}
	// The low handwheel and valve housing sit beside the line.
	const p = line.getPointAt(.552), axis = line.getTangentAt(.552);
	drum(collar, p, axis, 11, 16);
	const neck = p.clone().add(new Vector3(-axis.z * 9 * side, 2, axis.x * 9 * side));
	drum(saddle, neck, up, 4.7, 11);
	const wheel = dry(new TorusGeometry(7.6, 1.45, 5, 14).rotateX(-Math.PI / 2), oldRed);
	wheel.position.copy(neck).addScaledVector(up, 6);
	for (let i = 0; i < 3; i++) {
		const a = i * tau / 3;
		box(oldRed, wheel.position.x + Math.cos(a) * 3.5, wheel.position.y, wheel.position.z - Math.sin(a) * 3.5, 7, 1.3, 1.65).rotation.y = a;
	}
};

export const addSulfideSeam = function (root: Group, terrain: FieldTerrain, origin: Point) {
	const seam = new Group();
	seam.name = 'mineral seam at the fissure steam vent';
	seam.position.set(origin.x, groundHeight(terrain, origin), origin.y);
	root.add(seam);
	for (const [half, spread, lift, color] of [[19, 2.6, .35, 0x514946], [13, 2.1, .43, 0x82746a], [5, 1.3, .56, 0xaa957f]] as const) {
		const pigment = paint(color);
		pigment.side = DoubleSide;
		const xyz: number[] = [], index: number[] = [];
		for (let i = 0; i < 9; i++) {
			const t = i / 4 - 1, right = t * half, near = right * .13 + 1.9 * Math.sin(right * .16);
			for (const side of [-1, 1]) {
				const at = stagePoint(origin, right, near + (1 - t * t) * spread * side);
				xyz.push(at.x - origin.x, groundHeight(terrain, at) + lift - seam.position.y, at.y - origin.y);
			}
			if (i < 8) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
		}
		const shape = new BufferGeometry();
		shape.setAttribute('position', new Float32BufferAttribute(xyz, 3));
		shape.setIndex(index);
		shape.computeVertexNormals();
		const mesh = new Mesh(shape, pigment);
		mesh.receiveShadow = true;
		seam.add(mesh);
	}
};

export const addListeningPost = function (root: Group, terrain: FieldTerrain, shed: TerrainObstacle) {
	const roofHeight = groundHeight(terrain, shed) + shed.height * .99;
	const scale = Math.min(1, listeningPostHeadroom(shed) / 35);
	const mast = new Group();
	mast.name = 'Borealis directional listening dish';
	mast.position.set(shed.x + 7, roofHeight, shed.y - 8);
	mast.scale.setScalar(scale);
	root.add(mast);
	const { box, drum, bar } = fixture(mast);
	const steelBlue = paint(0x708995), paleGrey = paint(0xa9bbbc), paleDish = paint(0xd3dddb);
	const shadow = paint(0x435a68), copper = paint(0x896954), red = paint(0x995d56);
	box(shadow, 0, .85, 0, 23, 2.5, 24);
	const legs = [new Vector3(-8, 1, -7), new Vector3(8, 1, -7), new Vector3(0, 1, 8)];
	for (const [i, leg] of legs.entries()) {
		const next = legs[(i + 1) % legs.length] ?? leg;
		const tip = new Vector3(leg.x * .55, 10, leg.z * .55);
		const nextTip = new Vector3(next.x * .55, 10, next.z * .55);
		bar(steelBlue, leg, tip, 2.45);
		box(paleGrey, leg.x, 1.9, leg.z, 6, 2, 6);
		bar(steelBlue, leg, nextTip, 1.25);
		bar(paleGrey, tip, nextTip, 1.12);
	}
	drum(shadow, new Vector3(0, 10, 0), up, 5, 5);
	bar(paleGrey, new Vector3(-9, 2, 3), new Vector3(-12, 19, 3), 1.25);
	drum(red, new Vector3(-12, 19, 3), up, 1.7, 2.8);
	box(copper, -5, 6, 3, 10, 8, 8);
	const cableExit = new Vector3(-9, 1.3, 7);
	bar(shadow, new Vector3(-5, 8, 3), cableExit, 1.25);
	const roofCable = new Vector3(-18, 1.3, (shed.depth * .32 + 8) / scale);
	const eave = new Vector3(-18, 1.3, (shed.depth / 2 + 6) / scale);
	bar(shadow, cableExit, roofCable, 1.25);
	bar(shadow, roofCable, eave, 1.25);

	const bowl = new Group();
	bowl.name = 'open parabolic reflector and feed';
	bowl.position.set(3, 10.5, 0);
	bowl.quaternion.setFromUnitVectors(up, new Vector3(.45, .85, -.24).normalize());
	mast.add(bowl);
	const dish = fixture(bowl);
	const radius = 26;
	const depth = function (r: number) { return .0162 * r * r; };
	const profile = Array.from({ length: 10 }, function (_, i) {
		const r = radius * i / 9;
		return new Vector2(r, depth(r));
	});
	paleDish.side = DoubleSide;
	dish.dry(new LatheGeometry(profile, 28), paleDish);
	dish.dry(new TorusGeometry(radius, 1.35, 5, 28).rotateX(-Math.PI / 2), steelBlue).position.y = depth(radius);
	for (let i = 0; i < 6; i++) {
		const theta = i * tau / 6, x = Math.cos(theta), z = Math.sin(theta);
		const rim = new Vector3(x * 23.5, depth(23.5) + .6, z * 23.5);
		const mid = new Vector3(x * 16, depth(16) + .7, z * 16);
		dish.bar(paleGrey, mid, rim, .65);
		if (i % 2 === 0) dish.bar(steelBlue, rim, new Vector3(0, 22, 0), 1.05);
	}
	dish.drum(shadow, new Vector3(0, 22, 0), up, 3.75, 8);
};
