import { getWeapon, LASER_CHARGE_SECONDS, type FireInputs, type WeaponMount } from './arsenal';
import { usableMount } from './combat-resources';
import { mortarProfile, mountInterval } from './frame-tactics';
import type { FrameId } from './frames';
import { weaponSlots, type WeaponIndex } from './hardpoints';
import type { CombatStateView, Controls, MountSolution } from './simulation';

type Mode = 'link' | 'chain';
interface Assignment { mode: Mode; members: readonly WeaponIndex[] }
interface Cycle { cursor: number; next: number; pending?: WeaponMount }
export type FireGroupSettings = Readonly<Record<string, readonly (Assignment | null)[]>>;
const validGroup = function (value: unknown): value is Assignment | null {
	return value === null || typeof value === 'object' && 'mode' in value && (value.mode === 'link' || value.mode === 'chain')
		&& 'members' in value && Array.isArray(value.members) && value.members.length <= 4
		&& value.members.every(function (id: unknown) { return id === 0 || id === 1 || id === 2 || id === 3; });
};
export const parseFireGroups = function (value: unknown): FireGroupSettings {
	const result: Record<string, readonly (Assignment | null)[]> = {};
	if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
	for (const [key, layout] of Object.entries(value)) {
		if (/^[a-z0-9,:-]{1,160}$/.test(key) && Array.isArray(layout) && layout.length === 4 && layout.every(validGroup)) result[key] = layout;
	}
	return result;
};
export const CHAIN_LIMIT = 90;

// A trigger keeps its own weapon. Linked members refer directly to physical
// sockets, so overlapping groups never follow each other recursively.
export const createFireGroups = function (frame: FrameId, loadout: readonly WeaponMount[], settings: FireGroupSettings = {}) {
	const slots = weaponSlots(frame);
	const rows = slots.flatMap(function (slot, index) {
		const mount = loadout.find(function (item, position) { return (item.slot ?? position) === slot; });
		if (!mount) return [];
		const weapon = getWeapon(mount.weapon);
		const mortar = mortarProfile(frame, slot);
		return [{ slot, number: index + 1, mount, weapon, name: mortar?.name ?? weapon.name.split(' · ')[0], heat: weapon.heat * (mortar?.offsets.length ?? 1) }];
	});
	const groups = new Map<WeaponIndex, Assignment>();
	const cycles = new Map<WeaponIndex, Cycle>();
	const group = function (slot: WeaponIndex) { return groups.get(slot); };
	const members = function (slot: WeaponIndex) { return group(slot)?.members ?? [slot]; };
	const assign = function (slot: WeaponIndex, assigned: readonly WeaponIndex[], mode: Mode) {
		const others = rows.filter(function (row) { return row.slot !== slot && assigned.includes(row.slot); });
		if (others.length) groups.set(slot, { mode, members: [slot, ...others.map(function (row) { return row.slot; })] });
		else groups.delete(slot);
		cycles.delete(slot);
	};
	const toggle = function (slot: WeaponIndex, member: WeaponIndex) {
		const current = members(slot);
		assign(slot, current.includes(member) ? current.filter(function (id) { return id !== member; }) : [...current, member], group(slot)?.mode ?? 'link');
	};
	const switchMode = function (slot: WeaponIndex) {
		assign(slot, members(slot), group(slot)?.mode === 'link' ? 'chain' : 'link');
	};
	const reset = function () { groups.clear(); cycles.clear(); };

	// A refit gets its own layout. Quality upgrades and ammo changes keep the
	// player's mapping. Tutorial drills always retain the taught controls.
	const key = frame + ':' + rows.map(function (row) { return row.slot + '-' + row.weapon.modelId; }).join(',');
	for (const row of rows) {
		const assignment = settings[key]?.[row.slot];
		if (assignment) assign(row.slot, assignment.members, assignment.mode);
	}
	const preferences = function (): FireGroupSettings {
		const result = { ...settings };
		if (groups.size) result[key] = [group(0) ?? null, group(1) ?? null, group(2) ?? null, group(3) ?? null];
		else delete result[key];
		return result;
	};
	// A newly edited touch group should fire alone, without a second armed
	// trigger bypassing its chain. Players can still add triggers on the HUD.
	const arm = function (preferred?: WeaponIndex) {
		const first = preferred !== undefined && groups.has(preferred) ? preferred : groups.keys().next().value;
		return new Set(first === undefined ? rows.map(function (row) { return row.slot; }) : [first]);
	};
	const resolve = function (state: CombatStateView, input: Controls, solution: (state: CombatStateView, targetId: number, aim: Controls['aim']) => readonly MountSolution[]): Controls {
		if (!groups.size) return input;
		// An unbraced mortar or a shot interrupted during the movement phase
		// should yield to the next weapon without consuming a chain interval.
		const charging = function (slot: number | undefined) { return state.player.charges?.some(function (entry) { return entry.slot === slot; }); };
		for (const cycle of cycles.values()) if (cycle.pending) {
			if (charging(cycle.pending.slot)) continue;
			if (!cycle.pending.firing) cycle.next = 0;
			delete cycle.pending;
		}
		const fire: [...FireInputs] = [...input.fire];
		for (const slot of groups.keys()) fire[slot] = false;
		let options: readonly MountSolution[] | undefined;
		let heat = state.player.heat;
		for (const { slot, mount, weapon, heat: shotHeat } of rows) {
			if (mount.rocketVolley) heat += mount.rocketVolley.remaining * weapon.heat / weapon.projectiles;
			if ((fire[slot] || charging(slot)) && usableMount(mount) && mount.cooldown === 0) heat += weapon.kind === 'laser' ? weapon.heat / 60 : shotHeat;
		}
		for (const [slot, assignment] of groups) {
			if (!input.fire[slot] || state.player.overheated || state.player.sprinting) continue;
			const chain = assignment.mode === 'chain';
			const cycle = cycles.get(slot);
			const cursor = cycle?.cursor ?? 0;
			if (chain && cycle && state.time + 1e-9 < cycle.next) continue;
			const count = assignment.members.length;
			for (let i = 0; i < count; i++) {
				const index = (cursor + i) % count;
				const member = assignment.members[index];
				const row = rows.find(function (item) { return item.slot === member; });
				if (!row || fire[row.slot] || charging(row.slot) || !usableMount(row.mount) || row.mount.rocketVolley || chain && row.mount.cooldown > 0) continue;
				const { mount, weapon } = row;
				if (input.targetId !== undefined) {
					options ??= solution(state, input.targetId, input.aim);
					const status = options.find(function (item) { return item.slot === member; })?.status;
					if (status !== 'READY' && status !== 'FIRING' && status !== 'CHARGE' && (chain || status !== 'CYCLE')) continue;
				} else if (weapon.kind === 'missile') continue;
				// Each ARC turn includes the charge, then half a second of cutting.
				// Continuous heat is billed only while cutting, in fixed-step units.
				const beam = weapon.kind === 'laser';
				const elapsed = mount.laserElapsed ?? 0;
				const cost = beam ? elapsed >= LASER_CHARGE_SECONDS ? weapon.heat / 60 : 0 : row.heat;
				if (chain && (heat + cost > CHAIN_LIMIT || beam && elapsed >= LASER_CHARGE_SECONDS + .5 - 1e-9)) continue;
				fire[row.slot] = true;
				if (!mount.cooldown) heat += cost;
				if (!chain) continue;
				cycles.set(slot, beam ? { cursor: index, next: state.time } : {
					cursor: (index + 1) % count, next: state.time + mountInterval(frame, row.slot, weapon) / count, pending: mount,
				});
				break;
			}
		}
		return { ...input, fire };
	};
	return { frame, loadout, rows, group, members, arm, toggle, switchMode, reset, preferences, resolve };
};
export type FireGroups = ReturnType<typeof createFireGroups>;
