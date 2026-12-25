import { getWeapon, weaponIdForTier, type WeaponId, type WeaponTier } from './arsenal';
import type { Campaign, PlannedOperation } from './campaign';
import type { Contract } from './campaign-types';
import { MERIDIAN_FREIGHT } from './contract-chains';
import { updateCarrier, type CarrierId } from './carriers';
import { includeLoadout, isSortieSquad, nextRigId, type DeployedPilot } from './company';
import { hullRepairCost, WEAPON_PRICES } from './equipment-prices';
import { getFrame, type FrameId } from './frames';
import { stockPackage } from './hardpoints';
import { salvageBuild, salvageLead } from './missions';
import { getContractTier } from './reputation';
import { isRigId, RIG_BANDS, rigFrameId, rigName, rollBuild, type RigBuild, type RigId } from './rigs';
import { gearTotal, tunedHull } from './workshop';
import { CARRIER_RIG_BERTHS } from './transports';
import { mixSeed, randomSource } from './universe';

// The board quote is immutable. An absent rider preserves existing agreements.
export type ContractTerms = 'salvage' | 'cover';
export type TermsReceipt =
	| { kind: 'cover'; reimbursement: number }
	| { kind: 'gear'; weapon: WeaponId }
	| { kind: 'rig'; rigId: RigId; integrity: number }
	| { kind: 'full' };

export const validContractTerms = function (value: unknown, contract: Contract): value is ContractTerms | undefined {
	return value === undefined || (value === 'salvage' || value === 'cover') && (contract.id.startsWith('mission:') || contract.id === MERIDIAN_FREIGHT);
};

export const setContractTerms = function (campaign: Campaign, contractId: string, terms: ContractTerms | undefined): Campaign {
	const operation = campaign.operations?.find(function (entry) { return entry.contract.id === contractId; });
	if (!operation || campaign.active || campaign.deployed || campaign.events?.pending || terms === operation.terms || !validContractTerms(terms, operation.contract)) return campaign;
	return { ...campaign, operations: campaign.operations?.map(function (entry) { return entry === operation ? { ...entry, terms } : entry; }) };
};

const fittedPackage = function (frame: FrameId, tier: WeaponTier) {
	const { loadout, reserves } = stockPackage(frame);
	return { loadout: loadout.map(function (weapon) { return weaponIdForTier(getWeapon(weapon).modelId, tier); }), reserves };
};

export const addRecoveredRig = function (campaign: Campaign, shipId: CarrierId, frame: FrameId, integrity: number, tier: WeaponTier = 0, recoveredBuild?: RigBuild): Campaign {
	if (!Number.isFinite(integrity) || integrity <= 0 || integrity > 100) return campaign;
	return updateCarrier(campaign, shipId, function (local) {
		const loaner = shipId === 'wayfarer' && campaign.sponsorship && campaign.sponsorship.kind !== 'travel';
		const berths = local.fleet.length - Number(Boolean(loaner));
		if (berths >= CARRIER_RIG_BERTHS) return local;
		const build = recoveredBuild ?? rollBuild(randomSource(mixSeed(campaign.seed, campaign.day + berths)));
		const rig = { frameId: nextRigId(local, frame), build, integrity, ...fittedPackage(frame, tier) };
		const inventory = includeLoadout(local.inventory, rig.loadout);
		return !inventory ? local : { ...local, inventory, fleet: [...local.fleet, rig], selectedFrame: local.fleet.length ? local.selectedFrame : rig.frameId };
	});
};

// Pick a valuable mount the contract can actually pay for. A whole chassis is
// in the pool only when victory requires clearing its unit from the field.
const salvageQuote = function (contract: Contract) {
	if (contract.id === MERIDIAN_FREIGHT) {
		return { weapon: weaponIdForTier('machine-gun', 1), frame: undefined, tier: 1 as const, base: contract.reward - 350 };
	}
	const { frameId, kind } = salvageLead(contract);
	const tier = getContractTier(contract).weaponTier;
	const vehicleGear = weaponIdForTier(kind === 'tank' ? 'autocannon' : 'machine-gun', tier);
	const arms = frameId ? fittedPackage(frameId, tier).loadout : [vehicleGear];
	const weapon = arms.reduce(function (best, candidate) {
		const price = WEAPON_PRICES[candidate];
		if (WEAPON_PRICES[best] > contract.reward) return price < WEAPON_PRICES[best] ? candidate : best;
		return price > WEAPON_PRICES[best] && price <= contract.reward ? candidate : best;
	}, arms[0] ?? vehicleGear);
	const frame = contract.kind === 'assassination' || contract.kind === 'defend' || contract.kind === 'clearance' && !contract.warzone ? frameId : undefined;
	// Price the expected incremental resale over a single weapon at average
	// recovery integrity. Field criticals can lower the actual equipment return.
	const build = frame && salvageBuild(contract);
	const hull = frame && build ? Math.max(0, tunedHull(frame, build) - hullRepairCost(getFrame(frame).price, 35))
		* RIG_BANDS[build.rarity].resale / 100 : 0;
	const extras = build ? gearTotal(build) + arms.reduce(function (sum, arm) { return sum + WEAPON_PRICES[arm]; }, 0) - WEAPON_PRICES[weapon] : 0;
	const price = Math.round(Math.min(contract.reward * .75, WEAPON_PRICES[weapon] * .65 + .2 * (hull + extras / 2)));
	return { weapon, frame, tier, base: contract.reward - price };
};

const recovery = function (contract: Contract) {
	const { frame, weapon, tier } = salvageQuote(contract);
	const random = randomSource(mixSeed(contract.seed, 0x53414c56));
	return frame && random() < .2 ? { frame, tier, integrity: 25 + Math.floor(random() * 21) } : { weapon };
};

const coverLimit = function (contract: Contract): number { return Math.floor(contract.reward / 2); };
const coverPayment = function (contract: Contract, squad: readonly DeployedPilot[]): number {
	const damage = squad.reduce(function (sum, member) {
		const price = getFrame(rigFrameId(member.frameId)).price;
		return sum + hullRepairCost(price, member.integrity) - hullRepairCost(price, member.startingIntegrity);
	}, 0);
	return Math.min(coverLimit(contract), Math.floor(damage / 2));
};

export const baseReward = function ({ contract, terms }: Pick<PlannedOperation, 'contract' | 'terms'>): number {
	if (terms === 'salvage') return salvageQuote(contract).base;
	return terms === 'cover' ? Math.round(contract.reward * .85) : contract.reward;
};
export const termsReward = function (contract: Contract, receipt: TermsReceipt | undefined): number {
	if (!receipt || receipt.kind === 'full') return contract.reward;
	if (receipt.kind === 'cover') return baseReward({ contract, terms: 'cover' }) + receipt.reimbursement;
	return baseReward({ contract, terms: 'salvage' });
};

// Only the single campaign settlement transaction credits cash, applies debt
// and closes the posting. The goods go directly to the operating carrier.
export const settleTerms = function (campaign: Campaign, shipId: CarrierId, contract: Contract, terms: ContractTerms | undefined, won: boolean, squad: readonly DeployedPilot[] | undefined, recoveredBuild?: RigBuild): {
	campaign: Campaign; reward: number; receipt?: TermsReceipt;
} {
	if (!won || !terms || !squad || !validContractTerms(terms, contract)) return { campaign, reward: won ? contract.reward : 0 };
	if (terms === 'cover') {
		const receipt = { kind: 'cover', reimbursement: coverPayment(contract, squad) } as const;
		return { campaign, receipt, reward: termsReward(contract, receipt) };
	}
	const item = recovery(contract);
	const next = item.frame ? addRecoveredRig(campaign, shipId, item.frame, item.integrity, item.tier, recoveredBuild ?? salvageBuild(contract))
		: updateCarrier(campaign, shipId, function (local) {
			const inventory = includeLoadout(local.inventory, [item.weapon]);
			return inventory ? { ...local, inventory } : local;
		});
	const receipt: TermsReceipt = campaign === next ? { kind: 'full' } : item.frame
		? { kind: 'rig', rigId: nextRigId(campaign, item.frame), integrity: item.integrity } : { kind: 'gear', weapon: item.weapon };
	return { campaign: next, receipt, reward: termsReward(contract, receipt) };
};

export const validTermsReceipt = function (value: unknown, contract: Contract, won: boolean, squad: unknown): value is TermsReceipt | undefined {
	if (value === undefined) return true;
	if (!won || !isSortieSquad(squad) || !value || typeof value !== 'object' || !('kind' in value) || !validContractTerms('salvage', contract)) return false;
	if (value.kind === 'cover') return 'reimbursement' in value && value.reimbursement === coverPayment(contract, squad);
	if (value.kind === 'full') return true;
	const item = recovery(contract);
	if (item.frame) return value.kind === 'rig' && 'integrity' in value && value.integrity === item.integrity
		&& 'rigId' in value && isRigId(value.rigId) && rigFrameId(value.rigId) === item.frame;
	return value.kind === 'gear' && 'weapon' in value && value.weapon === item.weapon;
};

const credits = function (amount: number): string { return `${amount.toLocaleString()} CR`; };
export const receiptText = function (receipt: TermsReceipt): string {
	switch (receipt.kind) {
		case 'cover': return `Damage cover · ${credits(receipt.reimbursement)} earned for new damage. Repairs require Engineering.`;
		case 'gear': return `Salvaged ${getWeapon(receipt.weapon).name} · Available in stores for refit or sale.`;
		case 'rig': return `Recovered ${rigName(receipt.rigId)} · ${receipt.integrity}% integrity. Inspect surviving equipment and repair in Engineering.`;
		case 'full': return 'Salvage declined · No room aboard. Full cash rate restored.';
	}
};

export const termsSummary = function (operation: PlannedOperation): string {
	const { contract, terms } = operation;
	const cash = credits(baseReward(operation));
	if (terms === 'cover') return `${cash} + up to ${credits(coverLimit(contract))} damage cover`;
	if (terms === 'salvage') {
		const { frame, weapon } = salvageQuote(contract);
		const build = frame && salvageBuild(contract);
		return `${cash} + ${getWeapon(weapon).name}${frame ? ` or damaged ${build?.rarity} ${rigName(frame)} with surviving gear (20%)` : ''}`;
	}
	return cash;
};
