import { terrainPointClear, type FieldTerrain } from './field-terrain';
import { groundHeight } from './terrain-elevation';
import type { Point } from './simulation';

export const VEHICLE_ALTITUDE = { helicopter: 100, vtol: 135, tank: 0 } as const;
export type VehicleKind = keyof typeof VEHICLE_ALTITUDE;
export const isVehicleKind = function (kind: string): kind is VehicleKind {
	return kind === 'helicopter' || kind === 'vtol' || kind === 'tank';
};

export interface VehicleDefeat {
	kind: VehicleKind;
	defeatedAt: number;
	origin: Point;
	hullAngle: number;
	spin: number;
}

export const vehicleImpactTime = { helicopter: 1.65, vtol: 1.25, tank: 0 } as const;
export const VEHICLE_FIRE_SECONDS = 18;
const clamp = function (value: number, lo = 0, hi = 1) { return Math.min(hi, Math.max(lo, value)); };
const smooth = function (t: number) { return t * t * (3 - 2 * t); };
const mix = function (a: number, b: number, t: number) { return a + (b - a) * t; };

// Leave time to read the cause of the crash before the scorched shell buckles.
const breakupDelay = 2.2;
const breakupSeconds = .56;

export const vehicleLanding = function (vehicle: VehicleDefeat, bounds: { width: number; height: number }, terrain?: FieldTerrain): Point {
	if (vehicle.kind === 'tank') return vehicle.origin;
	const { origin, hullAngle } = vehicle;
	const drift = vehicle.kind === 'helicopter' ? 105 : 145;
	// Fall along the flight heading, shortening the drift if the wreck would
	// otherwise settle inside a structure. Wrecks are cosmetic, not new blockers.
	for (const turn of [0, vehicle.spin * Math.PI / 2, -vehicle.spin * Math.PI / 2, Math.PI]) {
		for (const fraction of [1, .75, .5, .25]) {
			const x = clamp(origin.x + drift * fraction * Math.cos(hullAngle + turn), 30, bounds.width - 30);
			const y = clamp(origin.y + drift * fraction * Math.sin(hullAngle + turn), 30, bounds.height - 30);
			if (!terrain || terrainPointClear(terrain, { x, y }, 30)) return { x, y };
		}
	}
	return origin;
};

// A seekable presentation timeline. Sampling the same combat time always
// reproduces the same pose, including after a pause or a skipped render frame.
export const vehicleWreckPose = function (defeat: VehicleDefeat, landing: Point, terrain: FieldTerrain | undefined, time: number) {
	const { kind, origin, hullAngle, spin } = defeat;
	const age = Math.max(0, time - defeat.defeatedAt);
	const impact = vehicleImpactTime[kind];
	const breakup = smooth(clamp((age - impact - breakupDelay) / breakupSeconds));
	const progress = impact ? clamp(age / impact) : 1;
	const settle = smooth(clamp((age - impact) / .38));
	const drift = 1 - (1 - progress) ** 1.55;
	const x = mix(origin.x, landing.x, drift), y = mix(origin.y, landing.y, drift);
	const ground = groundHeight(terrain, { x, y });
	if (kind === 'tank') return { x, y, age, elevation: ground, heading: hullAngle, roll: 0, pitch: 0, damage: smooth(clamp(age / .35)), grounded: 1, settle, breakup };
	const helicopter = kind === 'helicopter';
	// Full-size aircraft settle onto their low skid or nacelle rather than
	// sinking the lower assembly into the ground when they come down banked.
	const clearance = helicopter ? mix(30, 31, settle) : mix(52, 49, settle);
	const start = groundHeight(terrain, origin) + VEHICLE_ALTITUDE[kind] + Math.sin(defeat.defeatedAt * 2.4) * 2.8;
	const elevation = Math.max(ground + clearance, mix(start, groundHeight(terrain, landing) + clearance, progress ** 1.6));
	const heading = hullAngle + spin * ((helicopter ? 7.6 : .85) * progress ** 1.28 + .15 * settle);
	const roll = spin * (helicopter ? .87 * progress + .18 * Math.sin(progress * 2 * Math.PI) : 1.02 * progress ** .85);
	return { x, y, age, elevation, heading, roll: roll - spin * .16 * settle, pitch: -.28 * progress + .38 * settle,
		damage: .28 * progress + .72 * smooth(clamp((age - impact + .09) / .24)), grounded: smooth(clamp((progress - .84) / .16)), settle, breakup };
};

export type VehicleWreckPose = ReturnType<typeof vehicleWreckPose>;
