import { rigStats } from './rig-stats';
import { getWeapon, LASER_CHARGE_SECONDS, type TriggerInputs, type WeaponMount } from './arsenal';
import { fixedInterval, usableMount } from './combat-resources';
import { mortarProfile, mountInterval } from './frame-tactics';
import type { FrameId } from './frames';
import { MAX_MOUNTS, weaponSlots } from './hardpoints';
import { targetingDt, type CombatStateView, type Controls, type MountSolution } from './simulation';

export const GROUPS = [0, 1, 2, 3] as const;
export type GroupIndex = typeof GROUPS[number];
export interface GroupControls extends Controls { fire: TriggerInputs }
type Mode = 'link' | 'chain';
interface Assignment { mode: Mode; members: readonly number[] }
interface Cycle { cursor: number; next: number; pending?: WeaponMount }
export type FireGroupSettings = Readonly<Record<string, readonly (Assignment | null)[]>>;
const validGroup = function (value: unknown): value is Assignment | null {
	return value === null || typeof value === 'object' && 'mode' in value && (value.mode === 'link' || value.mode === 'chain')
		&& 'members' in value && Array.isArray(value.members) && value.members.length <= MAX_MOUNTS
		&& value.members.every(function (id: unknown) { return typeof id === 'number' && Number.isInteger(id) && id >= 0 && id < MAX_MOUNTS; });
};
export const parseFireGroups = function (value: unknown): FireGroupSettings {
	const result: Record<string, readonly (Assignment | null)[]> = {};
	if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
	for (const [key, layout] of Object.entries(value)) {
		if (/^[a-z0-9,:-]{1,256}$/.test(key) && Array.isArray(layout) && layout.length === GROUPS.length && layout.every(validGroup)) result[key] = layout;
	}
	return result;
};
export const CHAIN_LIMIT = 90;

// Presets use the weapon numbers shown in the Rig Bay. Bindings and layouts
// are indexed by group, but saved members always refer to physical sockets.
const preset = function (frame: FrameId, hasExtras: boolean, index: GroupIndex): readonly number[] {
	if (frame === 'bastion-c' && index === 2) return [3, 4];
	// Keep the old solo bindings on owned rigs with the original equipment.
	if (!hasExtras) return [index + 1];
	if (frame === 'blackstep' && index === 3) return [4, 5];
	if (frame === 'blackstep-c') return ([[1], [2, 4, 5], [3], [6, 7]] as const)[index];
	if (frame === 'maul-b') return ([[1], [2], [3, 4], [5, 6]] as const)[index];
	return [index + 1];
};

export const createFireGroups = function (frame: FrameId, loadout: readonly WeaponMount[], settings: FireGroupSettings = {}) {
	const slots = weaponSlots(frame);
	const rows = slots.flatMap(function (slot, index) {
		const mount = loadout.find(function (item, position) { return (item.slot ?? position) === slot; });
		if (!mount) return [];
		const weapon = getWeapon(mount.weapon);
		const mortar = mortarProfile(frame, slot);
		return [{ slot, number: index + 1, mount, weapon, name: mortar?.name ?? weapon.name.split(' · ')[0] ?? weapon.name, heat: weapon.heat * (mortar?.offsets.length ?? 1) }];
	});
	const cycles = new Map<GroupIndex, Cycle>();
	const assignment = function (members: readonly number[], mode: Mode): Assignment {
		const fitted = Array.from(new Set(members)).filter(function (slot) { return rows.some(function (row) { return row.slot === slot; }); });
		return { mode: fitted.length > 1 ? mode : 'link', members: fitted };
	};
	const hasExtras = rows.some(function (row) { return row.number > GROUPS.length; });
	const defaults = function (index: GroupIndex) {
		const numbers = preset(frame, hasExtras, index);
		const members = rows.filter(function (row) { return numbers.includes(row.number); }).map(function (row) { return row.slot; });
		return assignment(members, frame === 'bastion-c' && index === 2 ? 'chain' : 'link');
	};

	// A refit gets its own layout. Quality upgrades and ammo changes keep the
	// player's mapping. Pre-group profiles stored overrides by primary socket.
	const priorKey = frame + ':' + rows.map(function (row) { return row.slot + '-' + row.weapon.modelId; }).join(',');
	const key = 'groups:' + priorKey;
	const saved = settings[key];
	const initial = function (index: GroupIndex) {
		const slot = slots[index];
		const previous = slot !== undefined ? settings[priorKey]?.[slot] : undefined;
		const entry = saved ? saved[index] : previous;
		return entry ? assignment(entry.members, entry.mode) : defaults(index);
	};
	const layout: [Assignment, Assignment, Assignment, Assignment] = [initial(0), initial(1), initial(2), initial(3)];
	const group = function (index: GroupIndex) { return layout[index]; };
	const members = function (index: GroupIndex) { return group(index).members; };
	const assigned = function (index: GroupIndex) {
		return members(index).flatMap(function (slot) {
			const row = rows.find(function (item) { return item.slot === slot; });
			return row ? [row] : [];
		});
	};
	const toggle = function (index: GroupIndex, member: number) {
		const current = members(index);
		const next = current.includes(member) ? current.filter(function (id) { return id !== member; }) : [...current, member];
		layout[index] = assignment(next, group(index).mode);
		cycles.delete(index);
	};
	const switchMode = function (index: GroupIndex) {
		if (members(index).length < 2) return;
		layout[index] = assignment(members(index), group(index).mode === 'link' ? 'chain' : 'link');
		cycles.delete(index);
	};
	const reset = function () {
		for (const index of GROUPS) layout[index] = defaults(index);
		cycles.clear();
	};
	const preferences = function (): FireGroupSettings {
		const result = { ...settings };
		delete result[priorKey];
		result[key] = [...layout];
		return result;
	};
	// An edited group fires alone on touch. Avoid arming overlapping presets
	// together, since another group could bypass a chain's spacing.
	const arm = function (preferred?: GroupIndex) {
		if (preferred !== undefined && members(preferred).length) return new Set([preferred]);
		const armed = new Set<GroupIndex>();
		const covered = new Set<number>();
		const priority = [...GROUPS].sort(function (a, b) { return members(b).length - members(a).length; });
		for (const index of priority) {
			const slots = members(index);
			if (!slots.length || slots.some(function (slot) { return covered.has(slot); })) continue;
			armed.add(index);
			for (const slot of slots) covered.add(slot);
		}
		return armed;
	};
	const resolve = function (state: CombatStateView, input: GroupControls, solution: (state: CombatStateView, targetId: number, aim: Controls['aim']) => readonly MountSolution[]): Controls {
		// An unbraced mortar or a shot interrupted during the movement phase
		// should yield to the next weapon without consuming a chain interval.
		const charging = function (slot: number | undefined) { return state.player.charges?.some(function (entry) { return entry.slot === slot; }); };
		for (const cycle of cycles.values()) if (cycle.pending) {
			if (charging(cycle.pending.slot)) continue;
			if (!cycle.pending.firing) cycle.next = 0;
			delete cycle.pending;
		}
		const fire = slots.map(function () { return false; });
		// Solo groups retain manual fire. Reserve these shots before metering
		// chains, and only ever send one request per physical weapon.
		for (const index of GROUPS) {
			const slots = members(index);
			const slot = slots[0];
			if (input.fire[index] && slots.length === 1 && slot !== undefined) fire[slot] = true;
		}
		let options: readonly MountSolution[] | undefined;
		// Resolution precedes cooling. Allow a bank that will finish cycling
		// this tick, including a Disruptor's reduction to the clock.
		const tick = 1 / 60;
		const cycleDt = targetingDt(state, state.player, tick);
		const rate = rigStats(state.player.build).fireRate;
		const ready = function (mount: WeaponMount) { return mount.cooldown <= cycleDt + 1e-9; };
		let heat = state.player.heat;
		for (const { slot, mount, weapon, heat: shotHeat } of rows) {
			if (mount.rocketVolley) heat += mount.rocketVolley.remaining * weapon.heat / weapon.projectiles;
			if ((fire[slot] || charging(slot)) && usableMount(mount) && ready(mount)) heat += weapon.kind === 'laser' ? weapon.heat * cycleDt * rate : shotHeat;
		}
		for (const trigger of GROUPS) {
			const assignment = group(trigger);
			if (assignment.members.length < 2 || !input.fire[trigger] || state.player.overheated || state.player.sprinting) continue;
			const chain = assignment.mode === 'chain';
			const cycle = cycles.get(trigger);
			const cursor = cycle?.cursor ?? 0;
			if (chain && cycle && state.time + 1e-9 < cycle.next) continue;
			const count = assignment.members.length;
			for (let i = 0; i < count; i++) {
				const index = (cursor + i) % count;
				const member = assignment.members[index];
				const row = rows.find(function (item) { return item.slot === member; });
				if (!row || fire[row.slot] || charging(row.slot) || !usableMount(row.mount) || row.mount.rocketVolley || chain && !ready(row.mount)) continue;
				const { mount, weapon } = row;
				if (input.targetId !== undefined) {
					options ??= solution(state, input.targetId, input.aim);
					const status = options.find(function (item) { return item.slot === member; })?.status;
					if (status !== 'READY' && status !== 'FIRING' && status !== 'CHARGE' && status !== 'CYCLE') continue;
				} else if (weapon.kind === 'missile') continue;
				// Each ARC turn includes the charge, then half a second of cutting.
				// Continuous heat is billed only while cutting, in fixed-step units.
				const beam = weapon.kind === 'laser';
				const elapsed = mount.laserElapsed ?? 0;
				const cost = beam ? elapsed >= LASER_CHARGE_SECONDS ? weapon.heat * cycleDt * rate : 0 : row.heat;
				if (chain && (heat + cost > CHAIN_LIMIT || beam && elapsed >= LASER_CHARGE_SECONDS + .5 - 1e-9)) continue;
				fire[row.slot] = true;
				if (ready(mount)) heat += cost;
				if (!chain) continue;
				// Both the stagger from the previous bank and this bank's own
				// cooldown can round up by one tick. Preserve that fraction,
				// but never bank shots across an idle period or reload.
				const start = cycle && state.time - cycle.next < 2 * tick ? cycle.next : state.time;
				const interval = fixedInterval(weapon, mountInterval(frame, row.slot, weapon), cycleDt) * tick / cycleDt;
				cycles.set(trigger, beam ? { cursor: index, next: state.time } : {
					cursor: (index + 1) % count, next: start + interval / rate / count, pending: mount,
				});
				break;
			}
		}
		return { ...input, fire };
	};
	return { frame, loadout, rows, group, members, assigned, arm, toggle, switchMode, reset, preferences, resolve };
};
export type FireGroups = ReturnType<typeof createFireGroups>;
