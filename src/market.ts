import { DOCTRINES } from './doctrine';
import { ENHANCEMENT_KINDS, RARITIES, RIG_BANDS, rollBuild, TUNING_ATTRIBUTES, type Enhancement, type EnhancementKind, type RigBuild } from './rigs';
import { gearTotal, gearValue, tunedHull } from './workshop';
import { getWeapon, WEAPON_MODELS, WEAPON_TIERS, weaponIdForTier, type WeaponId } from './arsenal';
import type { Campaign } from './campaign';
import { MERIDIAN_RESCUE } from './contract-chains';
import { hullRepairCost, WEAPON_PRICES } from './equipment-prices';
import { getFrame, PLAYABLE_FRAMES, type FrameId } from './frames';
import { getHardpoints, stockReserve } from './hardpoints';
import { companyRank, unlockedMissionTier } from './reputation';
import { getPlanet, getSystemIntel, mixSeed, randomSource } from './universe';
import { localCommerce, localRepairPercent, priceAtPercent } from './faction-standing';

// Group by undiscounted chassis price so condition and installed weapons never
// move a rig into an earlier band. The most expensive band opens at rank 9 of 15.
const MARKET_BANDS = [
	{ rank: 1, maxPrice: 11_400 },
	{ rank: 3, maxPrice: 12_600 },
	{ rank: 6, maxPrice: 13_800 },
	{ rank: 9, maxPrice: Infinity },
] as const;
const marketRandom = function (campaign: Campaign, channel: string) {
	let seed = mixSeed(campaign.seed, campaign.boardRevision);
	for (const character of `${campaign.planetId}/${channel}`) seed = mixSeed(seed, character.charCodeAt(0));
	return randomSource(seed);
};
const doctrine = function (campaign: Campaign) { return DOCTRINES[getSystemIntel(campaign, campaign.planetId).owner]; };
const pick = function <T>(pool: readonly T[], count: number, random: () => number, favored?: (item: T) => boolean): T[] {
	return pool.map(function (value) { return { value, roll: random() ** (favored?.(value) ? 1.75 : 1) }; })
		.sort(function (left, right) { return left.roll - right.roll; })
		.slice(0, count).map(function ({ value }) { return value; });
};
export const getMarketFrames = function (campaign: Campaign) {
	const rank = companyRank(campaign);
	const active = MARKET_BANDS.filter(function (band) { return band.rank <= rank; });
	const ceiling = active.at(-1)?.maxPrice ?? MARKET_BANDS[0].maxPrice;
	const previous = active.at(-2)?.maxPrice;
	const random = marketRandom(campaign, 'rigs');
	const preferences = doctrine(campaign);
	const eligible = PLAYABLE_FRAMES.filter(function (frame) { return frame.price <= ceiling; });
	const featured = previous === undefined ? [] : [
		...pick(eligible.filter(function (frame) { return frame.price > previous; }), 2, random),
		...pick(eligible.filter(function (frame) { return frame.price <= MARKET_BANDS[0].maxPrice; }), 1, random),
	];
	return [...featured, ...pick(eligible.filter(function (frame) { return !featured.includes(frame); }), (previous === undefined ? 4 : 6) - featured.length, random, function (item) { return preferences.chassis.includes(item.chassisId); })]
		.sort(function (left, right) { return left.price - right.price; });
};
export const getMarketWeapons = function (campaign: Campaign) {
	const grade = unlockedMissionTier(campaign).weaponTier;
	const random = marketRandom(campaign, 'weapons');
	const featured = (['ballistic', 'energy', 'launcher'] as const).flatMap(function (family) {
		return pick(WEAPON_MODELS.filter(function (model) { return model.family === family; }), 1, random);
	});
	const preferences = doctrine(campaign);
	const stocked = new Set([...featured, ...pick(WEAPON_MODELS.filter(function (model) { return !featured.includes(model); }), 8 - featured.length, random, function (item) { return preferences.weapons.includes(item.modelId); })]);
	const meridian = campaign.planetId === 'meridian' && campaign.story?.completed.includes(MERIDIAN_RESCUE);
	const specialist = meridian && campaign.meridian?.verdict === 'accord';
	if (meridian) {
		for (const model of WEAPON_MODELS) {
			if (model.modelId === 'laser' || model.modelId === 'pulse-laser' || specialist && model.family === 'energy') stocked.add(model);
		}
	}
	const nextGrade = WEAPON_TIERS.find(function (entry) { return entry.tier === grade + 1; })?.tier ?? grade;
	return WEAPON_MODELS.filter(function (model) { return stocked.has(model); })
		.map(function (model) { return getWeapon(weaponIdForTier(model.modelId, specialist && model.family === 'energy' ? nextGrade : grade)); });
};

export const weaponOfferPrice = function (weapon: WeaponId, pricePercent: number, campaign: Campaign): number {
	const local = doctrine(campaign).weapons.includes(getWeapon(weapon).modelId);
	return priceAtPercent(WEAPON_PRICES[weapon], Math.max(50, pricePercent * (local ? .95 : 1)));
};

const regionalSupply = function (campaign: Campaign) {
	const { economy } = getPlanet(campaign.planetId);
	const { intensity, owner } = getSystemIntel(campaign, campaign.planetId);
	const preferences = DOCTRINES[owner];
	const localBonus = (economy === 'industry' || economy === 'relay' ? .13 : 0) + (intensity >= 70 ? .2 : 0);
	const qualityOdds = function (kind: EnhancementKind) {
		return .025 + (preferences.gear.includes(kind) ? .22 : 0) + localBonus;
	};
	return { preferences, qualityOdds };
};
export const getMarketEnhancements = function (campaign: Campaign) {
	const { pricePercent } = localCommerce(campaign);
	if (pricePercent === null || campaign.transit) return [];
	const random = marketRandom(campaign, 'gear');
	const { preferences, qualityOdds } = regionalSupply(campaign);
	return ENHANCEMENT_KINDS.flatMap(function (kind) {
		const odds = qualityOdds(kind);
		const items: Enhancement[] = [{ kind, quality: 'Standard', condition: 'functional' }];
		if (random() < odds + .25) items.push({ kind, quality: 'Improved', condition: 'functional' });
		if (random() < odds) items.push({ kind, quality: 'Advanced', condition: 'functional' });
		return items.map(function (item) {
			const local = preferences.gear.includes(kind);
			const price = priceAtPercent(gearValue(item), Math.max(55, pricePercent * (local ? .9 : 1)));
			return { item, price };
		});
	});
};

export interface FrameOffer {
	readonly build: RigBuild;
	readonly factory: boolean;
	readonly frameId: FrameId;
	readonly integrity: number;
	readonly restorationCost: number;
	readonly loadout: readonly WeaponId[];
	readonly reserves: readonly number[];
	readonly price: number;
}
const loadedMass = function (frame: FrameId, slot: number, id: WeaponId): number {
	const weapon = getWeapon(id);
	return weapon.mass + (weapon.ammunition ? weapon.ammunition.mass * stockReserve(frame, slot, id) : 0);
};
// Purchasing advances only this model's serial. A jump, settled contract or
// grade unlock refreshes the catalogue. Browsing and reloading never roll stock.
export const getRigEquipment = function (campaign: Campaign, frameId: FrameId) {
	const frame = getFrame(frameId); const ceiling = unlockedMissionTier(campaign).weaponTier;
	const serial = campaign.marketSerial?.[frameId] ?? 0;
	let seed = serial ? mixSeed(campaign.seed, serial) : campaign.seed;
	for (const character of `${campaign.planetId}/${campaign.boardRevision}/${frameId}/${ceiling}`) seed = (Math.imul(seed, 31) + character.charCodeAt(0)) >>> 0;
	const random = randomSource(seed);
	const hardpoints = getHardpoints(frameId);
	let remainingMass = frame.recommendedMass * 1.1 - frame.mass;
	const loadout = hardpoints.map(function (hardpoint, slot) {
		const reservedMass = hardpoints.slice(slot + 1).reduce(function (sum, mount, index) { return sum + Math.min(...mount.weapons.map(function (id) { return loadedMass(frameId, slot + index + 1, id); })); }, 0);
		const candidates = hardpoint.weapons.filter(function (id) { return loadedMass(frameId, slot, id) + reservedMass <= remainingMass + 0.000001; });
		const model = candidates[Math.floor(random() * candidates.length)];
		if (!model) throw new RangeError(`No complete market loadout fits ${frameId}/${hardpoint.id}`);
		remainingMass -= loadedMass(frameId, slot, model);
		const tier = ceiling > 0 && random() < .3 ? WEAPON_TIERS.find(function (entry) { return entry.tier === ceiling - 1; })?.tier ?? 0 : ceiling;
		return weaponIdForTier(model, tier);
	});
	return { loadout, reserves: loadout.map(function (weapon, slot) { return stockReserve(frameId, slot, weapon); }) };
};
export const regionalBuild = function (campaign: Campaign, random: () => number): RigBuild {
	const economy = getPlanet(campaign.planetId).economy;
	const first = rollBuild(random);
	const bias = economy === 'industry' ? .8 : economy === 'trade' ? .4 : economy === 'remote' ? -.7 : 0;
	if (random() >= Math.abs(bias)) return first;
	const second = rollBuild(random);
	return (RARITIES.indexOf(second.rarity) - RARITIES.indexOf(first.rarity)) * bias > 0 ? second : first;
};
const modifiedBuild = function ({ preferences, qualityOdds }: ReturnType<typeof regionalSupply>, build: RigBuild, random: () => number): RigBuild {
	const stat = TUNING_ATTRIBUTES[Math.floor(random() * TUNING_ATTRIBUTES.length)] ?? 'mobility';
	const depth = 1 + Math.floor(random() * Math.min(5, build.points));
	const count = 1 + Math.floor(random() * build.slots);
	const kinds = pick(ENHANCEMENT_KINDS, count, random, function (kind) { return preferences.gear.includes(kind); });
	const equipment = kinds.map(function (kind): Enhancement {
		const quality = random() < qualityOdds(kind) ? 'Advanced' : random() < .35 ? 'Improved' : 'Standard';
		return { kind, quality, condition: random() < .25 ? 'damaged' : 'functional' };
	});
	return { ...build, tuning: { ...build.tuning, [stat]: depth }, equipment };
};
export const getFrameOffer = function (campaign: Campaign, frameId: FrameId, pricePercent = localCommerce(campaign).pricePercent ?? 100): FrameOffer {
	const frame = getFrame(frameId);
	const equipment = getRigEquipment(campaign, frameId);
	const equipmentPrice = equipment.loadout.reduce(function (sum, id) { return sum + WEAPON_PRICES[id]; }, 0);
	const random = marketRandom(campaign, `hull/${frameId}/${campaign.marketSerial?.[frameId] ?? 0}`);
	const empty = regionalBuild(campaign, random);
	const factory = random() < .45;
	const supply = regionalSupply(campaign);
	const build = factory ? empty : modifiedBuild(supply, empty, random);
	const integrity = factory ? 100 : 30 + Math.floor(random() * 66);
	const baseRestoration = hullRepairCost(frame.price, integrity);
	const restorationCost = priceAtPercent(baseRestoration, localRepairPercent(campaign, pricePercent));
	const hull = tunedHull(frameId, build);
	const extras = equipmentPrice + gearTotal(build);
	const local = supply.preferences.chassis.includes(frame.chassisId);
	const sticker = priceAtPercent(hull + extras - baseRestoration, pricePercent * (local ? .95 : 1));
	// Even at the deepest discount, stripping and repairing cannot beat the
	// dealer. The floor covers *intact* resale, including all loose hardware.
	const floor = Math.ceil(hull * RIG_BANDS[build.rarity].resale / 100 + extras / 2);
	return { frameId, build, factory, integrity, restorationCost, ...equipment, price: Math.max(floor, sticker) };
};
