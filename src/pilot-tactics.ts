import { getWeapon, withinWeaponRange, type FireInputs, type WeaponMount } from './arsenal';
import { HEAT_LOCK, usableMount, type ReactorState } from './combat-resources';
import { mortarInRange, mortarProfile } from './frame-tactics';
import { getHardpoints } from './hardpoints';
import { getFrame, type FrameId } from './frames';

export type PilotIntent = 'CLOSING' | 'FLANKING' | 'AIMING' | 'FIRING' | 'BRACING' | 'LOCKING' | 'COOLING' | 'RELOADING' | 'WITHDRAWING' | 'EXPOSED' | 'REPOSITIONING';
export interface PilotDiscipline { cooling?: boolean }

// These are engagement bands, not weapon cutoffs. A pilot can still fire during
// the approach and a mixed rig can use its direct mounts inside missile minimum.
export const pilotApproach = function (frame: FrameId, mounts: readonly WeaponMount[]) {
	const chassis = getFrame(frame).chassisId;
	const flank = chassis === 'kestrel' || chassis === 'rook' || chassis === 'specter';
	const guided = mounts.some(function (mount) { return usableMount(mount) && getWeapon(mount.weapon).kind === 'missile'; });
	if (flank) return { flank, range: frame === 'specter-b' ? 285 : chassis === 'rook' ? 540 : 395 };
	if (chassis === 'maul' || frame === 'morrow-saturation') return { flank, range: 390 };
	if (chassis === 'longbow' || chassis === 'morrow' || guided && !mounts.some(function (mount) { return usableMount(mount) && getWeapon(mount.weapon).kind === 'rocket'; })) {
		return { flank, range: guided ? 1290 : 1080 };
	}
	return { flank, range: chassis === 'bastion' ? 865 : 685 };
};

// Reserve an entire salvo up front. Launched streams still consume each round
// through the ordinary firing path. A cooling pilot can keep a light gun going
// without continually restarting a beam or spending the next salvo's heat.
export const pilotFire = function (pilot: PilotDiscipline & { frameId: FrameId }, mounts: readonly WeaponMount[], reactor: ReactorState, distance: number, minimum: number, ready: boolean, dt: number): FireInputs {
	const triggers = getHardpoints(pilot.frameId).map(function () { return false; });
	const ceiling = HEAT_LOCK - 5;
	pilot.cooling = reactor.overheated || reactor.heat >= HEAT_LOCK - 15 || Boolean(pilot.cooling && reactor.heat > HEAT_LOCK * .46);
	if (!ready || reactor.overheated) return triggers;
	let projected = reactor.heat;
	for (const mount of mounts) {
		if (!mount.rocketVolley || !usableMount(mount)) continue;
		const weapon = getWeapon(mount.weapon);
		const remaining = weapon.ammunition ? Math.min(mount.rounds, mount.rocketVolley.remaining) : mount.rocketVolley.remaining;
		projected += weapon.heat * remaining / weapon.projectiles;
	}
	for (const [index, mount] of mounts.entries()) {
		if (!usableMount(mount)) continue;
		const slot = mount.slot ?? index;
		if (mount.rocketVolley) { triggers[slot] = true; continue; }
		if (mount.cooldown > 0) continue;
		const weapon = getWeapon(mount.weapon);
		if (pilot.cooling && weapon.kind !== 'bullet') continue;
		const mortar = mortarProfile(pilot.frameId, slot);
		if (mortar ? !mortarInRange(distance) : !withinWeaponRange(distance, weapon.range) || weapon.kind === 'missile' && distance < minimum - 1e-9) continue;
		const heat = weapon.kind === 'laser' ? weapon.heat * dt : mortar ? weapon.heat * mortar.offsets.length : weapon.heat;
		if (projected + heat > ceiling) {
			// Start a quiet window when a ready heavy mount no longer fits.
			if (reactor.heat > HEAT_LOCK * .55) pilot.cooling = true;
			continue;
		}
		triggers[slot] = true;
		projected += heat;
	}
	return triggers;
};
