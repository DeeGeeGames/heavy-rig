import { Group, type MeshStandardMaterial, type Object3D } from 'three';
import { getFrame, type FrameId } from './frames';
import { auxiliaryHardpoints, baseMountCount, getHardpoints } from './hardpoints';
import type { WeaponFamily } from './arsenal';
import type { LowPolyParts } from './low-poly-parts';
import type { EnemyKind } from './simulation';
import { auxiliaryFallbackMount, blackstepFallbackMount, fallbackIndexedExits, sidelifterFallbackMount, type SpatialPoint } from './weapon-rig';

const faceReach = { energy: 8.2, ballistic: 16.1, launcher: 15.3 };

// Armor sections describe actual slopes and clipped silhouettes. All positions
// are in chassis units; the production adapter owns scale and articulation.
export const buildLowPolyChassis = function (parts: LowPolyParts, turret: Group, frame: FrameId, kind?: EnemyKind, commander = false) {
	const chassis = getFrame(frame).chassisId;
	const familyAt = function (slot: number): WeaponFamily {
		const hardpoint = getHardpoints(frame)[slot];
		if (!hardpoint) throw new RangeError(`Missing model hardpoint ${frame}/${slot}`);
		return hardpoint.family;
	};
	const { housing, cylinder, aperture, group, steel, accent, dark, trim, recess, glass, armor } = parts;
	const hullPlate = armor(steel, 'hull'); const hullInlay = armor(accent, 'hull'); const hullTrim = armor(trim, 'hull');
	const slides: Group[] = []; const muzzles: Object3D[] = []; const pods: Object3D[] = []; const vents: Object3D[] = [];
	const shutters: { part: Group; y: number }[] = [];
	const anchor = function (parent: Group, name: string, x: number, y: number, z: number) {
		const value = group(parent, name); value.position.set(x, y, z); return value;
	};
	const launchTube = function (parent: Group, x: number, y: number, z: number, radius: number, rim: number) {
		aperture(parent, 'launch-tube', x, y, z, radius, rim);
		anchor(parent, 'launch-tube', x + 0.12, y, z);
	};
	const casting = function (parent: Group, name: string, x: number, y: number, z: number, length: number, height: number, width: number, material: MeshStandardMaterial) {
		return housing(parent, name, [
			{ x: x - length * 0.5, y, height: height * 0.32, width: width * 0.36 },
			{ x: x - length * 0.16, y: y + height * 0.04, height: height * 0.5, width: width * 0.5 },
			{ x: x + length * 0.5, y: y - height * 0.03, height: height * 0.37, width: width * 0.39 },
		], material, z);
	};
	const vent = function (x: number, y: number, z: number, count: number) {
		for (let index = 0; index < count; index++) housing(turret, 'cooling-louver', [
			{ x: x - 0.4, y: y + index * 4, height: 0.65, width: 4.5 },
			{ x: x + 0.7, y: y + index * 4 + 0.6, height: 0.65, width: 4.5 },
		], trim, z);
		vents.push(anchor(turret, 'cooling-vent', x - 0.7, y + (count - 1) * 4, z));
	};
	const gun = function (z: number, y: number, length: number, radius: number, center = 21, exits?: readonly SpatialPoint[]) {
		const width = exits ? Math.max(...exits.map(function (exit) { return Math.abs(exit.y); })) * 2 : 0;
		casting(turret, 'gun-cradle', center - length * 0.4, y, z, 24, radius * 4.3, radius * 4.7 + width, armor(steel, 'arm', z));
		const slide = group(turret, z < 0 ? 'left-gun-slide' : 'right-gun-slide');
		const sleeve = group(slide, 'recoil-sleeve'); slides.push(sleeve);
		const tip = center + length * 0.5 + 5;
		const barrel = function (tip: number, height: number, lateral: number) {
			cylinder(slide, 'octagonal-barrel', radius, length, dark, tip - length * 0.5 - 5, height, lateral, 'x');
			cylinder(sleeve, 'barrel-collar', radius * 1.36, 3.5, accent, tip - length * 0.82 - 5, height, lateral, 'x');
			housing(slide, 'muzzle-brake', [
				{ x: tip - 9.5, y: height, height: radius * 1.2, width: radius * 1.35 },
				{ x: tip - 7, y: height, height: radius * 1.65, width: radius * 1.65 },
				{ x: tip, y: height, height: radius * 1.45, width: radius * 1.45 },
			], trim, lateral);
			aperture(slide, 'gun-bore', tip + 0.05, height, lateral, radius * 0.92, 0.45);
		};
		const muzzle = anchor(slide, 'weapon-muzzle', tip + 0.7, y, z);
		if (exits) for (const exit of exits) {
			barrel(tip + exit.x, y + exit.elevation, z + exit.y);
			anchor(muzzle, 'indexed-muzzle', exit.x, exit.elevation, exit.y);
		} else barrel(tip, y, z);
		muzzles.push(muzzle);
		return slide;
	};
	const moduleFace = function (parent: Group, family: 'ballistic' | 'energy', x: number, y: number, z: number, width: number) {
		if (family === 'energy') {
			cylinder(parent, 'emitter-collar', width * 0.4, 8, dark, x + 1, y, z, 'x');
			for (const offset of [-2, 2, 6]) cylinder(parent, 'emitter-coil', width * 0.46, 1.6, accent, x + offset, y, z, 'x');
			cylinder(parent, 'emitter-face', width * 0.34, 1, recess, x + 7, y, z, 'x');
			cylinder(parent, 'emitter-lens', width * 0.25, 0.5, glass, x + 7.8, y, z, 'x');
			return anchor(parent, 'weapon-muzzle', x + faceReach.energy, y, z);
		}
		for (const offset of [-1, 0, 1]) {
			const lateral = z + offset * width * 0.29;
			cylinder(parent, 'array-barrel', width * 0.095, 19, dark, x + 6, y, lateral, 'x');
			cylinder(parent, 'array-collar', width * 0.135, 2, trim, x + 12, y, lateral, 'x');
			aperture(parent, 'array-bore', x + 15.6, y, lateral, width * 0.075, 0.35);
		}
		return anchor(parent, 'weapon-muzzle', x + faceReach.ballistic, y, z);
	};
	const energyGun = function (z: number, y: number, compact = false, center = 20) {
		const radius = compact ? 3.4 : 5;
		casting(turret, 'energy-cradle', center - 11, y, z, 25, radius * 3, radius * 3, armor(steel, 'arm', z));
		const slide = group(turret, z < 0 ? 'left-energy-slide' : 'right-energy-slide');
		const sleeve = group(slide, 'recoil-sleeve'); slides.push(sleeve);
		cylinder(sleeve, 'accelerator-body', radius, compact ? 25 : 37, dark, center, y, z, 'x');
		muzzles.push(moduleFace(slide, 'energy', center + (compact ? 10 : 16), y, z, radius * 2));
		return slide;
	};
	const compactLauncher = function (z: number, y: number, center = 14, exits?: readonly SpatialPoint[]) {
		const pod = group(turret, 'compact-launcher');
		casting(pod, 'compact-pod-casing', center, y, z, 29, exits ? 17 : 13, 17, armor(steel, 'arm', z));
		casting(pod, 'compact-pod-cap', center - 1, y + 7, z, 24, 2.2, 14, armor(accent, 'arm', z));
		const front = center + 14.6;
		const muzzle = anchor(pod, 'weapon-muzzle', center + faceReach.launcher, y, z);
		for (const exit of exits ?? [-3.7, 3.7].map(function (y) { return { x: 0, y, elevation: 0 }; })) {
			launchTube(pod, front + exit.x, y + exit.elevation, z + exit.y, 2.5, 0.65);
			anchor(muzzle, 'rocket-tube', exit.x, exit.elevation, exit.y);
		}
		const shutter = group(pod, 'compact-shutter');
		casting(shutter, 'shutter-armor', center + 14.6, y + 8, z, 2, 2, 12, armor(accent, 'arm', z));
		shutters.push({ part: shutter, y: 0 });
		muzzles.push(muzzle);
		return pod;
	};
	const rack = function (z: number, bottom: number, width: number, rows: number, x = -12, family: WeaponFamily = 'launcher', exits?: readonly SpatialPoint[]) {
		const pod = group(turret, 'salvo-pod');
		const y = bottom + rows * 4 + 5;
		housing(pod, 'salvo-casing', [
			{ x: x - 17, y: y - 1, height: rows * 4 + 2, width: width * 0.38 },
			{ x: x - 7, y: y + 1, height: rows * 4 + 6, width: width * 0.58 },
			{ x: x + 15, y, height: rows * 4 + 4, width: width * 0.53 },
		], armor(steel, 'arm', z), z);
		housing(pod, 'salvo-cap', [
			{ x: x - 13, y: bottom + rows * 8 + 10.5, height: 1.3, width: width * 0.4 },
			{ x: x - 5, y: bottom + rows * 8 + 12.6, height: 1.5, width: width * 0.55 },
			{ x: x + 14, y: bottom + rows * 8 + 9.5, height: 1.2, width: width * 0.47 },
		], armor(accent, 'arm', z), z);
		// Keep neighboring lips physically separate on the narrow gauntlet rack.
		const tubeRadius = Math.min(2.3, width / 6.8 - 0.85);
		if (family === 'launcher') {
			const muzzle = anchor(pod, 'weapon-muzzle', x + 15.8, bottom + 7, z);
			const cells = exits ?? [-1, 0, 1].flatMap(function (column) {
				return Array.from({ length: rows }, function (_, row) { return { x: 0, y: column * width / 3.4, elevation: row * 8 }; });
			});
			for (const exit of cells) {
				launchTube(pod, x + 15.05 + exit.x, bottom + 7 + exit.elevation, z + exit.y, tubeRadius, 0.7);
				anchor(muzzle, 'rocket-tube', exit.x, exit.elevation, exit.y);
			}
			muzzles.push(muzzle);
		} else muzzles.push(moduleFace(pod, family, x + 15, y, z, width));
		const shutter = group(pod, 'salvo-shutter');
		casting(shutter, 'shutter-armor', x + 16.5, bottom + rows * 8 + 10, z, 2, 3, width * 0.8, armor(accent, 'arm', z));
		shutters.push({ part: shutter, y: 0 });
		return pod;
	};
	const cockpit = function (x: number, bottom: number, width: number, length: number, height: number) {
		housing(turret, 'cockpit-shell', [
			{ x: x - length * 0.5, y: bottom + height * 0.47, height: height * 0.34, width: width * 0.35 },
			{ x: x - length * 0.17, y: bottom + height * 0.55, height: height * 0.5, width: width * 0.52 },
			{ x: x + length * 0.5, y: bottom + height * 0.33, height: height * 0.33, width: width * 0.4 },
		], hullPlate);
		const front = x + length * 0.5;
		housing(turret, 'visor-socket', [{ x: front - 2, y: bottom + height * 0.46, height: 3, width: width * 0.42 }, { x: front + 0.8, y: bottom + height * 0.43, height: 2.5, width: width * 0.37 }], recess);
		housing(turret, 'cockpit-visor', [{ x: front + 0.95, y: bottom + height * 0.45, height: 1.3, width: width * 0.31 }, { x: front + 1.45, y: bottom + height * 0.43, height: 1.15, width: width * 0.3 }], glass);
		housing(turret, 'canopy-brow', [
			{ x: x - length * 0.3, y: bottom + height + 1.6, height: 1.3, width: width * 0.38 },
			{ x: x + length * 0.08, y: bottom + height + 2, height: 1.5, width: width * 0.5 },
			{ x: front + 0.25, y: bottom + height * 0.72, height: 1.3, width: width * 0.42 },
		], hullTrim);
	};
	const aerial = function (x: number, y: number, z: number, length: number) {
		cylinder(turret, 'antenna-base', 1.7, 3, dark, x, y, z);
		cylinder(turret, 'antenna', 0.65, length, dark, x, y + length * 0.5 + 1.5, z);
		cylinder(turret, 'antenna-tip', 1.1, 1.5, trim, x, y + length + 2, z);
	};

	if (kind || chassis === 'warden') {
		// The approved Rivet study is the common line-frame language. Hostile
		// variants change hardware as well as palette and presentation scale.
		housing(turret, 'torso-shell', [
			{ x: -29, y: 63, height: 10, width: 17 }, { x: -12, y: 65, height: 14, width: 23 },
			{ x: 15, y: 63, height: 12, width: 21 }, { x: 35, y: 59.5, height: 7, width: 14 },
		], hullPlate);
		if (kind) {
			// The raised crew hatch sits above the sloping brow. Leave the
			// centreline clear for the siege frame's traversing upper gun.
			housing(turret, 'canopy-bedding', [
				{ x: -22, y: 76, height: 3.7, width: 16 }, { x: 4, y: 77, height: 4, width: 19 },
				{ x: 32, y: 71.8, height: 1.5, width: 16 },
			], dark);
			housing(turret, 'canopy-brow', [
				{ x: -14, y: 80, height: 2.2, width: 15 }, { x: 5, y: 79.6, height: 3.3, width: 18 },
				{ x: 33.4, y: 72.9, height: 1.7, width: 15.7 },
			], hullTrim);
			housing(turret, 'hatch-seal', [
				{ x: -15, y: 81, height: 2, width: 10 }, { x: 7, y: 82, height: 2, width: 11 },
				{ x: 16, y: 79.3, height: 1.25, width: 8 },
			], recess);
			casting(turret, 'hatch', -3, 84, 0, 21, 3.8, 18, hullPlate);
			cylinder(turret, 'hatch-hinge', 1.5, 13, dark, -13, 84, 0, 'z');
			cylinder(turret, 'intake-louver', .55, 17.6, dark, 35.8, 58.4, 0, 'z');
			casting(turret, 'jaw', 32.7, 54.3, 0, 8, 5, 24, hullInlay);
			casting(turret, 'reactor-cowl', -28, 74, 0, 18, 6, 29, hullPlate);
		} else {
			housing(turret, 'canopy-brow', [{ x: -19, y: 78.3, height: 2.5, width: 16 }, { x: 7, y: 78.5, height: 3, width: 20 }, { x: 31.8, y: 72.7, height: 2, width: 16.2 }], hullTrim);
		}
		housing(turret, 'visor-socket', [{ x: 27, y: 70, height: 3.8, width: 16 }, { x: 33, y: 69.2, height: 2.7, width: 14.5 }], recess);
		housing(turret, 'cockpit-visor', [{ x: 33.15, y: 69.8, height: 1.25, width: 12.5 }, { x: 33.7, y: 69.65, height: 1.15, width: 12.4 }], glass);
		housing(turret, 'chin-intake', [{ x: 33.9, y: 58.4, height: 2.3, width: 9.8 }, { x: 35.6, y: 58.4, height: 2, width: 9.3 }], recess);
		housing(turret, 'reactor-pack', [{ x: -37, y: 63, height: 9, width: 13 }, { x: -25, y: 64, height: 12, width: 17 }], dark);
		for (const side of [-1, 1]) {
			housing(turret, 'cheek-inlay', [{ x: 8, y: 65.7, height: 1.3, width: 1 }, { x: 23, y: 63.8, height: 1.2, width: 1 }], hullInlay, side * 21);
			vent(-37.3, 57, side * 7, 4);
			const z = side * 34;
			if (kind) {
				// Tie both the gun cradle and shoulder load into the torso.
				cylinder(turret, 'shoulder-axle', 7.1, 19, dark, -7, 65, side * 24, 'z');
				housing(turret, 'gun-yoke', [
					{ x: -14, y: 65, height: 7, width: 5.4 }, { x: -4, y: 63, height: 10, width: 7 },
					{ x: 6, y: 59, height: 5, width: 5 },
				], dark, z);
				cylinder(turret, 'trunnion', 5.6, 4.8, hullPlate, -6, 64.5, side * 40.5, 'z');
				cylinder(turret, 'trunnion-lock', 3.3, 1.1, trim, -6, 64.5, side * 43, 'z');
				housing(turret, 'cheek-guard', [
					{ x: 4, y: 70, height: 5, width: 3.3 }, { x: 19, y: 68, height: 5.7, width: 4 },
					{ x: 29, y: 65, height: 3, width: 2.6 },
				], hullPlate, side * 19);
			}
			if (kind === 'scout') {
				casting(turret, 'sensor-shoulder', -12, 74, z, 25, 11, 16, armor(accent, 'shoulder', z));
				cylinder(turret, 'sensor-stalk', 1, 15, dark, -16, 86, z);
				cylinder(turret, 'scanner-ring', 5, 3, dark, -16, 80, z);
				casting(turret, 'scanner-hood', -14, 93, z, 13, 7, 10, hullTrim);
				cylinder(turret, 'sensor-socket', 3.2, 3.8, recess, -8, 93, z, 'x');
				cylinder(turret, 'sensor-lens', 2.2, .8, glass, -6.1, 93, z, 'x');
			} else {
				housing(turret, 'pod-support', [{ x: -23, y: 66, height: 7, width: 6 }, { x: -7, y: 71, height: 10, width: 7 }], dark, z);
				const pod = group(turret, 'shoulder-pod');
				housing(pod, 'missile-pod', [{ x: -29, y: 82, height: 8, width: 10 }, { x: -19, y: 83, height: 12, width: 13 }, { x: 2, y: 82.5, height: 10.5, width: 12 }], armor(accent, 'shoulder', z), z);
				housing(pod, 'pod-cap', [{ x: -27, y: 92.3, height: 1.4, width: 8 }, { x: -16, y: 95.6, height: 1.5, width: 11 }, { x: 1, y: 93.8, height: 1.2, width: 10.5 }], armor(trim, 'shoulder', z), z);
				if (kind) {
					casting(pod, 'reload-door', -15, 96.4, z, 14, 3.3, 15, dark);
					casting(pod, 'reload-panel', -15.6, 97.6, z, 11, 2.3, 11.5, hullPlate);
					housing(pod, 'blast-plate', [{ x: -30, y: 82, height: 7, width: 9 }, { x: -28.5, y: 82, height: 8, width: 9.5 }], dark, z);
					for (const y of [78, 82, 86]) cylinder(pod, 'shroud-slot', 1.1, 13, recess, -13, y, side * 46.5, 'x');
				}
				if (kind || familyAt(side < 0 ? 2 : 3) === 'launcher') {
					for (const row of [-1, 1]) for (const column of [-1, 0, 1]) launchTube(pod, 2.05, 82.5 + row * 4.3, z + column * 7.1, 2.5, 0.75);
					const muzzle = anchor(pod, 'weapon-muzzle', 2.8, 78.2, z);
					for (const row of [0, 1]) for (const column of [-1, 0, 1]) anchor(muzzle, 'rocket-tube', 0, row * 8.6, column * 7.1);
					const shutter = group(pod, 'pod-shutter');
					casting(shutter, 'pod-shutter-armor', 2, 94, z, 2, 2, 18, armor(trim, 'shoulder', z));
					shutters.push({ part: shutter, y: 0 });
					pods.push(muzzle);
				} else {
					const emitter = group(pod, 'shoulder-energy-slide');
					const sleeve = group(emitter, 'recoil-sleeve'); slides.push(sleeve);
					cylinder(sleeve, 'emitter-recoil-collar', 8, 3, accent, 2, 82.5, z, 'x');
					pods.push(moduleFace(emitter, 'energy', 2, 82.5, z, 19));
				}
			}
			gun(z, 55.5, kind === 'siege' ? 48 : kind === 'scout' ? 20 : 31, 3.3);
			casting(turret, 'gun-mantlet', 6, 55.7, z, 6, 12.8, 14.8, armor(trim, 'arm', z));
		}
		aerial(-20, 80, -16, kind === 'scout' ? 26 : 19);
		if (kind === 'siege' || commander) {
			casting(turret, 'dorsal-artillery-cradle', -18, 90, 0, 34, 23, 26, dark);
			gun(0, commander ? 102 : 101, commander ? 49 : 62, commander ? 5.4 : 4.5, 3);
			for (const side of [-1, 1]) {
				housing(turret, 'siege-shoulder-shield', [{ x: 1, y: 60, height: 15, width: 4 }, { x: 13, y: 60, height: 22, width: 6 }, { x: 23, y: 56, height: 13, width: 4 }], armor(steel, 'shoulder', side), side * 49);
				cylinder(turret, 'shield-bearing', 5.8, 10, dark, 10, 58, side * 43, 'z');
				cylinder(turret, 'shield-boss', 6.8, 3.6, dark, 10, 58, side * 54, 'z');
				cylinder(turret, 'shield-pin', 4.3, 1.6, accent, 10, 58, side * 56, 'z');
				casting(turret, 'shield-inlay', 23.3, 58, side * 49, 1.8, 20, 6, armor(accent, 'shoulder', side));
			}
		}
		if (commander) {
			for (const side of [-1, 1]) {
				housing(turret, 'command-crown', [{ x: -28, y: 86, height: 9, width: 3 }, { x: -11, y: 90, height: 13, width: 5 }, { x: 8, y: 86, height: 7, width: 3.5 }], armor(trim, 'shoulder', side), side * 49);
				aerial(-24, 94, side * 24, side < 0 ? 25 : 19);
			}
		}
	} else if (chassis === 'kestrel') {
		// Narrow beak and a raised counterweight tail over the avian legs.
		casting(turret, 'keel', -6, 59, 0, 30, 13, 21, dark);
		cockpit(12, 65, 22, 45, 12);
		housing(turret, 'beak-prow', [{ x: 14, y: 64, height: 5, width: 10 }, { x: 31, y: 62, height: 4.5, width: 8 }, { x: 45, y: 60, height: 1.7, width: 4 }], hullPlate);
		housing(turret, 'beak-inlay', [{ x: 32, y: 64.3, height: 1.1, width: 6 }, { x: 44, y: 61.9, height: 0.8, width: 3.5 }], hullInlay);
		housing(turret, 'counterweight-tail', [{ x: -39, y: 71, height: 3, width: 4 }, { x: -23, y: 68, height: 7, width: 8 }, { x: -8, y: 65, height: 5, width: 8 }], hullPlate);
		for (const side of [-1, 1]) {
			const family = familyAt(side < 0 ? 0 : 1);
			if (family === 'ballistic') gun(side * 20, 59, 25, 2, 19);
			else if (family === 'energy') energyGun(side * 20, 59, true, 19);
			else compactLauncher(side * 20, 59, 19);
			casting(turret, 'wing-root', -9, 69, side * 14, 18, 9, 5, armor(accent, 'shoulder', side));
			housing(turret, 'tail-fin', [{ x: -39, y: 73, height: 2, width: 1 }, { x: -28, y: 80, height: 7, width: 1.5 }, { x: -17, y: 72, height: 2, width: 1 }], armor(steel, 'shoulder', side), side * 9);
			vent(-35.5, 64, side * 5, 2);
		}
	} else if (chassis === 'maul') {
		// Separate head, broad chest, and hanging gauntlets retain the brawler's
		// humanoid mass without reproducing the Rivet's shoulder missile towers.
		casting(turret, 'abdomen', -3, 66, 0, 24, 18, 27, dark);
		housing(turret, 'breacher-chest', [{ x: -22, y: 82, height: 8, width: 17 }, { x: -4, y: 84, height: 13, width: 24 }, { x: 18, y: 81, height: 8, width: 19 }], hullPlate);
		for (const side of [-1, 1]) {
			housing(turret, 'breastplate', [{ x: 9, y: 85, height: 8, width: 8 }, { x: 19.4, y: 84, height: 5, width: 7 }], hullPlate, side * 11);
			casting(turret, 'breast-inlay', 20, 85, side * 11, 1, 3, 10, hullInlay);
			housing(turret, 'pauldron', [{ x: -20, y: 91, height: 5, width: 7 }, { x: -4, y: 94, height: 10, width: 12 }, { x: 13, y: 89, height: 5, width: 9 }], armor(steel, 'shoulder', side), side * 34);
			housing(turret, 'pauldron-cap', [{ x: -16, y: 100, height: 1.5, width: 7 }, { x: -3, y: 104.8, height: 1.7, width: 11 }, { x: 10, y: 96, height: 1.4, width: 8 }], armor(trim, 'shoulder', side), side * 34);
			cylinder(turret, 'shoulder-bearing', 6.5, 12, dark, -3, 87, side * 33, 'z');
			casting(turret, 'upper-arm', -2, 75, side * 39, 17, 25, 13, dark);
			casting(turret, 'arm-armor', 2, 76, side * 42, 18, 17, 11, armor(steel, 'arm', side));
			cylinder(turret, 'elbow-bearing', 5, 16, dark, 3, 62, side * 41, 'z');
			rack(side * 41, 39, 19, 2, 10, familyAt(side < 0 ? 0 : 1));
			housing(turret, 'gauntlet-shield', [{ x: -2, y: 52, height: 8, width: 2 }, { x: 11, y: 54, height: 13, width: 3.5 }, { x: 25, y: 50, height: 9, width: 2 }], armor(steel, 'arm', side), side * 55);
			casting(turret, 'rear-reactor', -24, 81, side * 14, 15, 26, 14, dark);
			vent(-32.2, 73, side * 14, 4);
		}
		// Recess the secondary cartridges inside the shoulders, below their caps.
		for (const side of [-1, 1]) {
			const family = familyAt(side < 0 ? 2 : 3);
			const z = side * 22;
			casting(turret, 'inboard-socket', 6, 91, z, 18, 12, 11, dark);
			if (family === 'ballistic') gun(z, 91, 16, 1.5, 10);
			else if (family === 'energy') energyGun(z, 91, true, 1);
			else compactLauncher(z, 91, 0);
		}
		cylinder(turret, 'neck-bearing', 6, 6, dark, -2, 97, 0);
		cockpit(0, 101, 19, 22, 13);
		housing(turret, 'jaw-guard', [{ x: 8, y: 102, height: 2, width: 10 }, { x: 14, y: 102, height: 2, width: 8 }], hullInlay);
	} else if (chassis === 'longbow') {
		// A narrow torso and one long accelerator arm, balanced by the cooling
		// pack and compact offhand rather than a matching second cannon.
		casting(turret, 'abdomen', -3, 78, 0, 20, 18, 20, dark);
		housing(turret, 'precision-chest', [{ x: -16, y: 97, height: 9, width: 10 }, { x: -2, y: 98, height: 14, width: 15 }, { x: 14, y: 96, height: 9, width: 11 }], steel);
		casting(turret, 'sternum-inlay', 14.5, 98, 0, 1.6, 3, 14, accent);
		cylinder(turret, 'neck-bearing', 4.5, 5, dark, -2, 112, 0);
		cockpit(0, 114, 16, 20, 13);
		aerial(-9, 129, -4, 7);
		casting(turret, 'rangefinder', -7, 138, -4, 12, 3, 4, glass);
		for (const side of [-1, 1]) {
			housing(turret, 'precision-pauldron', [{ x: -15, y: 102, height: 4, width: 5 }, { x: -4, y: 105, height: 8, width: 8 }, { x: 8, y: 101, height: 4, width: 6 }], steel, side * 23);
			cylinder(turret, 'shoulder-bearing', 4.5, 9, dark, -3, 100, side * 23, 'z');
			casting(turret, 'hanging-arm', -1, 87, side * 26, 12, 24, 10, dark);
			casting(turret, 'arm-armor', 3, 87, side * 27, 10, 17, 12, steel);
			cylinder(turret, 'elbow-bearing', 4.2, 12, dark, 3, 75, side * 26, 'z');
		}
		const accelerator = gun(-27, 72, 81, 3.5, 25);
		if (familyAt(0) === 'energy') for (const x of [4, 15, 26, 37]) cylinder(accelerator, 'accelerator-coil', 5.5, 3.2, accent, x, 72, -27, 'x');
		if (getHardpoints(frame).length === 1) {
			casting(turret, 'offhand-gauntlet', 5, 66, 27, 18, 22, 15, steel);
			casting(turret, 'offhand-palm', 9, 58, 27, 14, 6, 11, dark);
		} else {
			casting(turret, 'auxiliary-brace', -2, 74, 27, 22, 13, 17, dark);
			if (familyAt(1) === 'energy') energyGun(27, 65, true, 13);
			else compactLauncher(27, 65, 13);
		}
		housing(turret, 'cooling-pack', [{ x: -33, y: 99, height: 11, width: 6 }, { x: -23, y: 100, height: 17, width: 10 }, { x: -13, y: 100, height: 12, width: 7 }], dark, 15);
		for (const z of [9, 15, 21]) housing(turret, 'radiator-fin', [{ x: -35, y: 100, height: 12, width: 0.8 }, { x: -23, y: 101, height: 16, width: 0.8 }, { x: -12, y: 101, height: 11, width: 0.8 }], trim, z);
		casting(turret, 'radiator-cap', -23, 117.8, 15, 23, 3, 18, accent);
		vent(-16, 91, -6, 4);
	} else if (chassis === 'morrow') {
		// The low bridge remains visibly below the twin outboard silos, leaving
		// open space above its center instead of a humanoid head or arms.
		housing(turret, 'carrier-keel', [{ x: -30, y: 50, height: 4, width: 15 }, { x: -10, y: 50, height: 7, width: 23 }, { x: 16, y: 49, height: 5, width: 16 }], dark);
		cockpit(16, 51, 26, 36, 15);
		housing(turret, 'bridge-chin', [{ x: 24, y: 48, height: 3, width: 13 }, { x: 36, y: 48, height: 2, width: 9 }], accent);
		for (const side of [-1, 1]) {
			casting(turret, 'silo-bearing', -15, 60, side * 25, 25, 18, 15, steel);
			const slot = side < 0 ? 0 : 1;
			const exits = fallbackIndexedExits(frame, slot);
			rack(side * 36, 66, 22, !exits ? 4 : frame === 'morrow-pursuer' ? 1 : 2, -17, familyAt(slot), exits);
			casting(turret, 'silo-counterweight', -32, 62, side * 36, 14, 15, 27, dark);
			housing(turret, 'silo-brace', [{ x: -33, y: 58, height: 4, width: 4 }, { x: -25, y: 65, height: 13, width: 5 }, { x: -20, y: 59, height: 4, width: 3 }], steel, side * 28);
			housing(turret, 'silo-rear-armor', [{ x: -40, y: 84, height: 9, width: 6 }, { x: -35, y: 84, height: 15, width: 9 }, { x: -31, y: 84, height: 11, width: 7 }], trim, side * 36);
			casting(turret, 'silo-side-armor', -18, 85, side * 51, 22, 21, 4, steel);
			vent(-29, 49, side * 12, 3);
		}
		aerial(-30, 102, -47, 15);
	} else if (chassis === 'bastion' || chassis === 'harrow' || chassis === 'specter') {
		// Lightweight equipment-matched fallback while the authored family is unavailable.
		const light = chassis === 'specter'; const mortar = chassis === 'harrow';
		const width = light ? 14 : 27;
		const rise = light ? 12 : 0; // Keep the Specter chest and visor above the taller hip joints.
		casting(turret, 'waist-bearing', 0, 55 + rise, 0, 22, 21, width, dark);
		housing(turret, 'chest-armor', [{ x: -25, y: 74 + rise, height: 8, width: width * .78 }, { x: -5, y: 75 + rise, height: light ? 11 : 15, width }, { x: light ? 22.5 : 21, y: 69 + rise, height: 8, width: width * .8 }], hullPlate);
		cockpit(light ? 16 : mortar ? 15 : 2, (mortar ? 65 : 76) + rise, light ? 17 : 23, light ? 19 : 26, 12);
		if (light) casting(turret, 'sensor-window', -8, 92 + rise, 0, 9, 9, 19, hullInlay);
		for (const [slot, hardpoint] of getHardpoints(frame).slice(0, baseMountCount(frame)).entries()) {
			const dorsal = mortar && slot === 0;
			const z = dorsal ? 0 : (slot === 0 ? -1 : 1) * (light ? 19 : 29);
			const y = dorsal ? 91 : 65;
			const exits = fallbackIndexedExits(frame, slot);
			casting(turret, 'cartridge-support', -3, y, z, 19, 12, 17, hullPlate);
			if (hardpoint.family === 'energy') energyGun(z, y, true, 18);
			else if (hardpoint.family === 'launcher') compactLauncher(z, y, 10, exits);
			else if (dorsal) gun(z, y, 54, exits ? 3.35 : 7.2, 14, exits);
			else gun(z, y, 30, 2.7, 14);
		}
	} else if (chassis === 'sidelifter') {
		housing(turret, 'tapered-hull', [
			{ x: -25, y: 84, height: 9, width: 16 }, { x: -12, y: 85, height: 14, width: 22 },
			{ x: 16, y: 81, height: 11, width: 18 }, { x: 34, y: 77, height: 7, width: 12 },
		], hullPlate);
		casting(turret, 'chin', 31, 74, 0, 12, 8, 17, hullTrim);
		casting(turret, 'cab-base', -8, 90, 15, 41, 18, 24, hullTrim);
		housing(turret, 'rear-cab', [
			{ x: -30, y: 101, height: 7, width: 10 }, { x: -18, y: 102, height: 11, width: 12 },
			{ x: 4, y: 102, height: 9, width: 11 }, { x: 13, y: 97, height: 3, width: 9 },
		], hullTrim, 15);
		for (const z of [9, 15, 21]) housing(turret, 'raked-windscreen', [
			{ x: 3, y: 106, height: 4.5, width: 2.7 }, { x: 13.6, y: 101.5, height: 1.5, width: 2.7 },
		], glass, z);
		casting(turret, 'cab-roof', -9, 113, 15, 32, 5, 23, hullTrim);
		casting(turret, 'rack-bracket', -8, 87, 27, 24, 10, 21, dark);
		casting(turret, 'roof-cradle', 3, 91, -16, 45, 16, 22, hullPlate);
		casting(turret, 'roof-rail', 10, 97, -16, 29, 8, 15, dark);
		vent(-26, 80, -7, 3);
		for (const slot of [0, 1, 2, 3]) {
			const { muzzle: { x, elevation: y, y: z }, tubes } = sidelifterFallbackMount(frame, slot);
			if (slot === 0 && !tubes.length) {
				if (familyAt(slot) === 'energy') {
					const cannon = energyGun(z, y, false, x - 16 - faceReach.energy);
					for (const offset of [10, 14, 18, 22, 26]) cylinder(cannon, 'cooling-fin', 7.5, 2, dark, x - offset, y, z, 'x');
				} else gun(z, y, 32, 3.5, x - 21.7);
				continue;
			}
			const cartridge = group(turret, tubes.length ? 'missile-pack' : 'cheek-gun');
			const muzzle = anchor(cartridge, 'weapon-muzzle', x, y, z);
			muzzles.push(muzzle);
			if (tubes.length) {
				const width = Math.max(...tubes.map(function (tube) { return Math.abs(tube.y); })) + 5;
				const height = Math.max(...tubes.map(function (tube) { return Math.abs(tube.elevation); })) + 5;
				housing(cartridge, 'launcher-box', [
					{ x: x - 40, y, width: width - 1, height: height - 1 },
					{ x: x - 34, y, width, height }, { x: x - 3, y, width, height },
				], armor(steel, 'shoulder', z), z);
				housing(cartridge, 'launcher-collar', [
					{ x: x - 10, y, width: width + .5, height: height + .5 },
					{ x: x - 1, y, width, height },
				], armor(trim, 'shoulder', z), z);
				const shutter = group(cartridge, 'launcher-shutter');
				casting(shutter, 'shutter-armor', x - 1.6, y + height, z, 3, 2.6, width * 1.3, dark);
				for (const side of [-1, 1]) cylinder(shutter, 'shutter-rod', .7, 6, dark, x - 2.1, y + height - 3, z + side * width * .4);
				shutters.push({ part: shutter, y: 0 });
				for (const exit of tubes) {
					launchTube(cartridge, x - .8, y + exit.elevation, z + exit.y, 2.3, .6);
					anchor(muzzle, 'rocket-tube', 0, exit.elevation, exit.y);
				}
				continue;
			}
			casting(turret, 'cheek-socket', 33, y, z, 18, 10, 10, hullPlate);
			casting(cartridge, 'cheek-receiver', x - 11, y, z, 13, 9, 10, hullTrim);
			for (const up of [-1.3, 1.3]) for (const across of [-1.3, 1.3]) {
				cylinder(cartridge, 'cheek-barrel', 1.1, 6, dark, x - 3.8, y + up, z + across, 'x');
				aperture(cartridge, 'cheek-bore', x - .8, y + up, z + across, .75, .3);
			}
		}
	} else if (chassis === 'blackstep') {
		housing(turret, 'armored-hull', [
			{ x: -45, y: 88, height: 10, width: 24 }, { x: -32, y: 88, height: 15, width: 34 },
			{ x: 10, y: 85, height: 17, width: 35 }, { x: 34, y: 83, height: 12, width: 25 },
			{ x: 60, y: 82, height: 8, width: 15 },
		], hullPlate);
		housing(turret, 'prow-chin', [
			{ x: 24, y: 74, height: 7, width: 23 }, { x: 42, y: 76, height: 9, width: 21 },
			{ x: 62, y: 77, height: 5, width: 15 },
		], hullPlate);
		housing(turret, 'visor-pocket', [{ x: 49, y: 87, height: 5.5, width: 18 }, { x: 60.8, y: 84.5, height: 4.6, width: 14 }], recess);
		for (const z of [-8.5, 0, 8.5]) {
			housing(turret, 'amber-viewport', [{ x: 55.6, y: 87, height: 2.8, width: 3.4 }, { x: 61.4, y: 85, height: 2.4, width: 3.15 }], glass, z);
		}
		housing(turret, 'visor-brow', [{ x: 14, y: 98, height: 3.3, width: 24 }, { x: 42, y: 92.5, height: 2.3, width: 23 }, { x: 62, y: 89.6, height: 1.5, width: 16 }], hullPlate);

		const roof = group(turret, 'roof-autocannon');
		const { muzzle: roofMuzzle, pivot: roofPivot } = blackstepFallbackMount(frame, 0);
		casting(turret, 'roof-socket', roofPivot.x, 100, 0, 25, 7, 22, dark);
		casting(roof, 'roof-receiver', 3, roofPivot.elevation, 0, 31, 16, 23, hullPlate);
		cylinder(roof, 'roof-barrel-seat', 5.1, 11, dark, 18, roofMuzzle.elevation, 0, 'x');
		const barrel = group(roof, 'roof-recoil-slide');
		slides.push(barrel);
		cylinder(barrel, 'roof-barrel', 2.55, 48, dark, 39, roofMuzzle.elevation, 0, 'x');
		casting(barrel, 'roof-muzzle-collar', 62, roofMuzzle.elevation, 0, 10, 7.8, 7.8, dark);
		aperture(barrel, 'roof-bore', roofMuzzle.x - 0.6, roofMuzzle.elevation, 0, 2.15, 0.6);
		muzzles.push(anchor(roof, 'weapon-muzzle', roofMuzzle.x, roofMuzzle.elevation, 0));

		for (const slot of [1, 2]) {
			const side = slot === 1 ? -1 : 1;
			const { muzzle: { x, elevation: y, y: z }, pivot, tubes } = blackstepFallbackMount(frame, slot);
			const shoulder = armor(steel, 'shoulder', z);
			casting(turret, 'outboard-shoulder', -21, 91, side * 28, 42, 22, 18, shoulder);
			casting(turret, 'shoulder-strake', -35, 84, side * 34, 13, 25, 8, hullTrim);
			casting(turret, 'arm-support', 5, 73, side * 34, 28, 18, 16, dark);
			cylinder(turret, 'arm-bearing', 7.2, 8, dark, pivot.x, pivot.elevation, pivot.y, 'z');
			housing(turret, 'side-radiator', [{ x: -17, y: 90, height: 5, width: 1.15 }, { x: -2, y: 90, height: 5, width: 1.15 }], recess, side * 37);
			for (const height of [87, 90, 93]) housing(turret, 'side-louver', [{ x: -16, y: height, height: 0.55, width: 0.65 }, { x: -3, y: height, height: 0.55, width: 0.65 }], dark, side * 38.25);
			housing(turret, 'prow-cheek', [{ x: 22, y: 79, height: 7, width: 2 }, { x: 35, y: 77, height: 6.5, width: 4.6 }, { x: 52, y: 78, height: 4.3, width: 2.5 }], hullTrim, side * 21);
			vent(-43, 83, side * 15, 3);

			const family = familyAt(slot);
			const arm = group(turret, side < 0 ? 'left-forearm' : 'right-forearm');
			const face = x - (family === 'ballistic' ? 6.5 : 0.75);
			const belt = family === 'launcher' ? 1.68 : 0;
			housing(arm, 'forearm-casing', [
				{ x: 12, y: pivot.elevation, height: 6.5, width: 7.2 }, { x: 29, y: y + 1.2, height: 10, width: 10 },
				{ x: face - 3, y: y + belt, height: 10.5, width: 10 }, { x: face - 0.3, y: y + belt, height: 8.6, width: 8.8 },
			], armor(dark, 'arm', z), z);
			casting(arm, 'forearm-cap', 35, y + 10.2, z, 22, 3.6, 17, armor(trim, 'arm', z));
			const muzzle = anchor(arm, 'weapon-muzzle', x, y, z);
			if (family === 'launcher') {
				for (const exit of tubes) {
					launchTube(arm, face + exit.x, y + exit.elevation, z + exit.y, 1.05, 0.4);
					anchor(muzzle, 'rocket-tube', exit.x, exit.elevation, exit.y);
				}
			} else if (family === 'ballistic') {
				for (const [vertical, lateral] of [[0, 0], [-4.1, -2.4], [-4.1, 2.4]] as const) {
					cylinder(arm, 'machine-gun-barrel', 1.55, 8.4, dark, x - 4.8, y + vertical, z + lateral, 'x');
					aperture(arm, 'machine-gun-bore', x - 0.6, y + vertical, z + lateral, 0.96, 0.45);
				}
			} else if (frame === 'blackstep-c') {
				aperture(arm, 'laser-recess', face, y, z, 4.9, 1);
				cylinder(arm, 'laser-lens', 2.65, 0.45, glass, x - 0.38, y, z, 'x');
			} else {
				casting(arm, 'particle-recess', face, y, z, 1.4, 13, 13, recess);
				casting(arm, 'particle-window', x - 0.3, y, z, 0.44, 5.7, 7, glass);
			}
			muzzles.push(muzzle);
		}
	} else {
		// Ratchet: a compact forward cockpit over two low arms, with a single
		// central dorsal pod. Its narrow waist and forward knees separate its
		// silhouette from the broad four-mount Rivet and twin-silo Morrow.
		casting(turret, 'rook-waist', -2, 59, 0, 26, 16, 27, dark);
		housing(turret, 'rook-torso', [{ x: -27.5, y: 74, height: 10, width: 15 }, { x: -8, y: 78, height: 14, width: 19 }, { x: 20, y: 72, height: 8, width: 13 }], steel);
		cockpit(12, 79, 23, 33, 14);
		housing(turret, 'rook-breastplate', [{ x: 16, y: 69, height: 5, width: 12 }, { x: 29, y: 64, height: 4, width: 9 }], trim);
		for (const side of [-1, 1]) {
			casting(turret, 'rook-shoulder', -6, 77, side * 27, 23, 14, 15, accent);
			cylinder(turret, 'rook-shoulder-bearing', 5, 11, dark, -4, 72, side * 26, 'z');
			casting(turret, 'rook-arm', 1, 62, side * 29, 16, 18, 12, steel);
			if (familyAt(side < 0 ? 0 : 1) === 'ballistic') gun(side * 29, 53, 39, 3, 23);
			else energyGun(side * 29, 53, false, 23);
			casting(turret, 'rook-reactor', -28, 74, side * 12, 15, 22, 10, dark);
			vent(-35, 66, side * 12, 3);
		}
		casting(turret, 'dorsal-pod-pedestal', -17, 91, 0, 22, 18, 16, dark);
		compactLauncher(0, 104, -12);
		aerial(-22, 91, -19, 19);
	}
	// Rivet-style assemblies interleave their two pods ahead of the dorsal gun.
	if (pods.length > 0) muzzles.splice(2, 0, ...pods);
	if (!kind) for (const hardpoint of auxiliaryHardpoints(frame)) {
		const { family, id } = hardpoint;
		const { muzzle: { x, elevation: y, y: z } } = auxiliaryFallbackMount(chassis, hardpoint);
		if (hardpoint.model === 'scattergun') {
			gun(z, y, 18, 3.3, x - 14.7);
			continue;
		}
		const base = x - faceReach[family];
		if (family === 'launcher') {
			casting(turret, 'deck-socket', base, y - 6, z, 21, 9, 14, dark);
			compactLauncher(z, y, base);
			continue;
		}
		// The socket stays on the armor when the player removes the cartridge.
		const socket = chassis === 'blackstep' ? hullTrim : hullPlate;
		casting(turret, `${id}-socket`, x - 15, y, z, 18, 10, 12, socket);
		const cartridge = group(turret, id);
		muzzles.push(moduleFace(cartridge, family, base, y, z, 9));
	}
	const assemblies = muzzles.map(function (muzzle) {
		const part = muzzle.parent; if (!(part instanceof Group)) throw new Error('Weapon muzzle must belong to an articulated assembly');
		return { part, muzzle };
	});
	return { slides, muzzles, vents, shutters, assemblies };
};
