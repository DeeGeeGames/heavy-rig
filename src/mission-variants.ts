import type { Contract, MissionKind } from './campaign-types';
import { TRANSFER_TITLE, transferBriefing } from './commander-transfer';
import { RESERVE_BRIEFING, RESERVE_TITLE } from './recovery-reserve';
import { WARZONE_TITLE, warzoneBriefing } from './warzone';
import { mixSeed } from './universe';
import { duelBriefing } from './duel';
import { supplyLinesBriefing } from './raid-support';

// The board, saved agreements and Instant Action use the same variant terms.
export const MISSION_VARIANTS = [
	{ kind: 'raid', flag: 'supplyLines', choice: 'supply-lines', label: 'supply lines',
		salt: 0x53555050, title: 'Cut the supply lines', briefing: supplyLinesBriefing },
	{ kind: 'recovery', flag: 'reserveFlight', choice: 'reserve-recovery', label: 'reserve flight',
		salt: 0x52455356, title: RESERVE_TITLE, briefing: function () { return RESERVE_BRIEFING; } },
	{ kind: 'assassination', flag: 'commanderTransfer', choice: 'commander-transfer', label: 'commander transfer',
		salt: 0x54524e53, title: TRANSFER_TITLE, briefing: transferBriefing },
	{ kind: 'clearance', flag: 'warzone', choice: 'warzone', label: 'Warzone',
		salt: 0x5741525a, title: WARZONE_TITLE, briefing: warzoneBriefing },
	{ kind: 'clearance', flag: 'duel', choice: 'duel', label: 'Duel',
		salt: 0x4455454c, title: 'Duel at the crossroads', briefing: duelBriefing },
] as const;

type MissionVariant = typeof MISSION_VARIANTS[number];
export type VariantFlags = Partial<Record<MissionVariant['flag'], boolean>>;
export type MissionChoice = MissionKind | MissionVariant['choice'];

export const variantsForKind = function (kind: MissionKind) {
	return MISSION_VARIANTS.filter(function (variant) { return variant.kind === kind; });
};

export const selectedVariant = function (terms: { kind: MissionKind } & VariantFlags) {
	return MISSION_VARIANTS.find(function (variant) { return variant.kind === terms.kind && terms[variant.flag]; });
};

export const quoteVariant = function (contract: Contract, variant: MissionVariant): Contract {
	return { ...contract, [variant.flag]: true, title: variant.title, briefing: variant.briefing(contract.tier, contract) };
};

export const quoteBoardVariant = function (contract: Contract, openingDuel: boolean): Contract {
	const variant = variantsForKind(contract.kind).find(function (entry) {
		// A lone rival only fits quiet ground. Never drop paid territorial reinforcements.
		if (entry.flag === 'duel' && (contract.risk?.zone !== 'friendly' || contract.tier > 2)) return false;
		return openingDuel ? entry.flag === 'duel' : mixSeed(contract.seed, entry.salt) % 3 === 0;
	});
	return variant ? quoteVariant(contract, variant) : contract;
};
