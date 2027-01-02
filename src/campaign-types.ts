import type { RigBuild } from './rigs';
import type { MeridianSortie } from './meridian-field';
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
import type { TimeOfDay } from './time-of-day';
import type { RoutePost } from './route-posts';
import type { RaidWeakPoint } from './raid';
import type { RaidSupport } from './raid-support';

export type FactionId = 'freeholds' | 'combine' | 'accord' | 'directorate' | 'exchange' | 'covenant';
export const NON_STATE_FORCES = ['Criminal crews', 'Smugglers', 'Pirate bands', 'Rogue mercenaries', 'Insurgents', 'Covert raiders'] as const;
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
	/** Non-state jobs have one territorial party. No opposition standing is charged. */
	nonState?: typeof NON_STATE_FORCES[number];
	postedUnder?: FactionId;
	expiresDay?: number;
	reconciliation?: true;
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
	/** Unversioned board postings replay the pre-Sidelifter opposition and salvage. */
	rosterVersion?: 2;
	fieldLayout?: 'extended-defense' | 'staged-defense' | 'spread-sites';
	forestApproach?: true;
	strategy?: StrategicTerms;
	risk?: ContractRisk;
	delayedTanks?: true;
	commanderTransfer?: true;
	reserveFlight?: true;
	supplyLines?: true;
	warzone?: true;
	duel?: true;
}

export interface Landmark extends Point {
	kind: 'rocks' | 'depot' | 'crater';
	radius: number;
	rotation: number;
}

export interface MissionMap {
	seed: number;
	biome: Biome;
	readonly timeOfDay?: TimeOfDay;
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
	/** The salvage lead retains its encountered configuration after despawn. */
	salvageBuild?: RigBuild;
	meridian?: MeridianSortie;
	contract: Contract;
	map: MissionMap;
	stage: 'active' | 'extract';
	/** Generated sorties may replace their surveyed fallback when the objective clears. */
	fieldPickup?: Point;
	structure: MissionStructure | undefined;
	raidTargets?: MissionStructure[];
	raidWeakPoints?: RaidWeakPoint[];
	raidSupport?: RaidSupport;
	routePosts?: RoutePost[];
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

export const missionPickup = function (mission: MissionRuntime): Point { return mission.fieldPickup ?? mission.map.extraction; };
