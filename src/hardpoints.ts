import { WEAPONS, WEAPON_MODELS, getWeapon, type WeaponFamily, type WeaponId, type WeaponModelId, type WeaponSize } from './arsenal';
import type { FrameId } from './frames';
import type { PresetEnemyKind } from './simulation';

export interface Hardpoint {
	readonly id: string;
	readonly name: string;
	readonly family: WeaponFamily;
	readonly maxSize: WeaponSize;
	readonly weapons: readonly WeaponModelId[];
}

const SIZE_ORDER: Readonly<Record<WeaponSize, number>> = { small: 1, medium: 2, large: 3 };
// Seeded Market packages depend on the order of the compatible models.
const HARDPOINT_MODELS = [getWeapon('machine-gun'), ...WEAPON_MODELS.filter(function (weapon) { return weapon.modelId !== 'machine-gun'; })];
const hardpoint = function (id: string, name: string, family: WeaponFamily, maxSize: WeaponSize, fixedModel?: WeaponModelId): Hardpoint {
	const weapons = HARDPOINT_MODELS.filter(function (weapon) {
		return weapon.family === family && SIZE_ORDER[weapon.size] <= SIZE_ORDER[maxSize]
			&& (fixedModel === undefined || weapon.modelId === fixedModel);
	}).map(function (weapon) { return weapon.modelId; });
	return { id, name, family, maxSize, weapons };
};
const fixedHardpoint = function (id: string, name: string, model: WeaponModelId): Hardpoint {
	const weapon = getWeapon(model);
	return hardpoint(id, name, weapon.family, weapon.size, model);
};
const gun = function (side: 'left' | 'right', maxSize: WeaponSize = 'medium'): Hardpoint {
	return hardpoint(`${side}-gun`, `${side === 'left' ? 'Left' : 'Right'} gun`, 'ballistic', maxSize);
};
const launcher = function (side: 'left' | 'right', location: string, maxSize: WeaponSize = 'large'): Hardpoint {
	return hardpoint(`${side}-${location}`, `${side === 'left' ? 'Left' : 'Right'} ${location}`, 'launcher', maxSize);
};
const energy = function (side: 'left' | 'right', location: string, maxSize: WeaponSize = 'medium'): Hardpoint {
	return hardpoint(`${side}-${location}`, `${side === 'left' ? 'Left' : 'Right'} ${location}`, 'energy', maxSize);
};
const ACCELERATOR = hardpoint('left-accelerator', 'Left accelerator arm', 'energy', 'medium');
const DORSAL_LAUNCHER = hardpoint('dorsal-launcher', 'Compact dorsal launcher', 'launcher', 'small');
const LINE_HARDPOINTS: readonly Hardpoint[] = [gun('left'), gun('right'), launcher('left', 'shoulder pod'), launcher('right', 'shoulder pod')];
const BLACKSTEP_ROOF = fixedHardpoint('roof', 'Roof autocannon', 'autocannon');
const blackstepHardpoints = function (left: WeaponModelId, right: WeaponModelId): readonly Hardpoint[] {
	return [BLACKSTEP_ROOF, fixedHardpoint('left-arm', 'Left forearm', left), fixedHardpoint('right-arm', 'Right forearm', right)];
};
const FRAME_HARDPOINTS: Readonly<Record<FrameId, readonly Hardpoint[]>> = {
	warden: LINE_HARDPOINTS,
	'warden-b': [gun('left'), gun('right'), energy('left', 'shoulder bank'), energy('right', 'shoulder bank')],
	'warden-c': [gun('left'), gun('right'), energy('left', 'shoulder bank'), launcher('right', 'shoulder pod')],
	kestrel: [gun('left', 'small'), gun('right', 'small')],
	'kestrel-b': [gun('left', 'small'), energy('right', 'compact emitter', 'small')],
	'kestrel-c': [gun('left', 'small'), launcher('right', 'compact pod', 'small')],
	maul: [launcher('left', 'forearm pod'), launcher('right', 'forearm pod'), hardpoint('left-inboard', 'Left inboard gun', 'ballistic', 'small'), hardpoint('right-inboard', 'Right inboard gun', 'ballistic', 'small')],
	'maul-b': [gun('left'), gun('right'), energy('left', 'inboard bank', 'small'), energy('right', 'inboard bank', 'small')],
	'maul-c': [gun('left'), energy('right', 'gauntlet bank'), energy('left', 'inboard bank', 'small'), launcher('right', 'inboard pod', 'small')],
	longbow: [ACCELERATOR],
	'longbow-b': [gun('left'), energy('right', 'compact offhand', 'small')],
	'longbow-c': [ACCELERATOR, launcher('right', 'compact offhand', 'small')],
	morrow: [launcher('left', 'silo'), launcher('right', 'silo')],
	'morrow-b': [energy('left', 'pod bank'), energy('right', 'pod bank')],
	'morrow-c': [energy('left', 'pod bank'), launcher('right', 'silo')],
	rook: [gun('left'), gun('right'), DORSAL_LAUNCHER],
	'rook-b': [energy('left', 'arm bank'), energy('right', 'arm bank'), DORSAL_LAUNCHER],
	'rook-c': [gun('left'), energy('right', 'arm bank'), DORSAL_LAUNCHER],
	'rook-lancer': [energy('left', 'accelerator'), gun('right', 'small'), DORSAL_LAUNCHER],
	'rook-escort': [gun('left', 'small'), energy('right', 'escort emitter', 'small'), DORSAL_LAUNCHER],
	'morrow-saturation': [fixedHardpoint('left-rack', 'Left saturation rack', 'cluster-rockets-6'), fixedHardpoint('right-rack', 'Right saturation rack', 'cluster-rockets-6')],
	'morrow-pursuer': [fixedHardpoint('left-rack', 'Left pursuit rack', 'stream-missiles'), fixedHardpoint('right-rack', 'Right pursuit rack', 'stream-missiles')],
	bastion: [gun('left'), gun('right')],
	'bastion-b': [energy('left', 'casemate', 'small'), launcher('right', 'casemate', 'medium')],
	'bastion-c': [gun('left'), launcher('right', 'casemate', 'small')],
	harrow: [fixedHardpoint('dorsal-artillery', 'Bombard mortar', 'autocannon'), gun('right', 'small')],
	'harrow-b': [fixedHardpoint('dorsal-artillery', 'Barrage mortar', 'autocannon'), gun('right', 'small')],
	'harrow-c': [fixedHardpoint('dorsal-artillery', 'Siege mortar', 'autocannon'), gun('right', 'small')],
	specter: [energy('left', 'survey emitter', 'small'), gun('right', 'small')],
	'specter-b': [gun('left', 'small'), gun('right', 'small')],
	'specter-c': [energy('left', 'precision emitter', 'small'), launcher('right', 'compact pod', 'small')],
	blackstep: blackstepHardpoints('ppc', 'ppc'),
	'blackstep-b': blackstepHardpoints('cluster-rockets-6', 'cluster-rockets-6'),
	'blackstep-c': blackstepHardpoints('laser', 'machine-gun'),
};
const SCOUT_HARDPOINTS: readonly Hardpoint[] = [gun('left', 'small'), gun('right', 'small')];
const SIEGE_HARDPOINTS: readonly Hardpoint[] = [...LINE_HARDPOINTS, fixedHardpoint('dorsal-artillery', 'Dorsal artillery', 'autocannon')];
const HELICOPTER_HARDPOINTS: readonly Hardpoint[] = [fixedHardpoint('chin-gun', 'Chin machine gun', 'machine-gun')];
const VTOL_HARDPOINTS: readonly Hardpoint[] = [launcher('left', 'wing pod'), launcher('right', 'wing pod')];
const TANK_HARDPOINTS: readonly Hardpoint[] = [fixedHardpoint('turret-cannon', 'Turret cannon', 'autocannon')];
const EMPLACEMENT_HARDPOINTS: readonly Hardpoint[] = [fixedHardpoint('emplaced-gun', 'Emplaced artillery gun', 'autocannon')];

export const getHardpoints = function (frame: FrameId): readonly Hardpoint[] { return FRAME_HARDPOINTS[frame]; };
export type WeaponIndex = 0 | 1 | 2 | 3;
const STANDARD_WEAPON_SLOTS = [0, 1, 2, 3] as const;
const BLACKSTEP_WEAPON_SLOTS = [1, 2, 0, 3] as const;
// Player-facing weapon number order is separate from physical socket and save order.
export const weaponSlots = function (frame: FrameId) {
	return frame === 'blackstep' || frame === 'blackstep-b' || frame === 'blackstep-c' ? BLACKSTEP_WEAPON_SLOTS : STANDARD_WEAPON_SLOTS;
};
export const weaponNumber = function (frame: FrameId, slot: number) {
	return weaponSlots(frame).findIndex(function (physicalSlot) { return physicalSlot === slot; }) + 1;
};
export const numberedHardpoints = function (frame: FrameId) {
	const hardpoints = getHardpoints(frame);
	return weaponSlots(frame).flatMap(function (slot, index) {
		const hardpoint = hardpoints[slot];
		return hardpoint ? [{ slot, hardpoint, number: index + 1 }] : [];
	});
};
export const getEnemyHardpoints = function (kind: PresetEnemyKind, commander = false): readonly Hardpoint[] {
	if (kind === 'artillery') return EMPLACEMENT_HARDPOINTS;
	if (kind === 'helicopter') return HELICOPTER_HARDPOINTS;
	if (kind === 'vtol') return VTOL_HARDPOINTS;
	if (kind === 'tank') return TANK_HARDPOINTS;
	return kind === 'siege' || commander ? SIEGE_HARDPOINTS : kind === 'scout' ? SCOUT_HARDPOINTS : LINE_HARDPOINTS;
};
export const canEquipWeapon = function (frame: FrameId, slot: number, weapon: WeaponId): boolean {
	const hardpoint = getHardpoints(frame)[slot];
	return Boolean(hardpoint?.weapons.includes(getWeapon(weapon).modelId));
};
export const isFrameLoadout = function (frame: FrameId, value: unknown): value is readonly (WeaponId | null)[] {
	return Array.isArray(value) && value.length === getHardpoints(frame).length && Array.from(value).every(function (weapon: unknown, slot) {
		return weapon === null || typeof weapon === 'string' && WEAPONS.some(function (equipment) {
			return equipment.id === weapon && getHardpoints(frame)[slot]?.weapons.includes(equipment.modelId);
		});
	});
};
// Stock packages fill every physical mount. Tier zero equipment is included in
// the chassis price; refits may still deliberately leave individual mounts empty.
const STOCK_LOADOUTS: Readonly<Record<FrameId, readonly WeaponModelId[]>> = {
	warden: ['autocannon', 'machine-gun', 'stream-missiles', 'stream-rockets'],
	'warden-b': ['autocannon', 'machine-gun', 'laser', 'ppc'],
	'warden-c': ['autocannon', 'machine-gun', 'laser', 'stream-missiles'],
	kestrel: ['machine-gun', 'machine-gun'],
	'kestrel-b': ['machine-gun', 'laser'],
	'kestrel-c': ['machine-gun', 'stream-missiles'],
	maul: ['cluster-rockets-4', 'cluster-rockets-4', 'machine-gun', 'machine-gun'],
	'maul-b': ['autocannon', 'autocannon', 'laser', 'laser'],
	'maul-c': ['autocannon', 'ppc', 'laser', 'stream-rockets'],
	longbow: ['ppc'],
	'longbow-b': ['autocannon', 'laser'],
	'longbow-c': ['ppc', 'stream-missiles'],
	morrow: ['cluster-missiles-4', 'cluster-missiles-4'],
	'morrow-b': ['laser', 'ppc'],
	'morrow-c': ['ppc', 'cluster-missiles'],
	rook: ['autocannon', 'machine-gun', 'stream-rockets'],
	'rook-b': ['laser', 'laser', 'stream-missiles'],
	'rook-c': ['machine-gun', 'laser', 'stream-rockets'],
	'rook-lancer': ['ppc', 'machine-gun', 'stream-missiles'],
	'rook-escort': ['machine-gun', 'laser', 'stream-missiles'],
	'morrow-saturation': ['cluster-rockets-6', 'cluster-rockets-6'],
	'morrow-pursuer': ['stream-missiles', 'stream-missiles'],
	bastion: ['autocannon', 'autocannon'],
	'bastion-b': ['laser', 'cluster-rockets-4'],
	'bastion-c': ['autocannon', 'stream-missiles'],
	harrow: ['autocannon', 'machine-gun'],
	'harrow-b': ['autocannon', 'machine-gun'],
	'harrow-c': ['autocannon', 'machine-gun'],
	specter: ['laser', 'machine-gun'],
	'specter-b': ['machine-gun', 'machine-gun'],
	'specter-c': ['laser', 'stream-missiles'],
	blackstep: ['autocannon', 'ppc', 'ppc'],
	'blackstep-b': ['autocannon', 'cluster-rockets-6', 'cluster-rockets-6'],
	'blackstep-c': ['autocannon', 'laser', 'machine-gun'],
};
export const createStarterLoadout = function (frame: FrameId): WeaponId[] { return [...STOCK_LOADOUTS[frame]]; };

// The compact guided bins on Harrier and Overwatch ship part-loaded. These
// are new issue quantities; the refit ceiling and existing saves are unchanged.
export const stockReserve = function (frame: FrameId, slot: number, id: WeaponId): number {
	const weapon = getWeapon(id);
	if (slot === 1 && weapon.kind === 'missile') {
		if (frame === 'kestrel-c') return 220;
		if (frame === 'longbow-c') return 240;
	}
	return weapon.ammunition?.defaultLoad ?? 0;
};
export const stockPackage = function (frame: FrameId) {
	const loadout = createStarterLoadout(frame);
	return { loadout, reserves: loadout.map(function (weapon, slot) { return stockReserve(frame, slot, weapon); }) };
};
