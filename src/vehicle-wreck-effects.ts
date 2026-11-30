import { Color, Group, PlaneGeometry } from 'three';
import type { FieldTerrain } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { VEHICLE_FIRE_SECONDS, vehicleImpactTime, vehicleWreckPose, type VehicleDefeat, type VehicleWreckPose } from './vehicle-destruction';
import { VEHICLE_SCALE } from './vehicle-dimensions';
import { createWeaponParticleBatch } from './weapon-particle-batch';

interface Puff { x: number; y: number; z: number; size: number; alpha: number; roll: number; color: Color; born: number; life: number }
const smokeColor = new Color('#3f3637'), dustColor = new Color('#8b7461');
const ashColor = new Color('#615957'), emberColor = new Color('#b84412');
const flame = new Color('#ff661e'), core = new Color('#ffb744'), spark = new Color('#ff953a');

export const createVehicleWreckEffects = function () {
	const root = new Group(); root.name = 'vehicle-wreck-effects'; root.userData['nativeEffects'] = true;
	const batch = function (shape: 'glow' | 'smoke') {
		return createWeaponParticleBatch<Puff>(shape, new PlaneGeometry(1, 1), 256, function (puff, _age, _progress, transform) {
			transform.position.set(puff.x, puff.y, puff.z);
			transform.rotation.z = puff.roll; transform.scale.set(puff.size, puff.size * (shape === 'glow' ? 1.25 : 1), 1);
			return puff.alpha;
		});
	};
	const smoke = batch('smoke'), fire = batch('glow');
	root.add(smoke.mesh, fire.mesh);
	const add = function (target: typeof smoke, x: number, y: number, z: number, size: number, alpha: number, roll: number, color: Color) {
		target.add({ x, y, z, size, alpha, roll, color, born: 0, life: 1 });
	};
	return {
		root,
		clear: function () { smoke.clear(); fire.clear(); },
		add: function (vehicle: VehicleDefeat, landing: Point, pose: VehicleWreckPose, terrain?: FieldTerrain) {
			const { age, breakup } = pose, impact = vehicleImpactTime[vehicle.kind], after = age - impact;
			const scale = VEHICLE_SCALE[vehicle.kind];
			const heat = Math.max(0, Math.min(1, (VEHICLE_FIRE_SECONDS - after) / 5));
			const burn = heat * (1 - breakup);
			const seed = vehicle.origin.x * .2 + vehicle.origin.y * .3, time = vehicle.defeatedAt + age;
			if (breakup > 0) {
				const ground = groundHeight(terrain, landing);
				// The pile keeps a low, thin plume rather than a buoyant fireball.
				for (let i = 0; i < 5; i++) {
					const lift = (age * .46 + i * .2 + seed) % 1;
					const wander = Math.sin(i * 2.4 + Math.floor(age * .46 + i * .2 + seed)) * 9;
					add(smoke, landing.x + lift * 31 + wander, ground + 8 + lift * 54, landing.y + lift * 16 - wander * .5,
						18 + lift * 28, Math.sin(lift * Math.PI) ** 1.6 * (.44 + .16 * heat) * breakup, seed + i, ashColor);
				}
				for (let i = 0; i < 3 && heat > 0; i++) {
					const angle = seed + i * 2.4, flicker = .47 + .24 * Math.sin(age * 8 + i * 2.6);
					add(fire, landing.x + 13 * Math.cos(angle) * scale, ground + 10 * scale, landing.y + 13 * Math.sin(angle) * scale,
						9 * scale, flicker * heat * breakup, 0, emberColor);
				}
				if (breakup < 1) for (let i = 0; i < 5; i++) {
					const angle = seed + i * 2.4, spread = 12 + breakup * 31;
					add(smoke, landing.x + Math.cos(angle) * spread, ground + 6 + breakup * 15, landing.y + Math.sin(angle) * spread,
						26 + breakup * 22, Math.sin(breakup * Math.PI) * .65, angle, ashColor);
				}
			}
			if (burn <= 0) return;
			const tank = vehicle.kind === 'tank';
			const aft = (tank ? 19 : 10) * scale, lift = (tank ? 33 : 8) * scale;
			// Sample the earlier flight path for the smoke's birth positions. The
			// trail stays behind even while the burning airframe spins away.
			const interval = .19, newest = Math.floor(age / interval);
			for (let j = 10; j >= 0; j--) {
				const born = (newest - j) * interval;
				if (born < 0) continue;
				const life = age - born, spread = seed + (newest - j) * 2.39;
				const inFlight = born < impact;
				const at = inFlight ? vehicleWreckPose(vehicle, landing, terrain, vehicle.defeatedAt + born) : pose;
				add(smoke, at.x - Math.cos(at.heading) * aft + life * 18 + Math.cos(spread) * life * 8,
					at.elevation + lift + life * (inFlight ? 19 : 38), at.y - Math.sin(at.heading) * aft + life * 9 + Math.sin(spread) * life * 8,
					(inFlight ? 26 : 38) + life * 27, burn * Math.min(1, life * 10) * (1 - life / 2.2) ** 1.5 * .9, spread, smokeColor);
			}
			const x = pose.x - Math.cos(pose.heading) * aft, z = pose.y - Math.sin(pose.heading) * aft;
			const base = pose.elevation + lift;
			for (let i = 0; i < 5; i++) {
				const flicker = (age * (2.9 + i * .11) + i * .21) % 1;
				const lateral = Math.sin(time * (7 + i) + seed + i * 2) * (5 + i);
				const alpha = burn * Math.sin(flicker * Math.PI) * (after < 0 ? .64 : .96);
				add(fire, x + lateral * scale, base + flicker * (after < 0 ? 15 : 29) * scale, z + Math.cos(i * 3 + seed) * 6 * scale,
					(1 - flicker * .55) * (after < 0 ? 23 : 43) * scale, alpha, 0, i < 3 ? flame : core);
			}
			if (after < 0 || after >= .85) return;
			const pulse = 1 - after / .85;
			add(fire, x, base + 5 + after * 20, z, 36 + after * 110, pulse ** 3 * 1.2, 0, core);
			for (let i = 0; i < 8; i++) {
				const a = seed + i * 2.399, d = 9 + after * (55 + i * 5);
				const dx = Math.cos(a) * d, dz = Math.sin(a) * d;
				add(fire, x + dx, base - 5 + after * (67 - 54 * after + i * 3), z + dz, 4 + pulse * 4, pulse ** 2, 0, spark);
				if (!tank) add(smoke, landing.x + dx * .62, base - 24 + after * 29, landing.y + dz * .62, 22 + after * 49, pulse * .46, a, dustColor);
			}
		},
		update: function () { smoke.update(0); fire.update(0); },
		dispose: function () { smoke.dispose(); fire.dispose(); root.removeFromParent(); root.clear(); },
	};
};
