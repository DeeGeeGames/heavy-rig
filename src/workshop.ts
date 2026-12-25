import { reserveCapacity } from './arsenal';
import type { OwnedMech } from './company';
import { BARE_HULL_VALUES } from './equipment-prices';
import { getFrame, type FrameId } from './frames';
import { isEnhancement, isRigBuild, isTuning, rigFrameId, RIG_BANDS, TUNING_ATTRIBUTES, type Attribute, type Enhancement, type EnhancementKind, type RigBuild, type Tuning } from './rigs';

export const STAT_NAMES: Readonly<Record<Attribute, string>> = {
	armor: 'Armor', cooling: 'Cooling', mobility: 'Mobility', fireRate: 'Fire rate',
};
export const GEAR: Readonly<Record<EnhancementKind, { name: string; value: number }>> = {
	ammo: { name: 'Ammo reserves', value: 300 },
	boost: { name: 'Boost module', value: 400 },
	sinks: { name: 'Auxiliary heat sinks', value: 450 },
	plating: { name: 'Reinforced plating', value: 500 },
	radar: { name: 'Extended radar', value: 450 },
	guidance: { name: 'Missile guidance', value: 550 },
	targeting: { name: 'Targeting computer', value: 600 },
	stabilizers: { name: 'Stabilizers', value: 400 },
	coolant: { name: 'Emergency coolant', value: 650 },
	ecm: { name: 'ECM', value: 800 },
};
export const gearName = function (item: Enhancement) {
	return `${item.quality} ${GEAR[item.kind].name}${item.condition === 'functional' ? '' : ' · ' + item.condition}`;
};
export const gearValue = function (item: Enhancement) {
	const quality = { Standard: 1, Improved: 2, Advanced: 4 };
	const condition = { functional: 1, damaged: .5, destroyed: 0 };
	return GEAR[item.kind].value * quality[item.quality] * condition[item.condition];
};
export const gearTotal = function (build: RigBuild) {
	return build.equipment.reduce(function (sum, item) { return sum + gearValue(item); }, 0);
};
export const sameGear = function (a: Enhancement, b: Enhancement) {
	return a.kind === b.kind && a.quality === b.quality && a.condition === b.condition;
};
const installCost = function (price: number, depth: number) { return Math.round(price * (10 + 3 * (depth - 1)) / 200); };
export const adjustedHull = function (base: number, build: RigBuild) {
	const band = RIG_BANDS[build.rarity];
	return Math.round(base * (band.price + 5 * (build.points - band.min) + 10 * (build.slots - band.slots)) / 100);
};
export const tunedHull = function (frame: FrameId, build: RigBuild) {
	const price = getFrame(frame).price;
	let installed = 0;
	for (const stat of TUNING_ATTRIBUTES) {
		for (let depth = 1; depth <= build.tuning[stat]; depth++) installed += installCost(price, depth);
	}
	return adjustedHull(BARE_HULL_VALUES[frame], build) + Math.round(installed / 2);
};

export interface WorkshopPlan {
	readonly tuning: Tuning;
	readonly remove: readonly number[];
	readonly repair: readonly number[];
	readonly install: readonly Enhancement[];
}
const slotList = function (value: unknown): value is readonly number[] {
	return Array.isArray(value) && value.length <= 5 && value.every(Number.isInteger);
};
export const isWorkshopPlan = function (value: unknown): value is WorkshopPlan {
	return !!value && typeof value === 'object' && 'tuning' in value && isTuning(value.tuning)
		&& 'remove' in value && slotList(value.remove) && 'repair' in value && slotList(value.repair)
		&& 'install' in value && Array.isArray(value.install) && value.install.length <= 5 && value.install.every(isEnhancement);
};
export const newPlan = function (mech: OwnedMech): WorkshopPlan {
	return { tuning: mech.build.tuning, install: [], remove: [], repair: [] };
};
// Physically move each copy between the hold, work order, and rig. Identical copies
// are interchangeable, but a single stored item cannot fill two slots or jobs.
export const reserveGear = function (stores: readonly Enhancement[], install: readonly Enhancement[]) {
	const spare = [...stores];
	for (const item of install) {
		const index = spare.findIndex(function (other) { return sameGear(other, item); });
		if (index < 0) return undefined;
		spare.splice(index, 1);
	}
	return spare;
};

export const quoteWorkshop = function (mech: OwnedMech, plan: WorkshopPlan) {
	const { build } = mech;
	const price = getFrame(rigFrameId(mech.frameId)).price;
	const { tuning, install, remove, repair } = plan;
	const touched = [...remove, ...repair];
	if (!isWorkshopPlan(plan) || new Set(touched).size !== touched.length
		|| touched.some(function (slot) { return !build.equipment[slot]; })
		|| repair.some(function (slot) { return build.equipment[slot]?.condition !== 'damaged'; })
		|| install.some(function (item) { return item.condition === 'destroyed'; })) return undefined;
	const lines: { description: string; cost: number; days: number }[] = [];
	for (const stat of TUNING_ATTRIBUTES) {
		const current = build.tuning[stat], target = tuning[stat];
		for (let depth = current; depth > target; depth--) {
			lines.push({ description: `Remove ${STAT_NAMES[stat]} ${depth}`, cost: Math.round(installCost(price, depth) / 2), days: depth });
		}
		for (let depth = current + 1; depth <= target; depth++) {
			lines.push({ description: `Install ${STAT_NAMES[stat]} ${depth}`, cost: installCost(price, depth), days: depth });
		}
	}
	const released: Enhancement[] = [];
	const equipment = build.equipment.flatMap(function (item, slot): Enhancement[] {
		if (remove.includes(slot)) {
			const scrap = item.condition === 'destroyed';
			lines.push({ description: `${scrap ? 'Scrap' : 'Remove'} ${gearName(item)}`, cost: Math.round(gearValue(item) * .05), days: 1 });
			if (!scrap) released.push(item);
			return [];
		}
		if (repair.includes(slot)) {
			lines.push({ description: `Repair ${gearName(item)}`, cost: Math.round(gearValue(item) * .6), days: 1 });
			return [{ ...item, condition: 'functional' }];
		}
		return [item];
	});
	for (const item of install) {
		lines.push({ description: `Install ${gearName(item)}`, cost: Math.round(gearValue(item) * .1), days: 1 });
		equipment.push(item);
	}
	const target = { ...build, tuning, equipment };
	if (!isRigBuild(target)) return undefined;
	const reserves = mech.reserves.map(function (rounds, slot) {
		const weapon = mech.loadout[slot];
		return weapon ? Math.min(rounds, reserveCapacity(weapon, target)) : 0;
	});
	const cost = lines.reduce(function (sum, line) { return sum + line.cost; }, 0);
	const days = lines.reduce(function (sum, line) { return sum + line.days; }, 0);
	return { lines, cost, days, released, target, reserves };
};
