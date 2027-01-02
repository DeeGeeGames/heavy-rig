import { createWeaponRecord, getWeaponTier, type WeaponId, type WeaponModelId } from './arsenal';
import type { FrameId } from './frames';

const MODEL_PRICES: Readonly<Record<WeaponModelId, number>> = {
	scattergun: 950, 'pulse-laser': 800, 'plasma-cannon': 1400,
	'machine-gun': 500, autocannon: 750, laser: 800, 'stream-rockets': 850,
	'stream-rockets-4': 1700, 'stream-rockets-6': 2550, 'stream-missiles-4': 2000, 'stream-missiles-6': 3000,
	'cluster-rockets-4': 2400, 'cluster-rockets-6': 3600, 'cluster-missiles-4': 2800, 'cluster-missiles-6': 4200,
	'stream-missiles': 1000, 'cluster-rockets': 1200, 'cluster-missiles': 1400, ppc: 1500,
};
export const WEAPON_PRICES: Readonly<Record<WeaponId, number>> = createWeaponRecord(function (weapon) {
	return Math.round(MODEL_PRICES[weapon.modelId] * getWeaponTier(weapon.tier).price);
});
// Intact hulls, originally valued by taking the tier-zero kit out of the package price.
// Refits, dealer rolls and changes to weapon prices do not revalue the hull.
export const BARE_HULL_VALUES: Readonly<Record<FrameId, number>> = {
	kestrel: 7000, 'kestrel-b': 7700, 'kestrel-c': 7300,
	warden: 6900, 'warden-b': 7650, 'warden-c': 8350,
	maul: 9200, 'maul-b': 12100, 'maul-c': 11900,
	longbow: 10500, 'longbow-b': 11450, 'longbow-c': 10900,
	morrow: 7400, 'morrow-b': 11500, 'morrow-c': 10700, 'morrow-saturation': 6600, 'morrow-pursuer': 11600,
	rook: 8900, 'rook-b': 9400, 'rook-c': 9650, 'rook-lancer': 9000, 'rook-escort': 9500,
	bastion: 14100, 'bastion-b': 12800, 'bastion-c': 14450,
	harrow: 15150, 'harrow-b': 15650, 'harrow-c': 16250,
	specter: 10300, 'specter-b': 11200, 'specter-c': 10800,
	blackstep: 12250, 'blackstep-b': 8850, 'blackstep-c': 13750,
	sidelifter: 10050, 'sidelifter-b': 9300, 'sidelifter-c': 10100,
};
export const hullRepairCost = function (chassisPrice: number, integrity: number): number {
	return Math.ceil(integrity === 0 ? chassisPrice / 2 : chassisPrice * (100 - integrity) * 3 / 1000);
};
