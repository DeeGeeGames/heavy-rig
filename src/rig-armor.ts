import { rigStats } from './rig-stats';
import type { RigBuild } from './rigs';
import { getWeapon, type WeaponMount } from './arsenal';
import { HEAT_RECOVERY, usableMount } from './combat-resources';
import type { FrameId } from './frames';
import { getHardpoints } from './hardpoints';
import type { SpatialPoint } from './weapon-rig';

export type Arm = 'left' | 'right';
export type Section = 'front' | Arm | 'rear';
export interface RigArmor {
	readonly front: number;
	readonly left: number;
	readonly right: number;
	readonly rear: number;
	readonly lastHit: Section;
	readonly hitAt: number;
	readonly breach?: { section: Section; at: number; slot?: number };
}
export interface ArmTrack { readonly targetId: number; readonly arm: Arm; readonly progress: number }
export const ARM_TRACK_RANGE = 900;
export const sectionArcs = { front: [-55, 55], left: [-140, -55], right: [55, 140], rear: [140, 220] } as const;
export const armorColor = function (integrity: number) {
	return integrity <= 0 ? '#f06146' : integrity < .3 ? '#ff9859' : integrity < .7 ? '#f5ce72' : '#8cd7c8';
};
const BANK_OUTAGE = 12;
const capacity = { front: 50, left: 23, right: 23, rear: 16 };
const penetration = { front: 1.2, left: 1.4, right: 1.4, rear: 1.8 };
interface Armored { build?: RigBuild | undefined; armor?: RigArmor | undefined }

export const rigDriveFactor = function (body: Armored) { return body.armor?.front === 0 ? .7 : 1; };
export const coolingFactor = function (body: Armored, locked: boolean) {
	return (body.armor?.rear === 0 ? .65 : 1) * (locked ? 1.5 : 1);
};

export const restartSeconds = function (body: Armored, heat: number, cooling: number) {
	return Math.max(0, heat - HEAT_RECOVERY) / (cooling * rigStats(body.build).cooling * coolingFactor(body, true));
};

// In the field's downward-positive Y axis the rig's left lies counterclockwise.
export const presentedSection = function (turret: number, bearing: number): Section {
	const delta = bearing - turret;
	const angle = Math.atan2(Math.sin(delta), Math.cos(delta));
	if (Math.abs(angle) <= Math.PI * sectionArcs.front[1] / 180) return 'front';
	if (Math.abs(angle) >= Math.PI * sectionArcs.rear[0] / 180) return 'rear';
	return angle < 0 ? 'left' : 'right';
};

export const armWeapon = function (frame: FrameId, mounts: readonly WeaponMount[], arm?: Arm) {
	const hardpoints = getHardpoints(frame);
	let strongest: { arm: Arm; slot: number; power: number; mount: WeaponMount } | undefined;
	for (const [index, mount] of mounts.entries()) {
		const slot = mount.slot ?? index;
		const id = hardpoints[slot]?.id;
		const side = id?.startsWith('left-') ? 'left' : id?.startsWith('right-') ? 'right' : undefined;
		if (!side || arm && side !== arm || !usableMount(mount)) continue;
		const weapon = getWeapon(mount.weapon);
		const power = weapon.damage * weapon.projectiles / (weapon.interval || 1);
		if (!strongest || power > strongest.power) strongest = { arm: side, slot, mount, power };
	}
	return strongest;
};

// A section measures wear in points of the same hull integrity used in Engineering.
// Only damage beyond the break benefits from penetration, including a single large hit.
export const strikeRig = function (body: Armored, frame: FrameId, mounts: readonly WeaponMount[], turret: number, damage: number, time: number, incoming?: SpatialPoint, called?: Arm, onPenetration?: (points: number) => void) {
	if (!incoming || damage <= 0 || Math.hypot(incoming.x, incoming.y) <= Math.abs(incoming.elevation)) return damage;
	const facing = presentedSection(turret, Math.atan2(incoming.y, incoming.x));
	const previous = body.armor;
	const aimed = called && facing === 'front' && previous?.[called] !== 0;
	const section = aimed ? called : facing;
	const before = previous?.[section] ?? 1;
	const maximum = capacity[section] * rigStats(body.build).armor;
	const absorbed = Math.min(damage, before * maximum);
	const remaining = Math.max(0, before - damage / maximum);
	const armor = { front: 1, left: 1, right: 1, rear: 1, ...previous, [section]: remaining, lastHit: section, hitAt: time };
	if (before > 0 && remaining === 0) {
		const loss = section === 'left' || section === 'right' ? armWeapon(frame, mounts, section) : undefined;
		if (loss) {
			const mount = loss.mount;
			mount.offline = true;
			mount.cooldown = BANK_OUTAGE;
			mount.firing = false;
			delete mount.laserElapsed;
			delete mount.rocketVolley;
		}
		body.armor = { ...armor, breach: { section, at: time, ...(loss ? { slot: loss.slot } : {}) } };
	} else body.armor = armor;
	if (damage > absorbed) onPenetration?.(damage - absorbed);
	return (absorbed + (damage - absorbed) * penetration[section]) * (aimed ? .65 : 1);
};
