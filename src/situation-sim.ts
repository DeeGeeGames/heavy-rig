import { starterBuild } from './rigs';
import { contractCopy } from './campaign';
import { newFieldLayout } from './mission-layout-policy';
import { getPlanet } from './universe';
import { quoteVariant, selectedVariant, type VariantFlags } from './mission-variants';
import type { Contract, MissionKind, PlanetId } from './campaign-types';
import type { FrameId } from './frames';
import type { Difficulty } from './operation';
import { getPilot, type RECRUIT_IDS } from './pilots';
import type { MissionTier } from './reputation';
import { stockPackage } from './hardpoints';
import { createMissionState, type SquadmateOptions } from './simulation';
import type { TimeOfDay } from './time-of-day';

export interface SituationSetup extends VariantFlags {
	kind: MissionKind;
	planetId: PlanetId;
	tier: MissionTier;
	timeOfDay?: TimeOfDay;
	frame: FrameId;
	wing: readonly { pilotId: typeof RECRUIT_IDS[number] | null; frame: FrameId }[];
}

export const situationContract = function (setup: SituationSetup, seed: number): Contract {
	const copy = contractCopy(setup.kind, setup.tier);
	const contract: Contract = {
		id: 'situation-sim', seed, planetId: setup.planetId, kind: setup.kind, tier: setup.tier,
		employer: 'freeholds', opponent: 'combine', title: copy.title,
		briefing: copy.briefing, reward: 0, favor: 0, hostility: 0, requiredReputation: 0,
		fieldLayout: newFieldLayout(setup.kind),
		...(getPlanet(setup.planetId).biome === 'forest' ? { forestApproach: true } : {}),
	};
	const variant = selectedVariant(setup);
	return variant ? quoteVariant(contract, variant) : contract;
};

export const createSituationMission = function (setup: SituationSetup, seed: number, difficulty: Difficulty) {
	const contract = situationContract(setup, seed);
	const squadmates = setup.wing.flatMap(function ({ pilotId, frame }): SquadmateOptions[] {
		if (!pilotId) return [];
		const { callsign, specialty } = getPilot(pilotId);
		if (specialty === 'commander') return [];
		const equipment = stockPackage(frame);
		return [{ pilotId, callsign, specialty, frameId: frame, integrity: 100, ...equipment }];
	});
	return createMissionState(contract, { difficulty, frame: setup.frame, squadmates,
		build: contract.duel ? { ...starterBuild(), equipment: [{ kind: 'boost', quality: 'Standard', condition: 'functional' }] } : starterBuild(),
		...(setup.timeOfDay ? { timeOfDay: setup.timeOfDay } : {}) });
};
