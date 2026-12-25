import { getWeapon } from './arsenal';
import type { Contract } from './campaign-types';
import { DOCTRINES } from './doctrine';
import type { EnemyRank } from './enemy-aim';
import { getFrame, type FrameId } from './frames';
import { stockPackage } from './hardpoints';
import { getContractTier } from './reputation';
import { ENHANCEMENT_KINDS, QUALITIES, RARITIES, TUNING_ATTRIBUTES, rollBuild, stackable, type Enhancement, type RigBuild } from './rigs';
import { mixSeed, randomSource } from './universe';

// Share a tier allowance across the roster. A larger patrol, more mounts,
// higher weapon grades, heavier armor and experienced pilots leave less room
// for installed upgrades. Unused capacity stays valuable to a salvage crew.
export const hostileBuild = function (contract: Contract, frame: FrameId, roster: number, count: number, rank: EnemyRank): RigBuild {
	const random = randomSource(mixSeed(mixSeed(contract.seed, roster + 1), 0x524947));
	const { tier } = contract;
	const skill = rank === 'veteran' ? 2 : rank === 'regular' ? 1 : 0;
	const kit = stockPackage(frame).loadout.map(getWeapon);
	const burden = Math.max(0, Math.floor((getFrame(frame).mass - 40) / 30))
		+ Math.max(0, kit.length - 2) + getContractTier(contract).weaponTier + skill;
	const allocation = 3 + tier * 3 - Math.floor(count / 3);
	let budget = Math.max(1, allocation - burden);
	// Higher-tier crews get more draws for their hull. Even an exceptional
	// low-tier roll must fit weapons, tuning and modules inside the allowance.
	let hull = rollBuild(random);
	for (let draw = 1; draw < Math.floor((tier + skill) / 3) + 1; draw++) {
		const alternate = rollBuild(random);
		if (RARITIES.indexOf(alternate.rarity) > RARITIES.indexOf(hull.rarity)) hull = alternate;
	}
	const tuning = { ...hull.tuning };
	const equipment: Enhancement[] = [];
	const simulator = contract.duel && contract.id === 'situation-sim';
	if (simulator) {
		equipment.push({ kind: 'boost', quality: 'Standard', condition: 'functional' });
		budget -= 5;
	}
	const available = ENHANCEMENT_KINDS.filter(function (kind) {
		if (kind === 'guidance') return kit.some(function (weapon) { return weapon.kind === 'missile'; });
		if (kind === 'ammo') return kit.some(function (weapon) { return weapon.ammunition; });
		return true;
	});
	const preferred = contract.nonState ? [] : DOCTRINES[contract.opponent].gear.filter(function (kind) { return available.includes(kind); });
	const choices = [...preferred, ...preferred, ...available];
	const rating = tier + skill;
	const goal = Math.min(hull.slots, Math.floor(1 + random() * rating / 3));
	for (let attempt = 0; attempt < 8 && equipment.length < goal && budget >= 2; attempt++) {
		const kind = choices[Math.floor(random() * choices.length)];
		if (!kind || !stackable(kind) && equipment.some(function (item) { return item.kind === kind; })) continue;
		const ceiling = budget - (kind === 'boost' ? 5 : 2);
		if (ceiling < 0) continue;
		const quality = Math.min(2, ceiling, Math.floor(random() ** 1.4 * (rating / 3 + .4)));
		equipment.push({ kind, quality: QUALITIES[quality] ?? 'Standard', condition: 'functional' });
		budget = ceiling - quality;
	}
	let attribute = TUNING_ATTRIBUTES[Math.floor(random() * TUNING_ATTRIBUTES.length)] ?? 'mobility';
	for (let point = 0; point < hull.points; point++) {
		const options = TUNING_ATTRIBUTES.filter(function (key) { return tuning[key] < 5 && tuning[key] + 1 <= budget; });
		if (!options.includes(attribute) || random() < .25) attribute = options[Math.floor(random() * options.length)] ?? attribute;
		if (!options.includes(attribute)) break;
		budget -= ++tuning[attribute];
	}
	return { ...hull, tuning, equipment };
};
