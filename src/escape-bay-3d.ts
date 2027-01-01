import { createShipParts } from './launch-ship-parts';
import { finishMiniature } from './painted-miniature';
import { BoxGeometry, CanvasTexture, CircleGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import type { MissionMap, MissionRuntime } from './campaign-types';
import { BAY_GATE_WIDTH, BAY_PARKING, BAY_START_PAD_EDGE, BAY_START_PAD_SIZE, rangeTargets } from './escape-bay';
import type { TerrainBakeSource } from './terrain-bake';

type BayGate = NonNullable<MissionMap['rigBay']>;

const makeBayKit = function () {
	const cube = new BoxGeometry(1, 1, 1);
	const steel = new MeshStandardMaterial({ color: '#415572', roughness: .86 });
	const dark = new MeshStandardMaterial({ color: '#202c40', roughness: .94 });
	const panel = new MeshStandardMaterial({ color: '#738398', roughness: .92 });
	const brass = new MeshStandardMaterial({ color: '#d49042', roughness: .88 });
	const lamp = new MeshBasicMaterial({ color: '#f6bb75' });
	const green = new MeshBasicMaterial({ color: '#8ff5db', toneMapped: false });
	const white = new MeshBasicMaterial({ color: '#d5e5e1' });
	const box = function (group: Group, material: MeshStandardMaterial | MeshBasicMaterial, x: number, y: number, z: number, width: number, height: number, depth: number) {
		const mesh = new Mesh(cube, material);
		mesh.position.set(x, y + height / 2, z); mesh.scale.set(width, height, depth);
		mesh.receiveShadow = true; mesh.castShadow = height >= 12; group.add(mesh);
		return mesh;
	};
	return { box, steel, dark, panel, brass, lamp, green, white, dispose: function () {
		cube.dispose();
		for (const material of [steel, dark, panel, brass, lamp, green, white]) material.dispose();
	} };
};

const buildGate = function (kit: ReturnType<typeof makeBayKit>, bay: BayGate) {
	const { box, steel, dark, brass, lamp, green } = kit;
	const root = new Group(); root.name = 'rig-bay-gate';
	root.position.set(bay.gate.x, 0, bay.gate.y); root.rotation.y = Math.PI / 2 - bay.heading;
	const half = BAY_GATE_WIDTH / 2;
	for (const side of [-1, 1]) {
		const x = side * (half + 13);
		box(root, dark, x, 0, 0, 26, 123, 28);
		box(root, brass, x, 0, 16, 13, 111, 5);
		for (const y of [26, 52, 78]) box(root, dark, x, y, 20, 14, 7, 4);
	}
	box(root, steel, 0, 108, 0, BAY_GATE_WIDTH + 52, 22, 32);
	box(root, dark, 0, 106, 18, BAY_GATE_WIDTH + 32, 6, 6);
	box(root, steel, 0, 0, 10, BAY_GATE_WIDTH, 1, 30);
	const shutter = new Group(); root.add(shutter);
	box(shutter, dark, 0, 0, 0, BAY_GATE_WIDTH, 108, 7);
	for (const y of [18, 37, 56, 75, 94]) box(shutter, steel, 0, y, 4, BAY_GATE_WIDTH - 4, 4, 3);
	const warning = box(root, lamp, 0, 115, 18, 56, 6, 4);
	const ready = box(root, green, 0, 115, 18, 56, 6, 4);
	const lane = new Group(); root.add(lane);
	for (const x of [-57, 57]) box(lane, green, x, 0.7, 40, 3, .3, 54);
	box(lane, green, 0, 0.7, 56, 115, .3, 3);
	const setOpen = function (open: boolean) {
		shutter.visible = warning.visible = !open;
		ready.visible = lane.visible = open;
	};
	setOpen(bay.kind === 'exterior');
	return { root, setOpen };
};

export const createEscapeBayExterior = function (bay: BayGate) {
	const kit = makeBayKit();
	const gate = buildGate(kit, bay);
	// Keep the shutter, signal and lane independent of the rigid outer shell.
	const shell = createShipParts('#415572', '#d49042');
	const { box, dark, trim, steel, recess, accent } = shell;
	dark.color.set('#202c40'); trim.color.set('#738398');
	const walls = shell.group(gate.root, 'bay-shell');
	box(walls, 'throat', dark, 0, 60, -48, 192, 120, 24);
	box(walls, 'lintel', dark, 0, 120, -42, 282, 12, 107);
	box(walls, 'roof', steel, 0, 128, -41, 291, 8, 112);
	for (const side of [-1, 1]) {
		const x = side * 118;
		box(walls, 'pylon', trim, x, 58, -41, 64, 116, 108);
		box(walls, 'shoe', steel, x, 9, -41, 68, 18, 111);
		box(walls, 'reveal', dark, side * 125, 74, 13, 36, 60, 5);
		for (const y of [55, 68, 81, 94]) box(walls, 'louver', steel, side * 125, y, 16, 30, 7, 5);
		for (const z of [-83, -42, 0]) box(walls, 'rib', steel, side * 150, 66, z, 7, 98, 10);
		box(walls, 'rail', accent, side * 150, 101, -41, 9, 6, 107);
		box(walls, 'fan-well', recess, side * 99, 132, -43, 50, 4, 73);
		for (const z of [-71, -57, -43, -29, -15]) box(walls, 'blade', trim, side * 99, 135, z, 45, 5, 7);
		box(walls, 'crown', trim, side * 30, 133, -41, 57, 4, 96);
		box(walls, 'stripe', accent, side * 30, 135, -5, 57, 2, 8);
	}
	shell.batch(walls);
	kit.box(gate.root, kit.steel, 0, 0, 42, 183, .35, 86);
	return { root: gate.root, dispose: function () { kit.dispose(); shell.dispose(); } };
};

const createPadLights = function (kit: ReturnType<typeof makeBayKit>, map: MissionMap) {
	const pad = new Group();
	pad.name = 'start-pad-lights'; pad.userData['nativeEffects'] = true;
	pad.position.set(map.drop.x, 0, map.drop.y); pad.visible = false;
	const edge = BAY_START_PAD_EDGE;
	for (const x of [-1, 1]) for (const y of [-1, 1]) {
		kit.box(pad, kit.green, x * (edge - 13), .6, y * edge, 28, .5, 4);
		kit.box(pad, kit.green, x * edge, .6, y * (edge - 13), 4, .5, 28);
	}
	return pad;
};

// The same lift, safety stripes and three firing positions survive the return to the yard.
export const createServiceLift = function (map: MissionMap) {
	const kit = makeBayKit();
	const { box, dark, steel, brass, panel, white } = kit;
	const root = new Group(); root.name = 'service-lift';
	root.position.set(map.drop.x, 0, map.drop.y);
	box(root, dark, 0, 0, 0, BAY_START_PAD_SIZE, .2, BAY_START_PAD_SIZE);
	for (const side of [-1, 1]) {
		box(root, steel, side * 30, .2, 0, 58, .25, 118);
		for (let x = -55; x <= 55; x += 11) box(root, brass, x, .2, side * 66, 6, .25, 10).rotation.y = .52;
		for (const z of [-39, 0, 39]) box(root, panel, side * 66, .2, z, 9, .25, 26);
		box(root, white, 102, .2, 12 * side, 30, .25, 5).rotation.y = side * .84;
	}
	for (const target of rangeTargets(map.drop)) {
		const x = target.x - map.drop.x, z = target.y - map.drop.y;
		box(root, dark, x, 0, z, 74, .24, 52);
		for (const side of [-1, 1]) {
			box(root, panel, x, .24, z + 19 * side, 68, .3, 4);
			box(root, brass, x + 33 * side, .24, z, 4, .3, 28);
		}
	}
	return { root, lights: createPadLights(kit, map), dispose: kit.dispose };
};

// The beams are moving scenery. They have no effect on guard detection or fog of war.
export const createPerimeterLights = function () {
	const kit = makeBayKit();
	const { box, dark, steel, brass, lamp } = kit;
	const root = new Group(); root.name = 'perimeter-towers';
	const lights = new Group(); lights.name = 'perimeter-searchlights'; lights.userData['nativeEffects'] = true;
	const shaft = new CylinderGeometry(3, 61, 104, 18, 1, true);
	const footprint = new CircleGeometry(61, 18);
	const haze = new MeshBasicMaterial({ color: '#ffe9bd', transparent: true, opacity: .12, depthWrite: false });
	const light = new MeshBasicMaterial({ color: '#fff4cf', transparent: true, opacity: .25, depthWrite: false });
	// Shear the cone so its footprint stays flush with the ground as it pans.
	const vertices = shaft.getAttribute('position');
	for (let i = 0; i < vertices.count; i++) vertices.setZ(i, vertices.getZ(i) + 210 * (52 - vertices.getY(i)) / 104);
	const towers = [
		{ x: 382, y: 144, side: 1 }, { x: 810, y: 853, side: -1 },
		{ x: 1720, y: 1130, side: 1 }, { x: 2330, y: 1990, side: -1 },
		{ x: 3230, y: 2260, side: 1 }, { x: 3710, y: 3030, side: -1 },
	].map(function ({ x, y, side }) {
		box(root, dark, x, 0, y, 26, 12, 26);
		box(root, steel, x, 12, y, 9, 86, 9);
		box(root, brass, x, 85, y, 12, 10, 12);
		box(root, dark, x, 98, y, 22, 14, 22);
		const sweep = new Group(); sweep.position.set(x, 0, y); lights.add(sweep);
		box(sweep, lamp, 0, 101, 12, 16, 8, 4);
		const beam = new Mesh(shaft, haze); beam.position.y = 53; sweep.add(beam);
		const pool = new Mesh(footprint, light); pool.rotation.x = -Math.PI / 2; pool.position.set(0, 1, 210); sweep.add(pool);
		return { sweep, angle: side === 1 ? -.64 : Math.PI - .64 };
	});
	return {
		root, lights,
		update: function (time: number) {
			for (const [i, { sweep, angle }] of towers.entries()) sweep.rotation.y = angle + Math.sin(time * .82 + i * 3) * .91;
		},
		dispose: function () { kit.dispose(); shaft.dispose(); footprint.dispose(); haze.dispose(); light.dispose(); },
	};
};

const paintBayFloor = function (map: MissionMap) {
	if (typeof document === 'undefined') return undefined;
	const canvas = document.createElement('canvas');
	canvas.width = 1536; canvas.height = Math.round(canvas.width * map.height / map.width);
	const ctx = canvas.getContext('2d');
	if (!ctx) return undefined;
	ctx.scale(canvas.width / map.width, canvas.height / map.height);
	ctx.fillStyle = '#262f41'; ctx.fillRect(0, 0, map.width, map.height);
	for (let y = 0; y < map.height; y += 70) for (let x = 0; x < map.width; x += 76) {
		ctx.fillStyle = (x + y) % 5 ? '#455165' : '#495669';
		ctx.fillRect(x + 1, y + 1, 74, 68);
		ctx.fillStyle = '#607084'; ctx.fillRect(x + 1, y + 1, 74, 1);
		ctx.fillStyle = '#303b4e';
		for (const dx of [5, 69]) for (const dy of [5, 63]) ctx.fillRect(x + dx, y + dy, 2, 2);
	}
	ctx.strokeStyle = '#a4875b'; ctx.lineWidth = 2;
	ctx.strokeRect(40, 42, map.width - 80, map.height - 82);
	const pad = function (x: number, y: number, width: number, height: number, label: string, color: string) {
		ctx.fillStyle = '#2c374b'; ctx.fillRect(x - width / 2, y - height / 2, width, height);
		ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.strokeRect(x - width / 2 + 4, y - height / 2 + 4, width - 8, height - 8);
		ctx.setLineDash([6, 5]); ctx.strokeRect(x - width / 2 + 10, y - height / 2 + 10, width - 20, height - 20); ctx.setLineDash([]);
		ctx.textAlign = 'center'; ctx.font = 'bold 13px monospace'; ctx.fillStyle = color; ctx.fillText(label, x, y + height / 2 + 17);
	};
	pad(map.drop.x, map.drop.y, BAY_START_PAD_SIZE, BAY_START_PAD_SIZE, '01 / START PAD', '#ffd384');
	for (const [index, point] of BAY_PARKING.entries()) pad(point.x, point.y, 80, 88, `PARK ${index + 1}`, '#9eb9c8');
	const x = map.extraction.x;
	ctx.strokeStyle = '#ae996b'; ctx.lineWidth = 3;
	for (const side of [-1, 1]) {
		ctx.beginPath(); ctx.moveTo(x + side * 60, 23); ctx.lineTo(x + side * 60, 163); ctx.stroke();
	}
	for (const y of [93, 118, 143]) {
		ctx.beginPath(); ctx.moveTo(x - 19, y + 8); ctx.lineTo(x, y); ctx.lineTo(x + 19, y + 8); ctx.stroke();
	}
	ctx.fillStyle = '#beae89'; ctx.font = 'bold 17px monospace'; ctx.textAlign = 'center'; ctx.fillText('BAY EXIT', x, 188);
	const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
	return texture;
};

export const createEscapeBayInterior = function (initial: MissionRuntime, bay: BayGate) {
	const { map } = initial;
	const root = new Group(); root.name = 'rig-bay-interior';
	const art = new Group(); root.add(art);
	const kit = makeBayKit();
	const { box, steel, dark, panel, brass, white } = kit;
	const texture = paintBayFloor(map);
	const surface = new MeshStandardMaterial({ color: texture ? '#ffffff' : '#4b5353', map: texture ?? null, roughness: .98 });
	const slab = new Mesh(new PlaneGeometry(map.width, map.height), surface);
	slab.position.set(map.width / 2, -.03, map.height / 2); slab.rotation.x = -Math.PI / 2;
	slab.receiveShadow = true; slab.userData['inkGround'] = true; art.add(slab);
	const gate = buildGate(kit, bay); root.add(gate.root);
	const padLights = createPadLights(kit, map); root.add(padLights);
	// Cut the near walls down to curbs to keep the feet and exit aisle visible.
	const addWall = function (alongX: boolean, center: number, length: number) {
		box(art, panel, alongX ? center : 9, 0, alongX ? 9 : center, alongX ? length : 18, 114, alongX ? 18 : length);
		box(art, steel, alongX ? center : 9, 114, alongX ? 9 : center, alongX ? length : 22, 10, alongX ? 22 : length);
		for (let p = center - length / 2 + 31; p < center + length / 2 - 18; p += 72) {
			box(art, dark, alongX ? p : 21, 0, alongX ? 21 : p, alongX ? 12 : 9, 113, alongX ? 9 : 12);
			box(art, white, alongX ? p + 18 : 19, 82, alongX ? 19 : p + 18, alongX ? 23 : 3, 3, alongX ? 3 : 23);
		}
	};
	addWall(false, map.height / 2, map.height);
	const leftWall = bay.gate.x - BAY_GATE_WIDTH / 2;
	const rightWall = bay.gate.x + BAY_GATE_WIDTH / 2;
	addWall(true, leftWall / 2, leftWall);
	addWall(true, (rightWall + map.width) / 2, map.width - rightWall);
	box(art, dark, map.width / 2, -13.3, map.height / 2, map.width, 13, map.height);
	box(art, steel, map.width - 5, 0, map.height / 2, 10, 8, map.height);
	box(art, steel, map.width / 2, 0, map.height - 5, map.width, 8, 10);
	box(art, brass, map.width - 12, 0, map.height / 2, 4, .6, map.height - 26);
	box(art, brass, map.width / 2, 0, map.height - 12, map.width - 26, .6, 4);
	finishMiniature(root, 'structure');
	const bakeSource: TerrainBakeSource = { art: [art], ground: slab };
	return {
		root, bakeSource, buildingCover: [], owner: initial,
		update: function (mission: MissionRuntime) {
			gate.setOpen(Boolean(mission.bayExitOpen)); padLights.visible = Boolean(mission.bayReturnToPad);
		},
		dispose: function () {
			root.removeFromParent(); root.clear();
			slab.geometry.dispose(); surface.dispose(); texture?.dispose(); kit.dispose();
		},
	};
};
