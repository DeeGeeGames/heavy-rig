import type { ConvoyState } from './convoy';
import type { MissionTier } from './reputation';
import type { StrategicTerms } from './strategic-impact';
import type { ContractRisk } from './contract-risk';
import type { Point } from './simulation';
import type { FieldTerrain } from './field-terrain';
import type { BattlefieldIntel } from './battlefield-intel';
import type { BattlefieldFog } from './battlefield-fog';
import type { CommanderRoute } from './commander-transfer';
import type { StandingPayPercent } from './faction-standing';
import type { WarzoneState } from './warzone';

export type FactionId = 'freeholds' | 'combine' | 'accord';
export type PlanetId = 'meridian' | 'cinder' | 'borealis' | 'brackwater' | 'elderholt' | 'galeward' | 'iolith' | `system-${number}`;
export const BIOME_NAMES = {
	badlands: 'Badlands', volcanic: 'Volcanic', tundra: 'Tundra', wetlands: 'Tidal wetlands',
	forest: 'Old-growth forest', steppe: 'Wind steppe', crystal: 'Crystal barrens',
} as const;
export type Biome = keyof typeof BIOME_NAMES;
export type MissionKind = 'defend' | 'demolition' | 'assassination' | 'clearance' | 'raid' | 'recovery' | 'acquisition' | 'escort';

export const MISSION_NAMES: Readonly<Record<MissionKind, string>> = {
	defend: 'Garrison defense', demolition: 'Facility demolition', assassination: 'Priority target', clearance: 'Area clearance',
	raid: 'Raid', recovery: 'Recovery', acquisition: 'Target acquisition', escort: 'Convoy escort',
};

export interface Contract {
	id: string;
	seed: number;
	planetId: PlanetId;
	kind: MissionKind;
	employer: FactionId;
	opponent: FactionId;
	title: string;
	briefing: string;
	reward: number;
	standingPayPercent?: StandingPayPercent;
	favor: number;
	hostility: number;
	tier: MissionTier;
	requiredReputation: number;
	fieldLayout?: 'extended-defense' | 'staged-defense' | 'spread-sites';
	strategy?: StrategicTerms;
	risk?: ContractRisk;
	delayedTanks?: true;
	commanderTransfer?: true;
	reserveFlight?: true;
	warzone?: true;
}

export interface Landmark extends Point {
	kind: 'rocks' | 'depot' | 'crater';
	radius: number;
	rotation: number;
}

export interface MissionMap {
	seed: number;
	biome: Biome;
	/** Future night mission generation sets this flag. Existing fields use daylight. */
	timeOfDay?: 'day' | 'night';
	width: number;
	height: number;
	drop: Point;
	objective: Point;
	extraction: Point;
	sites: Point[];
	landmarks: Landmark[];
	rigBay?: { kind: 'interior' | 'exterior'; gate: Point; heading: number };
	terrain?: FieldTerrain;
	commanderRoute?: CommanderRoute;
	convoyRoute?: readonly Point[];
	defenseApproach?: { staging: readonly [Point, Point]; arrivalRadius: number; firstWaveDelay: number; minimumStandoff: number };
}

export interface MissionStructure extends Point { hp: number; maxHp: number }
export interface CaptureSite extends Point { holdTime: number; complete: boolean }

export interface MissionRuntime {
	contract: Contract;
	map: MissionMap;
	stage: 'active' | 'extract';
	structure: MissionStructure | undefined;
	raidTargets?: MissionStructure[];
	reserveFlight?: { status: 'standby' | 'grounded' | 'eliminated' } | { status: 'inbound'; dispatchedAt: number };
	convoy?: ConvoyState;
	captureSites?: CaptureSite[];
	acquisitionTime?: number;
	warzone?: WarzoneState;
	defenseArrivalRadius?: number;
	commanderTransferDelay?: number;
	intel?: BattlefieldIntel;
	fog?: BattlefieldFog;
	bayReturnToPad?: true;
	bayExitOpen?: true;
	targetId: number | undefined;
	progress: number;
	required: number;
	extractTime: number;
}
