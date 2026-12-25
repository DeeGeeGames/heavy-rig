import { QUALITIES, tuningBonus, type Enhancement, type RigBuild } from './rigs';
import { getFrame, type FrameDefinition, type FrameId } from './frames';

const base = {
	armor: 1, cooling: 1, mobility: 1, fireRate: 1, ammo: 1, radar: 1, boost: 0,
	spread: 1, tracking: 1, recoil: 1, coolant: 0, ecm: 0, ecmRadius: 0,
};

const computed = new WeakMap<RigBuild, Readonly<typeof base>>();

// All bonuses are fractions of the original chassis or weapon value. Each
// workshop edit or equipment critical replaces the immutable build.
export const rigStats = function (build?: RigBuild): Readonly<typeof base> {
	if (!build) return base;
	const cached = computed.get(build);
	if (cached) return cached;
	const { tuning, equipment } = build;
	const stats = { ...base,
		armor: 1 + tuningBonus(tuning.armor), cooling: 1 + tuningBonus(tuning.cooling),
		mobility: 1 + tuningBonus(tuning.mobility), fireRate: 1 + tuningBonus(tuning.fireRate),
	};
	for (const item of equipment) {
		if (item.condition === 'destroyed') continue;
		const quality = QUALITIES.indexOf(item.quality);
		const effect = item.condition === 'damaged' ? .5 : 1;
		switch (item.kind) {
			case 'ammo': stats.ammo += (.15 + .1 * quality) * effect; break;
			case 'sinks': stats.cooling += .05 * (1 + quality) * effect; break;
			case 'plating': stats.armor += .05 * (1 + quality) * effect; break;
			case 'radar': stats.radar += .1 * (1 + quality) * effect; break;
			case 'boost': stats.boost = (1 + .15 * quality) * effect; break;
			case 'targeting': stats.spread -= (.15 + .1 * quality) * effect; break;
			case 'guidance': stats.tracking += (.15 + .1 * quality) * effect; break;
			case 'stabilizers': stats.recoil -= (.2 + .15 * quality) * effect; break;
			case 'coolant': stats.coolant = (.5 + .25 * quality) * effect; break;
			case 'ecm':
				stats.ecm = .25 * (1 + quality) * effect;
				stats.ecmRadius = (100 + 50 * quality) * effect;
				break;
		}
	}
	computed.set(build, stats);
	return stats;
};

const frames = new WeakMap<RigBuild, FrameDefinition>();
export const rigFrame = function (id: FrameId, build?: RigBuild) {
	if (!build) return getFrame(id);
	const cached = frames.get(build);
	if (cached?.id === id) return cached;
	const frame = getFrame(id);
	const { mobility, cooling, recoil } = rigStats(build);
	const effective = mobility === 1 && cooling === 1 && recoil === 1 ? frame : {
		...frame, speed: frame.speed * mobility, reverseSpeed: frame.reverseSpeed * mobility,
		acceleration: frame.acceleration * mobility, turnRate: frame.turnRate * mobility,
		turretRate: frame.turretRate * mobility, cooling: frame.cooling * cooling, recoil: frame.recoil * recoil,
	};
	frames.set(build, effective);
	return effective;
};

export const damageEquipment = function (build: RigBuild, penetration: number, random: () => number): RigBuild {
	// Compounding survival means ten 1-point hits and one 10-point hit
	// have the same chance of at least one critical. Never hit a wreck.
	if (penetration <= 0 || random() >= 1 - .98 ** penetration) return build;
	const candidates = build.equipment.flatMap(function (item, index) { return item.condition === 'destroyed' ? [] : [index]; });
	const slot = candidates[Math.floor(random() * candidates.length)];
	if (slot === undefined) return build;
	return { ...build, equipment: build.equipment.map(function (item, index): Enhancement {
		return index === slot ? { ...item, condition: item.condition === 'functional' ? 'damaged' : 'destroyed' } : item;
	}) };
};
