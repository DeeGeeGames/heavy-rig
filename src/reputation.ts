import type { WeaponTier } from './arsenal';

export type MissionTier = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10;
export const FIRST_RIG_TIER = 3;
export const FIRST_HEAVY_RIG_TIER = 7;
export interface ReputationState { readonly companyReputation: number }
export const MAX_COMPANY_REPUTATION = 1_000_000_000;
export const REPUTATION_RANKS = [0, 400, 1_000, 1_800, 2_800, 4_000, 5_600, 7_600, 10_000, 12_800, 16_000, 20_000, 24_800, 30_400, 36_800] as const;
export interface MissionTierDefinition {
	readonly tier: MissionTier;
	readonly name: string;
	readonly rank: number;
	readonly weaponTier: WeaponTier;
	readonly standing: number;
	readonly reputation: number;
	readonly reward: number;
	readonly armor: number;
	readonly tankArmor?: number;
	readonly commanderHp?: number;
	readonly objectiveHp: number;
	readonly assault: number;
	readonly patrol: number;
	readonly opposition: string;
}
export const MISSION_TIERS: readonly MissionTierDefinition[] = [
	{ tier: 1, name: 'Local', rank: 1, weaponTier: 0, standing: -100, reputation: 50, reward: 1, armor: .6, objectiveHp: 2000, assault: 6, patrol: 4, opposition: 'Helicopter patrols. No hostile rigs.' },
	{ tier: 2, name: 'Patrolled', rank: 2, weaponTier: 0, standing: -35, reputation: 65, reward: 1.25, armor: .65, tankArmor: .52, objectiveHp: 2250, assault: 7, patrol: 4, opposition: 'Helicopters and armored tanks. No hostile rigs.' },
	{ tier: 3, name: 'Frontier', rank: 3, weaponTier: 1, standing: -15, reputation: 90, reward: 1.6, armor: .88, objectiveHp: 2500, assault: 8, patrol: 5, opposition: 'Light scout rigs join helicopter-supported patrols.' },
	{ tier: 4, name: 'Contested', rank: 4, weaponTier: 1, standing: -8, reputation: 115, reward: 2, armor: .94, tankArmor: .52, objectiveHp: 2750, assault: 9, patrol: 5, opposition: 'Scout rigs operate with tank and helicopter support.' },
	{ tier: 5, name: 'Veteran', rank: 6, weaponTier: 2, standing: 0, reputation: 150, reward: 2.5, armor: 1, objectiveHp: 3000, assault: 10, patrol: 6, opposition: 'Light and line rigs with tank or helicopter escorts.' },
	{ tier: 6, name: 'Reinforced', rank: 7, weaponTier: 2, standing: 4, reputation: 185, reward: 3.2, armor: 1.07, objectiveHp: 3250, assault: 10, patrol: 6, opposition: 'Line-led patrols backed by tanks and scout rigs.' },
	{ tier: 7, name: 'Heavy', rank: 9, weaponTier: 3, standing: 8, reputation: 230, reward: 4.05, armor: 1.16, objectiveHp: 3450, assault: 11, patrol: 7, opposition: 'Heavy and line rigs with tank or missile VTOL support.' },
	{ tier: 8, name: 'Veteran Heavy', rank: 10, weaponTier: 3, standing: 14, reputation: 280, reward: 5.1, armor: 1.25, objectiveHp: 3650, assault: 12, patrol: 8, opposition: 'Heavy-led sections with line rigs, tanks and missile VTOLs.' },
	{ tier: 9, name: 'Elite', rank: 12, weaponTier: 4, standing: 20, reputation: 330, reward: 6.4, armor: 1.36, objectiveHp: 3850, assault: 12, patrol: 8, opposition: 'Heavy and line rigs carry Elite weapons with armored and air support.' },
	{ tier: 10, name: 'Legendary', rank: 15, weaponTier: 5, standing: 35, reputation: 450, reward: 8, armor: 1.5, objectiveHp: 4100, assault: 13, patrol: 9, opposition: 'Heavy-led sections field Exceptional weapons with missile VTOL or tank support.' },
];
export const isMissionTier = function (value: unknown): value is MissionTier {
	return MISSION_TIERS.some(function (entry) { return entry.tier === value; });
};
export const getMissionTier = function (tier: MissionTier): MissionTierDefinition {
	const definition = MISSION_TIERS.find(function (entry) { return entry.tier === tier; });
	if (!definition) throw new RangeError(`Unknown mission tier: ${tier}`);
	return definition;
};
type TierContract = { readonly id: string; readonly tier: MissionTier; readonly kind: string; readonly planetId: string };
export const getContractTier = function (contract: TierContract): MissionTierDefinition { return getMissionTier(contract.tier); };
export const missionTierPressure = function (contract: TierContract): number { return (contract.tier - 1) * 5 / 9; };
export const reputationChange = function (state: ReputationState & { peakReputation?: number }, tier: MissionTier, won: boolean, abandoned: boolean): number {
	const award = getMissionTier(tier).reputation;
	if (!won) return !state.companyReputation ? 0 : -Math.min(state.companyReputation, Math.ceil(award * (abandoned ? 1 : .5)));
	const gap = Math.max(0, (state.peakReputation ?? 0) - state.companyReputation);
	// Accelerate only the distance already travelled. A win crossing the peak
	// spends the corresponding fraction of its ordinary award on recovery.
	return Math.min(MAX_COMPANY_REPUTATION - state.companyReputation, award + Math.min(award, Math.floor(gap / 2)));
};
export const companyRank = function (state: ReputationState): number {
	return REPUTATION_RANKS.filter(function (threshold) { return state.companyReputation >= threshold; }).length;
};
export const unlockedMissionTier = function (state: ReputationState): MissionTierDefinition {
	return MISSION_TIERS.reduce(function (highest, entry) { return entry.rank <= companyRank(state) ? entry : highest; }, getMissionTier(1));
};
export const weaponUnlockRank = function (tier: WeaponTier): number {
	return MISSION_TIERS.find(function (entry) { return entry.weaponTier === tier; })?.rank ?? 1;
};
export const reputationProgress = function (state: ReputationState): string {
	const rank = companyRank(state); const next = REPUTATION_RANKS[rank];
	return next === undefined ? 'Maximum company rank' : `${state.companyReputation.toLocaleString()} / ${next.toLocaleString()} reputation · ${next - state.companyReputation} to rank ${rank + 1}`;
};
