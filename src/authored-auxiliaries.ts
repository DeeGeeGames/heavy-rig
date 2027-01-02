import { Color, Group, Mesh, Uint8BufferAttribute, Vector3, type Object3D } from 'three';
import type { WeaponModelId } from './arsenal';
import type { ChassisId, FrameId } from './frames';
import { auxiliaryHardpoints, baseMountCount } from './hardpoints';
import { createLowPolyParts, type LowPolyParts, type Palette } from './low-poly-parts';
import { named, type CartridgeSocket } from './mech-cartridges';

// Match the packed body's plate swatches and +Z-forward bind positions.
// Mirrored mounts share their distance from the centerline.
type Location = readonly [lateral: number, height: number, forward: number, scale: number];
const fittings: Partial<Record<ChassisId, { finish: Palette; locations: Record<string, Location> }>> = {
	blackstep: {
		finish: { steel: '#7f8056', accent: '#dcb98b', trim: '#56514b', glass: '#ffbc42' },
		locations: { cheek: [.132, .708, .32, .01], deck: [.195, .92, -.133, .0095] },
	},
	bastion: {
		finish: { steel: '#66958b', accent: '#ddd4b7', trim: '#495560', glass: '#63baff' },
		locations: { inboard: [.101, .66, .084, .01] },
	},
	harrow: {
		finish: { steel: '#d4a258', accent: '#ddd0aa', trim: '#51606a', glass: '#45b3ad' },
		locations: { deck: [.165, .544, .096, .01] },
	},
	morrow: {
		finish: { steel: '#85885c', accent: '#dfb889', trim: '#56564f', glass: '#e7a338' },
		locations: { chin: [0, .438, .207, .007] },
	},
};

// Preserve the same primary/secondary paint mask as the packed cartridges.
// Gunmetal, recesses, barrel rings and lenses keep their factory finish.
const batchCartridge = function (parts: LowPolyParts, cartridge: Group) {
	parts.solid.name = 'Auxiliary plate colors';
	parts.batch(cartridge);
	const primary = parts.steel.color.getHex(), secondary = parts.accent.color.getHex();
	const color = new Color();
	for (const mesh of cartridge.children) {
		if (!(mesh instanceof Mesh) || mesh.material !== parts.solid) continue;
		const colors = mesh.geometry.getAttribute('color');
		const mask = new Uint8BufferAttribute(new Uint8Array(colors.count * 4), 4, true);
		for (let i = 0; i < colors.count; i++) {
			const swatch = color.fromBufferAttribute(colors, i).getHex();
			mask.setXYZW(i, swatch === primary ? .5 : swatch === secondary ? 1 : 0, 1, 0, 0);
		}
		mesh.geometry.setAttribute('_mech_paint', mask);
	}
};

// A single Rattler cartridge in the new recessed ports. The four bores
// share one firing origin on the front plane of the cluster.
const recessedGun = function (parts: LowPolyParts, group: Group) {
	parts.housing(group, 'receiver', [
		{ x: -4, y: 0, height: 3.7, width: 3.1 },
		{ x: 7, y: 0, height: 3.7, width: 3.1 },
		{ x: 9, y: 0, height: 2.9, width: 2.8 },
	], parts.trim);
	parts.cylinder(group, 'collar', 2.8, 1.4, parts.dark, 9.5, 0, 0, 'x');
	for (const y of [-1.15, 1.15]) for (const z of [-1.15, 1.15]) {
		parts.cylinder(group, 'barrel', 1.06, 4, parts.trim, 12, y, z, 'x');
		parts.aperture(group, 'bore', 13.9, y, z, .72, .34);
	}
	return 14.55;
};

const gun = function (parts: LowPolyParts, group: Group, model: WeaponModelId) {
	parts.housing(group, 'armored receiver', [
		{ x: -5, y: 0, height: 4.6, width: 4.8 },
		{ x: 3, y: 0, height: 4.6, width: 4.8 },
		{ x: 6, y: 0, height: 3.4, width: 3.6 },
	], parts.steel);
	parts.housing(group, 'mantlet', [
		{ x: 5.6, y: 0, height: 3.6, width: 3.8 },
		{ x: 7, y: 0, height: 3.3, width: 3.5 },
	], parts.accent);
	if (model === 'scattergun') {
		// Buckshot's broad, short choke fires its whole fan from one slot.
		parts.housing(group, 'choke', [
			{ x: 6.9, y: 0, height: 2.8, width: 3.1 },
			{ x: 11, y: 0, height: 2.8, width: 3.8 },
		], parts.trim);
		parts.housing(group, 'bore', [
			{ x: 10.9, y: 0, height: 1.8, width: 2.7 },
			{ x: 11.1, y: 0, height: 1.8, width: 2.7 },
		], parts.recess);
		return 11.1;
	}
	parts.cylinder(group, 'collar', 3, 2, parts.dark, 7.8, 0, 0, 'x');
	if (model === 'pulse-laser') {
		parts.cylinder(group, 'emitter', 2.6, 2.8, parts.trim, 10, 0, 0, 'x');
		parts.cylinder(group, 'lens', 1.8, .6, parts.glass, 11.4, 0, 0, 'x');
		return 11.7;
	}
	if (model !== 'machine-gun') throw new Error(`Unsupported auxiliary gun ${model}`);
	parts.cylinder(group, 'barrel', 1.45, 6, parts.trim, 11.6, 0, 0, 'x');
	parts.cylinder(group, 'sleeve', 2, 1.7, parts.piston, 14, 0, 0, 'x');
	parts.aperture(group, 'bore', 14.8, 0, 0, 1.2, .8);
	return 15.45;
};

const pod = function (parts: LowPolyParts, group: Group) {
	parts.housing(group, 'deck support', [
		{ x: -10, y: -5.8, height: 3.4, width: 6 },
		{ x: 9, y: -5.8, height: 3.4, width: 6 },
	], parts.trim);
	parts.housing(group, 'pod', [
		{ x: -15, y: 0, height: 4, width: 7 },
		{ x: -11, y: 0, height: 5.5, width: 9 },
		{ x: 14, y: 0, height: 5.5, width: 9 },
	], parts.steel);
	for (const x of [-8, -5, -2]) {
		parts.housing(group, 'vent', [
			{ x, y: 5.4, height: .5, width: 4.5 },
			{ x: x + 1.5, y: 5.4, height: .2, width: 4.5 },
		], parts.trim);
	}
	parts.housing(group, 'front lip', [
		{ x: 13, y: 0, height: 5.6, width: 9.1 },
		{ x: 16, y: 0, height: 5, width: 8.7 },
	], parts.accent);
	const tubes = [-3.85, 3.85];
	for (const offset of tubes) {
		parts.cylinder(group, 'tube', 3.45, 1.6, parts.trim, 16.7, 0, offset, 'x');
		parts.aperture(group, 'exit', 17.4, 0, offset, 2.55, .75);
	}
	return { reach: 18.05, tubes };
};

// One rigid template per weapon per chassis. The mirrored sockets and all
// variants share its geometry just as they share the original GLB meshes.
export const createAuxiliaryKit = function (chassis: ChassisId, base: Group) {
	const templates = new Map<WeaponModelId, { group: Group; reach: number; tubes: readonly number[]; dispose: () => void }>();
	const cartridge = function (model: WeaponModelId, palette: Palette) {
		const existing = templates.get(model);
		if (existing) return existing;
		const parts = createLowPolyParts(palette);
		const group = new Group(); group.name = model;
		const recessed = model === 'machine-gun' && chassis === 'bastion';
		const layout = model === 'stream-rockets' ? pod(parts, group)
			: { reach: recessed ? recessedGun(parts, group) : gun(parts, group, model), tubes: [] };
		batchCartridge(parts, group);
		const template = { group, ...layout, dispose: parts.dispose };
		templates.set(model, template);
		return template;
	};
	const fit = function (frame: FrameId, torso: Object3D) {
		return auxiliaryHardpoints(frame).map(function (mount, index): CartridgeSocket {
			const side = mount.id.startsWith('left-') ? 'left' : mount.id.startsWith('right-') ? 'right' : 'center';
			const sign = side === 'left' ? 1 : -1;
			const slot = baseMountCount(frame) + index;
			if (chassis === 'maul') {
				// Move a copy of the A inboard Rattler outboard of B's emitters.
				const socket = named(base, `rig_mount_${side}-inboard`).clone(true);
				socket.traverse(function (node) {
					node.name = node.name.replace('-inboard', '-shoulder');
					node.userData['name'] = node.name;
				});
				socket.userData['mountSlot'] = slot;
				socket.position.x = sign * .3;
				torso.add(socket);
				return { group: socket.name, muzzle: `muzzle_${mount.id}`, side, launcher: false };
			}
			const fitting = fittings[chassis];
			const location = fitting?.locations[mount.id.replace(/^(left|right)-/, '')];
			if (!fitting || !location) throw new Error(`Missing auxiliary socket for ${frame} ${mount.id}`);
			const [lateral, height, forward, scale] = location;
			const { group, reach, tubes } = cartridge(mount.model, fitting.finish);
			const socket = group.clone(true);
			socket.name = `rig_mount_${mount.id}`;
			socket.userData['mountSlot'] = slot;
			for (const part of socket.children) part.name = `${mount.id}-${part.name === 'cockpit-visor' ? 'lens' : 'receiver'}`;
			// The small parts use +X forward. Rotate their physical exits with them.
			socket.position.copy(torso.worldToLocal(new Vector3(sign * lateral, height, forward)));
			socket.rotation.y = -Math.PI / 2;
			socket.scale.setScalar(scale);
			torso.add(socket);
			const exit = function (name: string, lateral: number) {
				const anchor = new Group(); anchor.name = name;
				anchor.position.set(reach, 0, lateral);
				socket.add(anchor);
				return name;
			};
			const muzzle = exit(`muzzle_${mount.id}`, 0);
			const exits = tubes.map(function (offset, i) { return exit(`${muzzle}_tube_${i}`, offset); });
			return { group: socket.name, muzzle, side, launcher: tubes.length > 0, exits };
		});
	};
	return { fit, dispose: function () { for (const template of templates.values()) template.dispose(); } };
};
