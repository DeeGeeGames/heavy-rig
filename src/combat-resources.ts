import type { RigBuild } from './rigs';
import { BELT_SIZE, LASER_CHARGE_SECONDS, createMount, getWeapon, isReserve, type WeaponDefinition, type WeaponId, type WeaponMount } from './arsenal';
import { getFrame, type FrameDefinition, type FrameId } from './frames';
import { SPRINT_SPEED_MULTIPLIER } from './sprint';

export interface ReactorState { heat: number; overheated: boolean }
export const HEAT_LOCK = 100;
export const HEAT_RECOVERY = 35;
export const rigSpeedMultiplier = function (overheated: boolean, sprinting = false, strafeAngle = 0) {
	return overheated ? 0 : sprinting ? 1 + (SPRINT_SPEED_MULTIPLIER - 1) * Math.cos(strafeAngle) ** 2 : 1;
};
// The 60 Hz clock rounds base intervals up to whole ticks. Scale that
// cadence after rounding, or a level-one Rattler gets a hidden 4% bonus.
// A pulse-laser cycle groups three bolts, each with its own base interval.
export const fixedInterval = function (weapon: WeaponDefinition, interval = weapon.interval, tick = 1 / 60) {
	const cycles = weapon.kind === 'pulse-laser' ? weapon.projectiles : 1;
	return tick > 0 ? Math.ceil(interval / cycles / tick - 1e-9) * cycles * tick : interval;
};
export const defaultReserves = function (loadout: readonly (WeaponId | null)[]): number[] {
	return loadout.map(function (weapon) { return weapon === null ? 0 : getWeapon(weapon).ammunition?.defaultLoad ?? 0; });
};
export const isReserveLoadout = function (loadout: readonly (WeaponId | null)[], value: unknown, build?: RigBuild): value is readonly number[] {
	return Array.isArray(value) && value.length === loadout.length && Array.from(value).every(function (rounds: unknown, slot) {
		const weapon = loadout[slot];
		return weapon === null ? rounds === 0 : weapon !== undefined && isReserve(weapon, rounds, build);
	});
};
export const loadedMounts = function (loadout: readonly (WeaponId | null)[], reserves: readonly number[] = defaultReserves(loadout), build?: RigBuild): WeaponMount[] {
	if (!isReserveLoadout(loadout, reserves, build)) throw new RangeError('Invalid ammunition loadout');
	return loadout.flatMap(function (weapon, slot) { return weapon === null ? [] : [{ ...createMount(weapon, reserves[slot], build), slot }]; });
};
// At half the recommendation: +7.5%; at 150%: -50%. Never immobilize a unit.
export const weightSpeedModifier = function (weight: number, recommended: number): number {
	if (!Number.isFinite(weight) || weight < 0 || !Number.isFinite(recommended) || recommended <= 0) throw new RangeError('Invalid operating weight');
	const ratio = weight / recommended;
	return ratio <= 1 ? 1 + Math.min(0.15, (1 - ratio) * 0.15) : Math.max(0.35, 1 / (1 + (ratio - 1) * 2));
};
export const weightMetrics = function (base: number, recommended: number, mounts: readonly WeaponMount[]) {
	if (!Number.isFinite(base) || base <= 0) throw new RangeError('Invalid chassis mass');
	let hardware = 0; let ammunition = 0;
	for (const mount of mounts) {
		const weapon = getWeapon(mount.weapon);
		if (!Number.isInteger(mount.rounds) || mount.rounds < 0 || mount.rounds > (mount.capacity ?? weapon.ammunition?.capacity ?? 0)) throw new RangeError('Invalid remaining ammunition');
		hardware += weapon.mass; ammunition += (weapon.ammunition?.mass ?? 0) * mount.rounds;
	}
	const total = base + hardware + ammunition;
	return { base, hardware, ammunition, total, recommended, modifier: weightSpeedModifier(total, recommended) };
};
export const frameWeight = function (frameId: FrameId, mounts: readonly WeaponMount[]) {
	const frame = getFrame(frameId);
	const metrics = weightMetrics(frame.mass, frame.recommendedMass, mounts);
	return { ...metrics, speed: frame.speed * metrics.modifier };
};
export const hasAmmunition = function (mount: WeaponMount): boolean { return getWeapon(mount.weapon).ammunition === null || mount.rounds > 0; };
export const usableMount = function (mount: WeaponMount): boolean { return !mount.offline && hasAmmunition(mount); };
export const coolReactor = function (reactor: ReactorState, cooling: number, dt: number) {
	reactor.heat = Math.max(0, reactor.heat - cooling * dt);
	if (reactor.overheated && reactor.heat <= HEAT_RECOVERY) reactor.overheated = false;
};
// Charge one emitted round, or the beam's active seconds. Lock immediately so
// another mount or a delayed volley cannot slip through in the same fixed tick.
export const consumeFire = function (mount: WeaponMount, reactor: ReactorState, beamSeconds = 0): boolean {
	if (!Number.isFinite(beamSeconds) || beamSeconds < 0) throw new RangeError('Invalid firing duration');
	if (reactor.heat >= HEAT_LOCK) reactor.overheated = true;
	if (reactor.overheated || !usableMount(mount)) return false;
	const weapon = getWeapon(mount.weapon);
	if (weapon.ammunition) mount.rounds--;
	reactor.heat = Math.min(HEAT_LOCK, reactor.heat + (weapon.kind === 'laser' ? weapon.heat * beamSeconds : weapon.heat / weapon.projectiles));
	if (reactor.heat >= HEAT_LOCK) reactor.overheated = true;
	return true;
};

// Rounds already include the loaded belt. Cycling it never transfers or creates ammunition.
export const reloadingBelt = function (mount: WeaponMount): boolean {
	return mount.beltSpent === BELT_SIZE && !mount.offline && mount.rounds > 0 && mount.cooldown > 0;
};

export const barrageTracking = function (frame: FrameDefinition, mounts: readonly WeaponMount[]): number {
	const committed = mounts.some(function (mount) {
		return !mount.offline && (mount.rocketVolley && getWeapon(mount.weapon).family === 'launcher' || (mount.laserElapsed ?? 0) >= LASER_CHARGE_SECONDS);
	});
	return committed ? Math.max(.25, .95 - frame.mass * .007) : 1;
};
