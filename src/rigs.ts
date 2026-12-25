import { PLAYABLE_FRAMES, getFrame, type FrameId } from './frames';

// Fleet assignments identify an individual rig. The first copy uses the frame key.
export const B17_RIG_ID = 'blackstep#B-17';
export type RigId = FrameId | `${FrameId}#${number}` | typeof B17_RIG_ID;
export const isRigId = function (value: unknown): value is RigId {
	if (value === B17_RIG_ID) return true;
	return typeof value === 'string' && PLAYABLE_FRAMES.some(function (frame) {
		if (value === frame.id) return true;
		if (!value.startsWith(`${frame.id}#`)) return false;
		const serial = value.slice(frame.id.length + 1);
		return /^[1-9][0-9]*$/.test(serial) && Number.isSafeInteger(Number(serial)) && Number(serial) >= 2;
	});
};
export const rigFrameId = function (id: RigId): FrameId {
	const frame = PLAYABLE_FRAMES.find(function (frame) { return id === frame.id || id.startsWith(`${frame.id}#`); });
	if (!frame) throw new RangeError('Unknown rig');
	return frame.id;
};
export const rigName = function (id: RigId): string {
	const frame = rigFrameId(id);
	const definition = getFrame(frame);
	if (id === B17_RIG_ID) return `${definition.chassisName} ${definition.variant} · B-17`;
	return `${definition.chassisName} ${definition.variant}${id === frame ? '' : ` #${id.slice(frame.length + 1)}`}`;
};

export const RARITIES = ['Common', 'Uncommon', 'Rare', 'Exceptional', 'Legendary'] as const;
export type Rarity = typeof RARITIES[number];
export const RIG_BANDS = {
	Common:      { chance: 50, min: 1, max: 3,  slots: 1, maxSlots: 1, price: 100, resale: 50 },
	Uncommon:    { chance: 28, min: 3, max: 5,  slots: 1, maxSlots: 2, price: 125, resale: 57.5 },
	Rare:        { chance: 15, min: 5, max: 7,  slots: 2, maxSlots: 3, price: 160, resale: 65 },
	Exceptional: { chance: 6,  min: 7, max: 10, slots: 3, maxSlots: 4, price: 220, resale: 72.5 },
	Legendary:   { chance: 1, min: 10, max: 12, slots: 4, maxSlots: 5, price: 300, resale: 80 },
} as const;

export const TUNING_ATTRIBUTES = ['armor', 'cooling', 'mobility', 'fireRate'] as const;
export type Attribute = typeof TUNING_ATTRIBUTES[number];
export type Tuning = Readonly<Record<Attribute, number>>;
export const ENHANCEMENT_KINDS = ['ammo', 'sinks', 'plating', 'radar', 'boost', 'targeting', 'guidance', 'stabilizers', 'coolant', 'ecm'] as const;
export type EnhancementKind = typeof ENHANCEMENT_KINDS[number];
export const QUALITIES = ['Standard', 'Improved', 'Advanced'] as const;
export type Quality = typeof QUALITIES[number];
export interface Enhancement {
	readonly kind: EnhancementKind;
	readonly quality: Quality;
	readonly condition: 'functional' | 'damaged' | 'destroyed';
}
export interface RigBuild {
	readonly rarity: Rarity;
	readonly points: number;
	readonly slots: number;
	readonly tuning: Tuning;
	readonly equipment: readonly Enhancement[];
}
export const tuningBonus = function (level: number) { return [0, .02, .05, .09, .14, .2][level] ?? 0; };
export const spentPoints = function (tuning: Tuning) {
	return TUNING_ATTRIBUTES.reduce(function (sum, stat) { return sum + tuning[stat]; }, 0);
};
export const stackable = function (kind: EnhancementKind) { return kind === 'ammo' || kind === 'sinks' || kind === 'plating'; };
const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
};
const integer = function (value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
};
export const isEnhancement = function (value: unknown): value is Enhancement {
	return record(value) && ENHANCEMENT_KINDS.some(function (kind) { return kind === value['kind']; })
		&& QUALITIES.some(function (quality) { return quality === value['quality']; })
		&& (value['condition'] === 'functional' || value['condition'] === 'damaged' || value['condition'] === 'destroyed');
};
export const isTuning = function (value: unknown): value is Tuning {
	return record(value) && TUNING_ATTRIBUTES.every(function (stat) { return integer(value[stat], 0, 5); });
};
export const isRigBuild = function (value: unknown): value is RigBuild {
	if (!record(value)) return false;
	const rarity = RARITIES.find(function (name) { return name === value['rarity']; });
	if (!rarity) return false;
	const band = RIG_BANDS[rarity];
	const gear = value['equipment'], tuning = value['tuning'], slots = value['slots'], points = value['points'];
	if (!integer(points, band.min, band.max) || !integer(slots, band.slots, band.maxSlots)
		|| !isTuning(tuning) || spentPoints(tuning) > points
		|| !Array.isArray(gear) || gear.length > slots || !gear.every(isEnhancement)) return false;
	const unique = gear.filter(function (item) { return !stackable(item.kind); });
	return new Set(unique.map(function (item) { return item.kind; })).size === unique.length;
};
export const starterBuild = function (): RigBuild {
	return { rarity: 'Common', points: 3, slots: 1, tuning: { armor: 0, cooling: 0, mobility: 0, fireRate: 0 }, equipment: [] };
};
const rollRarity = function (random: () => number): Rarity {
	let roll = random() * 100;
	for (const rarity of RARITIES) {
		roll -= RIG_BANDS[rarity].chance;
		if (roll < 0) return rarity;
	}
	return 'Legendary';
};
// Triangular weights 3:2:1, 4:3:2:1 or 2:1. Neither draw uses the other's result.
const capacity = function (random: () => number, min: number, max: number) {
	const count = max - min + 1;
	let roll = random() * count * (count + 1) / 2;
	for (let value = min; value < max; value++) {
		roll -= max - value + 1;
		if (roll < 0) return value;
	}
	return max;
};
export const rollBuild = function (random: () => number, rarity = rollRarity(random)): RigBuild {
	const band = RIG_BANDS[rarity];
	return { ...starterBuild(), rarity, points: capacity(random, band.min, band.max), slots: capacity(random, band.slots, band.maxSlots) };
};
