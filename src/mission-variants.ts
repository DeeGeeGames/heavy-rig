import type { Contract, MissionKind } from './campaign-types';
import { TRANSFER_TITLE, transferBriefing } from './commander-transfer';
import { RESERVE_BRIEFING, RESERVE_TITLE } from './recovery-reserve';
import { WARZONE_TITLE, warzoneBriefing } from './warzone';

// The board, saved agreements and Instant Action use the same variant terms.
export const MISSION_VARIANTS = [
	{ kind: 'recovery', flag: 'reserveFlight', choice: 'reserve-recovery', label: 'reserve flight',
		salt: 0x52455356, title: RESERVE_TITLE, briefing: function () { return RESERVE_BRIEFING; } },
	{ kind: 'assassination', flag: 'commanderTransfer', choice: 'commander-transfer', label: 'commander transfer',
		salt: 0x54524e53, title: TRANSFER_TITLE, briefing: transferBriefing },
	{ kind: 'clearance', flag: 'warzone', choice: 'warzone', label: 'Warzone',
		salt: 0x5741525a, title: WARZONE_TITLE, briefing: warzoneBriefing },
] as const;

type MissionVariant = typeof MISSION_VARIANTS[number];
export type VariantFlags = Partial<Record<MissionVariant['flag'], boolean>>;
export type MissionChoice = MissionKind | MissionVariant['choice'];

export const variantForKind = function (kind: MissionKind) {
	return MISSION_VARIANTS.find(function (variant) { return variant.kind === kind; });
};

export const selectedVariant = function (terms: { kind: MissionKind } & VariantFlags) {
	const variant = variantForKind(terms.kind);
	return variant && terms[variant.flag] ? variant : undefined;
};

export const quoteVariant = function (contract: Contract, variant: MissionVariant): Contract {
	return { ...contract, [variant.flag]: true, title: variant.title, briefing: variant.briefing(contract.tier) };
};
