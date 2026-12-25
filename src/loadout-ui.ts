import { rigStats } from './rig-stats';
import type { RigBuild } from './rigs';
import { BELT_RELOAD, BELT_SIZE, getWeapon, WEAPON_FAMILY_LABELS, WEAPON_SIZE_LABELS, type WeaponDefinition, type WeaponFamily, type WeaponSize } from './arsenal';
import { fixedInterval, frameWeight, loadedMounts } from './combat-resources';
import type { Loadout } from './company';
import { mortarProfile, mountInterval } from './frame-tactics';
import type { FrameId } from './frames';
import { getHardpoints, numberedHardpoints } from './hardpoints';

export const FIRE_BINDINGS = [
	{ action: 'mount-0', mouse: 'LEFT', pad: 'RT / R2', key: '1', button: 0 },
	{ action: 'mount-1', mouse: 'RIGHT', pad: 'LT / L2', key: '2', button: 2 },
	{ action: 'mount-2', mouse: 'MIDDLE', pad: 'RB / R1', key: '3', button: 1 },
	{ action: 'mount-3', mouse: 'THUMB', pad: 'LB / L1', key: '4', button: 3 },
] as const;
export const massLabel = function (mass: number) { return `${mass.toFixed(3).replace(/\.?0+$/, '')} t`; };
export const weaponClassLabel = function (family: WeaponFamily, size: WeaponSize) {
	return `${WEAPON_SIZE_LABELS[size]} ${WEAPON_FAMILY_LABELS[family]}`;
};
export const sustainedHeat = function (weapon: WeaponDefinition, mount?: { frame: FrameId; slot: number; build: RigBuild | undefined }) {
	const rate = rigStats(mount?.build).fireRate;
	if (weapon.kind === 'laser') return weapon.heat * rate;
	const interval = fixedInterval(weapon, mount && mountInterval(mount.frame, mount.slot, weapon));
	if (weapon.kind === 'bullet') return weapon.heat * rate * BELT_SIZE / ((BELT_SIZE - 1) * interval + BELT_RELOAD);
	const mortar = mount && mortarProfile(mount.frame, mount.slot);
	return weapon.heat * rate * (mortar?.offsets.length ?? 1) / interval;
};
export const supplySummary = function (frame: FrameId, loadout: Loadout, reserves: readonly number[], build?: RigBuild): string {
	return numberedHardpoints(frame).flatMap(function ({ slot, number }) {
		const id = loadout[slot];
		if (!id) return [];
		const weapon = getWeapon(id);
		return [`W${number} ${weapon.name}: ${weapon.ammunition ? `${reserves[slot] ?? 0} rounds` : 'energy'} / ${sustainedHeat(weapon, { frame, slot, build }).toFixed(1)} heat/s`];
	}).join(' · ');
};
export const loadSummary = function (frame: FrameId, loadout: Loadout, reserves: readonly number[], build?: RigBuild): string {
	const weight = frameWeight(frame, loadedMounts(loadout, reserves, build));
	const status = Math.abs(weight.modifier - 1) < .0001 ? 'AT RECOMMENDATION' : weight.modifier < 1 ? 'OVERLOADED' : 'UNDERWEIGHT';
	return `${massLabel(weight.total)} / ${massLabel(weight.recommended)} recommended · ${status} · ${(weight.speed * rigStats(build).mobility).toFixed(1)} m/s (${weight.modifier >= 1 ? '+' : ''}${((weight.modifier - 1) * 100).toFixed(1)}%).`;
};

export const hardpointSummary = function (frame: FrameId): string {
	const hardpoints = getHardpoints(frame);
	const counts = new Map<string, number>();
	for (const { family, maxSize } of hardpoints) {
		const label = weaponClassLabel(family, maxSize);
		counts.set(label, (counts.get(label) ?? 0) + 1);
	}
	const mounts = Array.from(counts, function ([label, count]) { return `${count} ${label}`; });
	return `${hardpoints.length} ${hardpoints.length === 1 ? 'hardpoint' : 'hardpoints'}: ${mounts.join(' / ')}.`;
};
