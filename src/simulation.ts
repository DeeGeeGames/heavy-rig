import { allHits3D, firstHit3D, type CastTarget3D, type Segment3D } from 'ecspresso/plugins/physics/collision3D';
import { damageEquipment, rigFrame, rigStats } from './rig-stats';
import type { Enhancement, RigBuild } from './rigs';
import { mixSeed, randomSource } from './universe';
import { ARM_TRACK_RANGE, armWeapon, coolingFactor, presentedSection, rigDriveFactor, strikeRig, type Arm, type ArmTrack, type RigArmor } from './rig-armor';
import { BASTION_PLATE_DAMAGE, HARROW_BRACE_SECONDS, HARROW_MAX_RANGE, HARROW_MIN_RANGE, SPECTER_JAM_RANGE, SPECTER_JAM_RATE, SPECTER_MARK_DAMAGE, SPECTER_MARK_RANGE, SPECTER_MARK_SECONDS, SPECTER_NIGHT_SURVEY_RANGE, SPECTER_SURVEY_RANGE, hasBastionPlate, incomingArmor, mortarInRange, mortarProfile, mountInterval } from './frame-tactics';
import { createBattlefieldIntel, updateBattlefieldIntel } from './battlefield-intel';
import { createBattlefieldFog, pointInSquadSight } from './battlefield-fog';
import { commanderRouteTime, moveTransferringCommander } from './commander-transfer';
import { ARTILLERY_FLIGHT_SECONDS, ARTILLERY_TARGETING_SECONDS, EMPLACEMENT_BLAST_RADIUS, scatteredImpact, type ArtilleryAim, type EmplacementShot } from './artillery';
import { emplacementLaunch } from './artillery-emplacement-rig';
import { SILO_DEPLOY_SECONDS, SILO_TRIGGER_RADIUS, type SiloTurret } from './silo-turret';
import { SILO_HEAD_HEIGHT, siloWeaponRig } from './silo-turret-rig';
import { planRoutePosts } from './route-post-layout';
import { assignRaidPatrols, createRoutePost, FUEL_BLAST_RADIUS, getRoutePostProfile, operateRoutePost, routePostVolume, type RoutePost } from './route-posts';
import { isSupplyRaid, RAID_BREACH_FRACTION, RAID_WEAK_HEIGHT, RAID_WEAK_RADIUS, raidWeakPoints, type RaidWeakPoint } from './raid';
import { batteryReady, raidSupport, respondToRaid } from './raid-support';
import { FIRST_RIG_TIER, FIRST_HEAVY_RIG_TIER, getContractTier, getMissionTier } from './reputation';
import { SPRINT_HEAT_PER_SECOND } from './sprint';
import type { AuthoredPoseContext } from './authored-pose';
import { getMechAssetBinding } from './mech-asset-registry';
import { barrageTracking, fixedInterval, reloadingBelt, consumeFire, coolReactor, HEAT_LOCK, frameWeight, hasAmmunition, loadedMounts, rigSpeedMultiplier, usableMount, weightMetrics, type ReactorState } from './combat-resources';
import { BELT_RELOAD, BELT_SIZE, reserveCapacity, createMount, getWeapon, getWeaponTier, LASER_CHARGE_SECONDS, LASER_IGNITION_SECONDS, weaponIdForTier, withinWeaponRange, type WeaponTier, type FireInputs, type WeaponDefinition, type WeaponId, type WeaponModelId, type WeaponMount } from './arsenal';
import { FRAMES, getFrame, pivotRate, rigIntegrityDamage, type FrameId } from './frames';
import { canEquipWeapon, stockPackage, getEnemyHardpoints, getHardpoints, isFrameLoadout } from './hardpoints';
import { getDifficultyDefinition, getWaveDefinition, WAVES, type Difficulty } from './operation';
import { missionPickup, type Contract, type MissionMap, type MissionRuntime, type MissionStructure } from './campaign-types';
import type { TimeOfDay } from './time-of-day';
import { EXTRACTION_RADIUS, EXTRACTION_SECONDS, FACILITY_RADIUS, missionStructures, CAPTURE_RADIUS, RECOVERY_SECONDS, BEACON_SECONDS, generateMissionField, missionBuild, salvageIndex, missionHostileCount, missionSpawn, missionDeploymentSlot, squadDestination, warzoneSection, type MissionSpawn } from './missions';
import { advanceConvoy, CONVOY_REQUIRED, convoyGuardPoint, createConvoy, liveHaulers, type Hauler } from './convoy';
import { acquisitionSeconds } from './mission-layout-policy';
import { huntingFlint, MERIDIAN_UPLOAD_SECONDS, meridianDispatch, meridianKill, meridianOperation, meridianPickup } from './meridian-field';
import { creditWarzoneKill, warzoneQuota } from './warzone';
import { recoveryFlightPlan, RESERVE_FLIGHT_SPEED, TRANSMITTER_HP } from './recovery-reserve';
import { clearFieldDispatch, defenseSectionInterval } from './defense-layout';
import { boosting, boostProfile, boostStep, dashProgress, duelBoost, preparation, rivalResponse, showCharge, type Charge, type DuelPilot } from './duel-maneuver';
import { duelIntegrity } from './duel';
import { groundRigs, isEnemyMech, rigReleasePoint, slideAlongRigs } from './rig-contact';
import { getPlayerMuzzle, getPlayerFiringDirection, getEnemyMuzzle, getFiringDirection, getPlayerWeaponRig, getEnemyWeaponRig, convergeWeapon, limitWeaponTraverse, mountOffset, rigMuzzle, weaponDirection, weaponExitAlong, weaponPivot, type SpatialPoint, type WeaponBody, type WeaponRig } from './weapon-rig';
import { EMPLACEMENT_RADIUS, ENEMY_RADIUS, RIG_RADIUS, aircraftGroundClearance, enemyRadius, enemyVolume, isFixedEmplacement, playerVolume, facilityVolume, spatialDistance, hitVolumeFraction, hitFractionTolerance, hitSegment, hitPoint, volumeTargets, pointAlong, projectAim, type BroodKind, type HitVolume } from './combat-spatial';
import { fieldStructureKinds, hasTerrainRoute, moveOnTerrain, terrainPathClear, terrainPointClear, terrainShotContact, terrainShotFraction, terrainWaypoint, type FieldTerrain, type ObstacleField } from './field-terrain';
import { groundAimSlope, groundContact, groundHeight, groundNormal } from './terrain-elevation';
import type { FeedbackActor, FeedbackFamily, ImpactSurface, WeaponCue } from './weapon-feedback';
import { CONE_HALF_ANGLE, inFiringArc, playerConeHeading, PLAYER_TORSO_LIMIT, TARGETING_LIMIT, turnTorso } from './torso-arc';
import { planSquads, type SquadOrder as EnemySquadOrder } from './enemy-squads';
import { aimSkill, assignCrew, crewSkills, earlyLaserAim, observeTarget, type EnemyCrew, type EnemyTrack } from './enemy-aim';
import { ENEMY_FIRING_MARGIN, planGroundTactics, type EnemyTactics } from './enemy-tactics';
import { pilotApproach, pilotFire, type PilotDiscipline, type PilotIntent } from './pilot-tactics';
import { dropRigPose, planRigDrop, rigReleaseTime, type DropPassenger } from './enemy-deployment';
import { advancePerimeterEntry, isFieldContact, planPerimeterEntry, vehicleNavigation, approachSpawn, type PerimeterEntry } from './enemy-perimeter';
import { SQUAD_SIZE, type Pilot, type PilotExperienceBonus } from './pilots';
import { pilotCombatMultiplier, type PilotCoordination } from './pilot-relationships';
import { TANK_DELAY_SECONDS } from './strategic-impact';
import { vehicleLanding, type VehicleDefeat } from './vehicle-destruction';
import { isVehicleKind, VEHICLE_TARGET_ELEVATION } from './vehicle-dimensions';
import { nearbyFieldPickup } from './field-pickup';
import { landingFootprint } from './landing-site';

export interface Point { x: number; y: number }
// A manual sight on an elevated surface retains the exact point under the cursor.
export type AimPoint = Point | SpatialPoint | (Point & { controller: true }) | ((Point | SpatialPoint) & { mouseGround: Point; steeringToAim?: boolean });
interface DriveVectors { readonly actual: Readonly<Point>; readonly target: Readonly<Point>; readonly speedLimit?: number }
interface ArcadeWalk {
	readonly driveAngle: number;
	readonly reverseLimited: boolean;
	readonly heading: number | undefined;
	readonly heldFor: number;
	readonly releasedFor?: number;
}
interface BeamAim { readonly direction: Readonly<SpatialPoint>; readonly targetId: number | undefined; readonly sweeping: boolean }
export interface Beam extends Point { slot: number; elevation?: number; origin?: SpatialPoint; contact?: boolean; squadmateId?: string; owner?: number; aim?: BeamAim }
export interface LaserIgnition extends Beam { origin: SpatialPoint; elevation: number; direction: SpatialPoint; elapsed: number }
export type MechEnemyKind = 'scout' | 'striker' | 'siege';
export type PresetEnemyKind = MechEnemyKind | 'helicopter' | 'vtol' | 'tank' | 'artillery';
export type EnemyKind = PresetEnemyKind | 'silo-turret';
export type CombatEvent = 'scattergun' | 'plasma-cannon' | 'pulse-laser' | 'artillery' | 'machine-gun' | 'ppc' | 'rocket' | 'cannon' | 'missile' | 'impact' | 'player-hit' | 'relay-hit' | 'explosion' | 'rig-defeat' | 'wave' | 'objective-complete' | 'coolant' | 'overheat' | 'defeat' | 'victory';
export interface AttackCycle { phase: 'committed' | 'recovery'; remaining: number; cycle: number }
interface CatalogPilot extends PilotDiscipline, Pick<RigBody, 'armTrack' | 'throttle' | 'speed' | 'motorSpeed' | 'missileLock' | 'targetId' | 'brace' | 'designation'> {
	frameId: FrameId; shotsFired: number; authoredPose?: AuthoredPoseContext | undefined;
	intent?: PilotIntent;
	resumeFireAt?: number;
	reconsiderIn?: number;
	burstRemaining?: number;
	withdrawal?: Point;
	missileStandoff?: { targetId: number; observed: Point; point: Point; refreshAt: number };
}
interface CombatRig {
	build?: RigBuild | undefined;
	criticalRoll?: number;
	equipmentHit?: { at: number; item: Enhancement };
	coolantCharges?: number | undefined;
}
interface EnemyBody extends Point, DuelPilot, CombatRig {
	id: number; hp: number; maxHp: number; armor?: RigArmor | undefined; reactor?: ReactorState;
	angle: number; hullAngle?: number; flightBank?: number; cooldown: number; heavy: boolean;
	commander?: boolean; attack?: AttackCycle; artilleryAim?: ArtilleryAim; engaged?: boolean;
	loadout?: WeaponMount[]; attackSlot?: number; squad?: EnemySquadOrder; tactics?: EnemyTactics;
	stationary?: true; unmanned?: true; catalog?: CatalogPilot; crew?: EnemyCrew; track?: EnemyTrack | undefined;
	formation?: number; entry?: Point; reserveFlight?: true;
	batteryOffline?: true;
	brood?: BroodKind; spitting?: { aim: SpatialPoint; remaining: number };
}
type PresetUnit = EnemyBody & { kind: PresetEnemyKind; silo?: never };
type SiloUnit = EnemyBody & { kind: 'silo-turret'; silo: SiloTurret };
export type Unit = PresetUnit | SiloUnit;
type EnemyTarget = 'player' | 'relay' | { squadmateId: string } | { haulerId: number };
export interface Shot extends Point { tracking?: number; called?: ArmTrack; acid?: true; elevation?: number; vElevation?: number; origin?: SpatialPoint; age?: number; missileLoftSeconds?: number; vx: number; vy: number; life: number; kind: 'pulse-laser' | 'cannon' | 'missile' | 'enemy' | 'bullet' | 'ppc' | 'rocket'; target: number | undefined; damage: number; splash?: number; hitIds?: number[]; weapon?: WeaponId; slot?: number; owner?: number; ownerKind?: PresetEnemyKind; enemyTarget?: EnemyTarget; squadmateId?: string; dashTracer?: true }
export interface Effect extends Point { modelId?: WeaponModelId; life: number; size: number; color: string; elevation?: number; source?: 'muzzle'; slot?: number; squadmateId?: string; feedback?: WeaponCue }
export type Warning = MissionSpawn & { life: number; rosterIndex?: number } & (
	{ drop: DropPassenger; perimeter?: never } | { drop?: never; perimeter?: PerimeterEntry }
);
export interface ArtilleryStrike extends Point { id: number; life: number; duration: number; radius: number; damage: number; emplacement?: EmplacementShot; weapon?: WeaponId; slot?: number; owner?: number; squadmateId?: string; facilityMultiplier?: number; friendly?: true }
export interface CombatStats { damageDealt: number; damageTaken: number; relayDamage: number; shotsFired: number; shotsHit: number; overheats: number; killScore: number; commanderDestroyed: boolean }
export { RIG_DEFEAT_SECONDS as RIG_COLLAPSE_SECONDS } from './rig-defeat-timing';
export interface Wreck extends Point {
	kind: EnemyKind;
	angle: number;
	rig?: { defeatedAt: number; hullAngle: number; frame?: FrameId; commander: boolean; equippedSlots: readonly number[] };
	vehicle?: VehicleDefeat;
	brood?: { kind: BroodKind; defeatedAt: number };
}
export interface Controls { boost?: boolean; boostHeading?: number | null; sprint?: boolean; heading?: number; throttleTarget?: number; faceAim?: boolean; arcadeMouseAim?: Point; turretTurn?: number; centerTorso?: boolean; drive: number; stop: boolean; turn: number; aim: AimPoint; targetId?: number; fire: FireInputs; coolant: boolean }
export interface CombatCollection<T> extends ReadonlyArray<T> {
	push(...items: T[]): number;
}
export const MISSILE_LOCK_SECONDS = 1.5;
export const MISSILE_LOCK_GRACE = 0.3;
export const MISSILE_MIN_RANGE = 1000;
const MISSILE_LAUNCH_PITCH = Math.PI / 6;
const SHOT_TURN_RATE = 3;
export interface MissileLock { targetId: number; progress: number; interrupted: number }
export type FireDiscipline = 'free' | 'hold';
interface SquadMoveProgress { searchAfter: number; firingPosition?: Point | undefined }
export type SquadOrder =
	| { kind: 'form' | 'guard-convoy' }
	| { kind: 'hold'; point: Point }
	| { kind: 'move'; point: Point; progress?: SquadMoveProgress }
	| { kind: 'attack'; targetId: number };
interface RigBody extends Point, DuelPilot, ReactorState, CombatRig {
	armor?: RigArmor | undefined;
	armTrack?: ArmTrack | undefined;
	brace?: number | undefined;
	designation?: { targetId: number; seconds: number } | undefined;
	angle: number;
	turret: number;
	missileLock?: MissileLock | undefined;
	targetId?: number | undefined;
	throttle: number;
	speed: number;
	motorSpeed?: number | undefined;
	hp: number;
}
export interface SquadmateOptions {
	build?: RigBuild;
	pilotId: string;
	callsign: string;
	specialty: Exclude<Pilot['specialty'], 'commander'>;
	experienceBonus?: PilotExperienceBonus;
	coordination?: PilotCoordination;
	frameId: FrameId;
	loadout: readonly (WeaponId | null)[];
	reserves: readonly number[];
	integrity: number;
}
export interface Squadmate extends RigBody, PilotDiscipline, Pick<SquadmateOptions, 'pilotId' | 'callsign' | 'specialty' | 'experienceBonus' | 'coordination' | 'frameId'> {
	defeatedAt?: number;
	loadout: WeaponMount[];
	shotsFired: number;
	coolantCharges: number;
	order?: SquadOrder | undefined;
	fireDiscipline?: FireDiscipline | undefined;
	authoredPose?: AuthoredPoseContext | undefined;
}
export interface CombatStateView {
	authoredPose?: AuthoredPoseContext | undefined;
	mission?: MissionRuntime;
	frame: FrameId; difficulty: Difficulty; phase: 'combat'; loadout: WeaponMount[]; seed: number; stats: CombatStats; strikes: CombatCollection<ArtilleryStrike>;
	player: RigBody & { headlightsOn: boolean; travelAngle?: number | undefined; arcadeBacking?: boolean | undefined; arcadeWalk?: ArcadeWalk | undefined; sprinting?: boolean | undefined; driveVectors?: DriveVectors | undefined };
	squadmates: readonly Squadmate[];
	relay: number; enemies: CombatCollection<Unit>; shots: CombatCollection<Shot>; effects: CombatCollection<Effect>; wave: number; spawned: number; spawnIn: number;
	intermission: number; cannonIn: number; time: number; kills: number; shake: number;
	beams: Beam[]; beam: (Point & { slot?: number; elevation?: number; contact?: boolean }) | undefined; outcome: 'playing' | 'won' | 'lost'; nextId: number;
	laserIgnitions: LaserIgnition[];
	coolantCharges: number; coolantHeld: boolean; warnings: CombatCollection<Warning>; wrecks: CombatCollection<Wreck>; events: CombatEvent[];
}
// Plain domain callers retain ordinary mutable arrays. The live runtime exposes
// ordered query views with explicit append and whole-collection replacement.
export interface State extends CombatStateView {
	strikes: ArtilleryStrike[]; enemies: Unit[]; shots: Shot[];
	effects: Effect[]; warnings: Warning[]; wrecks: Wreck[];
}

export const ARENA = { width: 1800, height: 1200, relayX: 900, relayY: 600 };
const EDGE_CLEARANCE = 35;
const SQUAD_ARRIVAL_RADIUS = 16;
const SQUAD_MOVE_RADIUS = 2 * RIG_RADIUS;
const SQUAD_MOVE_SEARCH_INTERVAL = .25;
const squadMoveOffsets = [.5, .9].flatMap(function (fraction) {
	return Array.from({ length: 16 }, function (_, index) {
		const angle = index * Math.PI / 8;
		return { x: Math.cos(angle) * SQUAD_MOVE_RADIUS * fraction, y: Math.sin(angle) * SQUAD_MOVE_RADIUS * fraction };
	});
});
interface EnemyStats { mass: number; recommendedMass: number; cooling: number; hp: number; speed: number; range: number; reload: number; damage: number; aggro: number; elevation: number; score: number }
export const ENEMY_STATS: Readonly<Record<EnemyKind, EnemyStats>> = {
	scout: { mass: 35, recommendedMass: 42, cooling: 10, hp: 600, speed: 66, range: 310, reload: 2, damage: 3.5, aggro: 650, elevation: 42, score: 200 },
	striker: { mass: 70, recommendedMass: 112, cooling: 12, hp: 1600, speed: 44, range: 420, reload: 2.5, damage: 4, aggro: 440, elevation: 42, score: 300 },
	siege: { mass: 105, recommendedMass: 158, cooling: 11, hp: 2600, speed: 28, range: 550, reload: 1.8, damage: 5, aggro: 650, elevation: 42, score: 500 },
	helicopter: { mass: 18, recommendedMass: 22, cooling: 9, hp: 140, speed: 105, range: 310, reload: 0.75, damage: 2, aggro: 800, elevation: VEHICLE_TARGET_ELEVATION.helicopter, score: 250 },
	vtol: { mass: 30, recommendedMass: 62, cooling: 10, hp: 260, speed: 82, range: 440, reload: 2.8, damage: 4, aggro: 850, elevation: VEHICLE_TARGET_ELEVATION.vtol, score: 400 },
	tank: { mass: 60, recommendedMass: 72, cooling: 11, hp: 480, speed: 32, range: 390, reload: 3.4, damage: 9, aggro: 600, elevation: VEHICLE_TARGET_ELEVATION.tank, score: 450 },
	artillery: { mass: 75, recommendedMass: 95, cooling: 11, hp: 420, speed: 0, range: Infinity, reload: 5.5, damage: 160, aggro: Infinity, elevation: 36, score: 450 },
	'silo-turret': { mass: 50, recommendedMass: 75, cooling: 11, hp: 300, speed: 0, range: 0, reload: 0, damage: 0, aggro: SILO_TRIGGER_RADIUS, elevation: SILO_HEAD_HEIGHT / 2, score: 350 },
};
export interface MissionDeployment {
	build?: RigBuild;
	map?: MissionMap;
	timeOfDay?: TimeOfDay;
	difficulty?: Difficulty;
	frame?: FrameId;
	loadout?: readonly (WeaponId | null)[];
	reserves?: readonly number[];
	integrity?: number;
	coolantCharges?: number;
	squadmates?: readonly SquadmateOptions[];
}
export const createMissionState = function (contract: Contract, options: MissionDeployment = {}): State {
	const squadmates = options.squadmates ?? [];
	if (squadmates.length >= SQUAD_SIZE || new Set(squadmates.map(function (mate) { return mate.pilotId; })).size !== squadmates.length) throw new RangeError('Invalid squad deployment');
	const state = createState({ ...options, frame: options.frame ?? 'kestrel', seed: contract.seed });
	if (options.loadout === undefined) {
		const stock = stockPackage(state.frame);
		state.loadout = loadedMounts(stock.loadout, options.reserves ?? stock.reserves, options.build);
	}
	if (options.loadout !== undefined) {
		if (!isFrameLoadout(state.frame, options.loadout)) throw new RangeError(`Invalid loadout for ${state.frame}`);
		state.loadout = loadedMounts(options.loadout, options.reserves, options.build);
	}
	state.player.hp = options.integrity === undefined ? 100 : Number.isFinite(options.integrity) ? Math.max(0, Math.min(100, options.integrity)) : 0;
	if (state.player.hp === 0) state.outcome = 'lost';
	state.player.build = options.build;
	const capacity = options.build ? Number(rigStats(options.build).coolant > 0) : 3;
	state.coolantCharges = options.coolantCharges === undefined ? (options.build ? capacity : 2)
		: Number.isFinite(options.coolantCharges) ? clamp(Math.floor(options.coolantCharges), 0, capacity) : 0;
	const { map: field, garrison } = generateMissionField(contract, options.map);
	const map = options.timeOfDay === undefined ? field : { ...field, timeOfDay: options.timeOfDay };
	state.player.headlightsOn = map.timeOfDay === 'night';
	const operation = meridianOperation(contract);
	const hostileCount = operation === 'deed' ? MERIDIAN_UPLOAD_SECONDS : contract.warzone ? warzoneQuota(contract.tier)
		: contract.kind === 'defend' ? missionHostileCount(contract) : garrison.length;
	const structureHp = getContractTier(contract).objectiveHp * getDifficultyDefinition(state.difficulty).enemyArmor * .5;
	let structure: MissionRuntime['structure'];
	if (contract.reserveFlight) {
		const transmitter = map.sites[0];
		if (!transmitter) throw new RangeError('Reserve flight requires a transmitter outpost');
		structure = { ...transmitter, hp: TRANSMITTER_HP, maxHp: TRANSMITTER_HP };
	} else if (contract.kind === 'demolition') {
		structure = { ...map.objective, hp: structureHp, maxHp: structureHp };
	}
	state.mission = {
		fog: createBattlefieldFog(map.width, map.height, map.timeOfDay === 'night'),
		contract, map, stage: 'active', structure,
		...(operation ? { meridian: { operation } } : {}),
		...(operation === 'deed' ? { defenseArrivalRadius: 230 } : {}),
		...(options.map === undefined && !operation ? { fieldPickup: map.extraction } : {}),
		...(contract.kind === 'escort' ? { convoy: createConvoy(map) } : {}),
		...(contract.reserveFlight ? { reserveFlight: { status: 'standby' } } : {}),
		...(contract.warzone ? { warzone: { extraKills: {}, sections: 0, bonusSections: 0 } } : {}),
		...(contract.kind === 'raid' ? { raidTargets: map.sites.map(function (site) { return { ...site, hp: structureHp * .6, maxHp: structureHp * .6 }; }) } : {}),
		...(contract.kind === 'recovery' || contract.kind === 'acquisition' ? { captureSites: (contract.kind === 'recovery' ? [map.objective] : map.sites).map(function (site) { return { ...site, holdTime: 0, complete: false }; }) } : {}),
		...(contract.kind === 'acquisition' ? { acquisitionTime: acquisitionSeconds(contract) } : {}),
		...(contract.kind === 'defend' && map.defenseApproach ? { defenseArrivalRadius: map.defenseApproach.arrivalRadius } : {}),
		targetId: undefined, progress: 0, required: contract.kind === 'escort' ? CONVOY_REQUIRED : contract.kind === 'defend' || contract.kind === 'clearance' ? hostileCount : contract.kind === 'raid' || contract.kind === 'acquisition' ? map.sites.length : 1, extractTime: 0,
	};
	const heading = Math.atan2(map.objective.y - map.drop.y, map.objective.x - map.drop.x);
	state.player.x = map.drop.x; state.player.y = map.drop.y; state.player.angle = heading; state.player.turret = heading;
	state.squadmates = squadmates.map(function ({ pilotId, callsign, specialty, experienceBonus = 0, coordination = 0, frameId, loadout, reserves, integrity, build }, index) {
		if (!isFrameLoadout(frameId, loadout)) throw new RangeError(`Invalid loadout for ${frameId}`);
		const at = missionDeploymentSlot(map, index);
		return {
			pilotId, callsign, specialty, experienceBonus, coordination, frameId, build, loadout: loadedMounts(loadout, reserves, build),
			x: clamp(at.x, EDGE_CLEARANCE, map.width - EDGE_CLEARANCE), y: clamp(at.y, EDGE_CLEARANCE, map.height - EDGE_CLEARANCE), angle: heading, turret: heading,
			hp: Number.isFinite(integrity) ? clamp(integrity, 0, 100) : 0, heat: 0, overheated: false, throttle: 0, speed: 0, shotsFired: 0, coolantCharges: Number(rigStats(build).coolant > 0),
		};
	});
	state.spawnIn = contract.kind === 'defend' ? map.defenseApproach?.firstWaveDelay ?? (missionSpawn(contract, map, 0).formation !== undefined ? 5 : 9) : 9;
	if (contract.kind !== 'defend' || operation) {
		for (const [index, spawn] of garrison.entries()) {
			const enemy = createEnemy(state, spawn, index);
			if (contract.duel) {
				enemy.engaged = true;
				enemy.hp *= duelIntegrity(contract) / 100;
			}
			if (operation === 'rescue' && spawn.commander) {
				// Flint already hit the scout. Keep its patrol local until it sees us.
				enemy.hp = Math.round(enemy.maxHp * .55);
			}
			state.enemies.push(enemy);
			if (spawn.commander) state.mission.targetId = enemy.id;
		}
		state.spawned = garrison.length;
		state.mission.intel = createBattlefieldIntel(state.enemies);
		// Keep optional encounters outside the garrison, clearance quota and salvage roll.
		const posts = planRoutePosts(contract, map, garrison);
		if (posts.length) state.mission.routePosts = posts.map(function (placement) { return createRoutePost(state.nextId++, placement); });
		if (isSupplyRaid(contract)) {
			state.mission.raidWeakPoints = raidWeakPoints(map, garrison);
			if (contract.supplyLines) state.mission.raidSupport = raidSupport(state.enemies);
			assignRaidPatrols(state.mission, state.enemies);
		}
	}
	updateBattlefieldIntel(state);
	return state;
};
const relayPosition = function (state: CombatStateView): Point | undefined {
	const mission = state.mission;
	if (!mission) return { x: ARENA.relayX, y: ARENA.relayY };
	if (mission.meridian?.operation === 'deed' && (mission.defenseArrivalRadius !== undefined || mission.stage === 'extract')) return;
	return mission.contract.kind === 'defend' ? mission.map.objective : undefined;
};
const createEnemy = function (state: CombatStateView, spawn: MissionSpawn, rosterIndex = state.spawned): Unit {
	const contract = state.mission?.contract;
	const level = contract ? getContractTier(contract) : undefined;
	if (spawn.brood) {
		const matriarch = spawn.brood === 'matriarch';
		const armor = matriarch ? 2250 : 185;
		const hp = Math.round(armor * (level?.armor ?? 1) * getDifficultyDefinition(state.difficulty).enemyArmor);
		const angle = Math.atan2(state.player.y - spawn.y, state.player.x - spawn.x);
		return { ...spawn, id: state.nextId++, angle, hullAngle: angle, hp, maxHp: hp, heavy: matriarch, cooldown: .85, loadout: [] };
	}
	const commander = Boolean(spawn.commander && (!contract || contract.tier >= FIRST_HEAVY_RIG_TIER));
	const frameId = spawn.frameId;
	const armor = spawn.kind === 'tank' ? level?.tankArmor ?? level?.armor : level?.armor;
	const vehicleArmor = ENEMY_STATS[spawn.kind].hp * (armor ?? 1);
	const baseHp = frameId ? 100 : !spawn.commander ? vehicleArmor : isEnemyMech(spawn) ? level?.commanderHp ?? 4200 : vehicleArmor * 1.25;
	const hp = Math.round(baseHp * getDifficultyDefinition(state.difficulty).enemyArmor);
	const target = relayPosition(state) ?? state.player;
	const tier = level?.weaponTier ?? 0;
	const stock = frameId && stockPackage(frameId);
	const build = frameId && contract ? missionBuild(contract, frameId, rosterIndex, spawn.commander) : undefined;
	if (build && state.mission && contract && (state.mission.meridian ? frameId === 'blackstep' : rosterIndex === salvageIndex(contract))) {
		state.mission.salvageBuild = build;
	}
	const loadout = spawn.kind === 'silo-turret' ? loadedMounts([spawn.siloWeapon])
		: stock ? loadedMounts(stock.loadout.map(function (weapon) { return weaponIdForTier(getWeapon(weapon).modelId, tier); }), stock.reserves.map(function (rounds) { return Math.round(rounds * rigStats(build).ammo); }), build) : createEnemyLoadout(spawn.kind, commander, tier);
	const angle = Math.atan2(target.y - spawn.y, target.x - spawn.x);
	const id = state.nextId++;
	const crew = isFixedEmplacement(spawn.kind) ? undefined : assignCrew(state, rosterIndex, spawn.commander);
	// Preserve deployment time even for a crew that can see a target immediately.
	const cooldown = 1.2 + (crew ? aimSkill(crew, isEnemyMech(spawn)).reaction : 0);
	return { id, x: spawn.x, y: spawn.y, hp, maxHp: hp, angle, cooldown, heavy: spawn.kind === 'siege' || spawn.kind === 'tank' || isFixedEmplacement(spawn.kind), reactor: { heat: 0, overheated: false }, loadout,
		...(crew ? { crew } : {}),
		...(build ? { build, coolantCharges: Number(rigStats(build).coolant > 0) } : {}),
		...(spawn.kind === 'silo-turret' ? { kind: spawn.kind, silo: { deployment: 0, shotsFired: 0 } } : { kind: spawn.kind }),
		...(isFixedEmplacement(spawn.kind) ? { stationary: true, hullAngle: angle } : {}), ...(commander ? { commander: true } : {}), ...(frameId ? { catalog: { frameId, speed: 0, throttle: 0, shotsFired: 0 } } : {}), ...(spawn.formation === undefined ? {} : { formation: spawn.formation }) };
};
export type CombatTarget =
	| { id: number; kind: 'enemy'; body: Unit; radius: number }
	| { id: number; kind: 'structure'; body: MissionStructure | RaidWeakPoint; radius: number }
	| { id: number; kind: 'post'; body: RoutePost; radius: number };
export const combatTargets = function (state: CombatStateView): CombatTarget[] {
	const bounds = state.mission?.map ?? ARENA;
	const targets: CombatTarget[] = [];
	for (const body of state.enemies) {
		if (body.hp > 0 && isFieldContact(body, bounds)) targets.push({ id: body.id, kind: 'enemy', body, radius: enemyRadius(body) });
	}
	for (const { id, body } of missionStructures(state.mission)) {
		if (body.hp > 0) targets.push({ id, kind: 'structure', body, radius: FACILITY_RADIUS });
	}
	for (const body of state.mission?.raidWeakPoints ?? []) {
		if (body.hp > 0) targets.push({ id: body.id, kind: 'structure', body, radius: RAID_WEAK_RADIUS });
	}
	for (const body of state.mission?.routePosts ?? []) {
		if (body.hp > 0) targets.push({ id: body.id, kind: 'post', body, radius: getRoutePostProfile(body.kind).radius });
	}
	return targets;
};
const spottedTarget = function (state: CombatStateView, target: CombatTarget) { return pointInSquadSight(state, target.body); };
// Direct aim can hit yard equipment. Leave it out of squad orders, sensors
// and automatic target selection so a crate never competes with a combatant.
export const playerCombatTargets = function (state: CombatStateView, includeScenery = false): CombatTarget[] {
	return combatTargets(state).filter(function (target) {
		if (target.kind === 'enemy' && target.body.batteryOffline) return false;
		return (includeScenery || target.kind !== 'post' || !target.body.scenery) && spottedTarget(state, target);
	});
};
export const distance = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
export const angleDelta = function (from: number, to: number) { return Math.atan2(Math.sin(to - from), Math.cos(to - from)); };
const clamp = function (value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); };
const foundationFields = new WeakMap<CombatStateView, { terrain: FieldTerrain | undefined; pads: readonly Point[]; field: ObstacleField }>();
const groundNavigation = function (state: CombatStateView): ObstacleField | undefined {
	const terrain = state.mission?.map.terrain;
	// The concrete pads remain after the carriage is destroyed. Keep a stable obstacle
	// field so every ground mover shares the terrain pathfinder's clearance cache.
	const pads: Point[] = [];
	for (const unit of state.enemies) if (isFixedEmplacement(unit.kind)) pads.push(unit);
	for (const wreck of state.wrecks) if (isFixedEmplacement(wreck.kind)) pads.push(wreck);
	if (!pads.length) return terrain;
	const cached = foundationFields.get(state);
	if (cached && cached.terrain === terrain && cached.pads.length === pads.length
		&& pads.every(function (pad, i) { const at = cached.pads[i]; return at && at.x === pad.x && at.y === pad.y; })) return cached.field;
	const footprints = pads.map(function ({ x, y }) { return { x, y, width: EMPLACEMENT_RADIUS * 2, depth: EMPLACEMENT_RADIUS * 2 }; });
	const field = { obstacles: [...terrain?.obstacles ?? [], ...footprints] };
	foundationFields.set(state, { terrain, pads: footprints, field });
	return field;
};
const rigPositionClear = function (point: Point, bounds: { width: number; height: number }, terrain: ObstacleField | undefined) {
	return point.x >= EDGE_CLEARANCE && point.x <= bounds.width - EDGE_CLEARANCE
		&& point.y >= EDGE_CLEARANCE && point.y <= bounds.height - EDGE_CLEARANCE
		&& (!terrain || terrainPointClear(terrain, point, RIG_RADIUS));
};

export const squadOrderDestinationClear = function (state: CombatStateView, point: Point): boolean {
	return rigPositionClear(point, state.mission?.map ?? ARENA, groundNavigation(state));
};

export const squadMoveDestinations = function (state: CombatStateView, pilotIds: readonly string[], point: Point): ReadonlyMap<string, Point> | undefined {
	const pilots = new Set(pilotIds);
	const squad = state.squadmates.filter(function (mate) { return mate.hp > 0 && pilots.has(mate.pilotId); });
	if (squad.length === 0 || squad.length !== pilots.size || !squadOrderDestinationClear(state, point)) return undefined;
	const separation = 2 * (RIG_RADIUS + SQUAD_ARRIVAL_RADIUS) + 4;
	const candidates = [{ ...point }, ...[separation, separation * 2].flatMap(function (radius) {
		return Array.from({ length: 8 }, function (_, index) {
			const angle = Math.PI / 4 * index;
			return { x: point.x + radius * Math.cos(angle), y: point.y + radius * Math.sin(angle) };
		});
	})];
	const destinations = new Map<string, Point>();
	for (const mate of squad) {
		const at = candidates.find(function (candidate) {
			return squadOrderDestinationClear(state, candidate)
				&& [...destinations.values()].every(function (used) { return distance(candidate, used) >= separation - .001; });
		});
		if (!at) return undefined;
		destinations.set(mate.pilotId, at);
	}
	return destinations;
};

const moveBody = function (body: Point, dx: number, dy: number, bounds: { width: number; height: number }, terrain: ObstacleField | undefined, radius: number, blockers?: readonly Point[], mover = body) {
	const x = clamp(body.x + dx, EDGE_CLEARANCE, bounds.width - EDGE_CLEARANCE);
	const y = clamp(body.y + dy, EDGE_CLEARANCE, bounds.height - EDGE_CLEARANCE);
	const at = terrain ? moveOnTerrain(terrain, body, { x, y }, radius) : { x, y };
	const end = blockers?.length ? slideAlongRigs(body, at, blockers, mover) : at;
	if (end !== at) {
		// A slide along a rig must not push the mover through an adjacent wall.
		if (end.x < EDGE_CLEARANCE || end.x > bounds.width - EDGE_CLEARANCE || end.y < EDGE_CLEARANCE || end.y > bounds.height - EDGE_CLEARANCE) return;
		if (terrain && !terrainPathClear(terrain, body, end, radius)) return;
	}
	body.x = end.x; body.y = end.y;
};
const advanceDrive = function (body: RigBody, targetSpeed: number, acceleration: number, dt: number, bounds: { width: number; height: number }, terrain: ObstacleField | undefined, blockers: readonly Point[], mover: Point = body) {
	const constrained = terrain !== undefined || blockers.length > 1;
	const previous = constrained ? body.motorSpeed ?? body.speed : body.speed;
	const speedingUp = previous * (targetSpeed - previous) >= 0;
	const motorSpeed = previous + (targetSpeed - previous) * Math.min(1, dt * acceleration * (speedingUp ? 0.75 : 1));
	const x = body.x; const y = body.y;
	moveBody(body, Math.cos(body.angle) * motorSpeed * dt, Math.sin(body.angle) * motorSpeed * dt, bounds, terrain, RIG_RADIUS, blockers, mover);
	if (!constrained) {
		body.motorSpeed = undefined;
		body.speed = motorSpeed;
		return;
	}
	// Keep the engine running at its latched setting while a wall absorbs the
	// normal component of motion. Instruments and footsteps use ground speed.
	body.motorSpeed = motorSpeed;
	if (dt > 0) body.speed = Math.sign(motorSpeed) * Math.hypot(body.x - x, body.y - y) / dt;
};
const advanceArcadeDrive = function (player: CombatStateView['player'], heading: number | undefined, targetSpeed: number, acceleration: number, dt: number, bounds: { width: number; height: number }, terrain: ObstacleField | undefined, blockers: readonly Point[]) {
	if (dt <= 0) return;
	const speed = Math.abs(player.speed);
	const travelAngle = player.travelAngle ?? (player.angle + (player.speed < 0 ? Math.PI : 0));
	// Blend world-space velocities. On release the remaining throttle can only sustain or slow the current motion.
	const blend = Math.min(1, dt * acceleration);
	const carry = speed * (1 - blend);
	const thrust = (heading === undefined ? Math.min(speed, targetSpeed) : targetSpeed) * blend;
	const targetAngle = heading ?? travelAngle;
	const vx = Math.cos(travelAngle) * carry + Math.cos(targetAngle) * thrust;
	const vy = Math.sin(travelAngle) * carry + Math.sin(targetAngle) * thrust;
	const x = player.x; const y = player.y;
	moveBody(player, vx * dt, vy * dt, bounds, terrain, RIG_RADIUS, blockers);
	// Carry only the motion that survived a wall slide or the edge of the field.
	const dx = player.x - x; const dy = player.y - y;
	player.speed = Math.hypot(dx, dy) / dt;
	player.travelAngle = Math.atan2(dy, dx);
};
const travelHeading = function (terrain: ObstacleField | undefined, from: Point, to: Point, radius: number) {
	const next = terrain ? terrainWaypoint(terrain, from, to, radius) : to;
	return Math.atan2(next.y - from.y, next.x - from.x);
};
const flightTerrainCache = new WeakMap<FieldTerrain, Map<number, FieldTerrain>>();
const flightTerrain = function (terrain: FieldTerrain | undefined, kind: 'helicopter' | 'vtol'): FieldTerrain | undefined {
	if (!terrain) return undefined;
	// Aircraft follow the surface, so compare their local clearance to obstacle heights.
	const clearance = aircraftGroundClearance(kind);
	const levels = flightTerrainCache.get(terrain) ?? new Map<number, FieldTerrain>();
	let level = levels.get(clearance);
	if (!level) {
		level = { ...terrain, obstacles: (terrain.flightObstacles ?? terrain.obstacles).filter(function (obstacle) { return obstacle.height >= clearance; }) };
		levels.set(clearance, level); flightTerrainCache.set(terrain, levels);
	}
	return level.obstacles.length ? level : undefined;
};
export const createState = function (options: { difficulty?: Difficulty; frame?: FrameId; starter?: WeaponId; seed?: number } = {}): State {
	const inferred = options.starter ? FRAMES.find(function (candidate) { return canEquipWeapon(candidate.id, 0, options.starter ?? candidate.starter); })?.id : undefined;
	const frame = getFrame(options.frame ?? inferred ?? 'warden');
	const starter = options.starter ?? frame.starter;
	const slot = getHardpoints(frame.id).findIndex(function (_hardpoint, index) { return canEquipWeapon(frame.id, index, starter); });
	if (slot < 0) throw new RangeError(`${starter} cannot equip to ${frame.id}`);
	return {
		frame: frame.id, difficulty: options.difficulty ?? 'standard', phase: 'combat', loadout: [{ ...createMount(starter), slot }], seed: options.seed ?? 1, strikes: [],
		stats: { damageDealt: 0, damageTaken: 0, relayDamage: 0, shotsFired: 0, shotsHit: 0, overheats: 0, killScore: 0, commanderDestroyed: false },
		player: { x: 900, y: 780, angle: -Math.PI / 2, turret: -Math.PI / 2, throttle: 0, speed: 0, hp: 100, heat: 0, overheated: false, headlightsOn: false }, squadmates: [],
		relay: 100, enemies: [], shots: [], effects: [], wave: 1, spawned: 0, spawnIn: 4, intermission: 0,
		cannonIn: 0, time: 0, kills: 0, shake: 0, beams: [], laserIgnitions: [],
		// The legacy single-beam view is derived from the authoritative slot list.
		get beam() { return this.beams.find(function (beam) { return beam.squadmateId === undefined && beam.owner === undefined; }); },
		set beam(value) { this.beams = value ? [{ ...value, slot: value.slot ?? 0 }] : []; },
		outcome: 'playing', nextId: 1,
		coolantCharges: 2, coolantHeld: false, warnings: [], wrecks: [], events: [],
	};
};
const burst = function (state: CombatStateView, at: Point & { elevation?: number }, size: number, color: string, detail: Pick<Effect, 'modelId' | 'source' | 'slot' | 'squadmateId' | 'feedback'> = {}): Effect {
	const elevation = at.elevation ?? groundHeight(state.mission?.map.terrain, at) + 36;
	const effect: Effect = { x: at.x, y: at.y, elevation, size, color, life: detail.feedback ? 0.75 : 0.5, ...detail };
	state.effects.push(effect); return effect;
};
const feedbackFamily = function (kind: Shot['kind'] | WeaponDefinition['kind']): FeedbackFamily | undefined {
	if (kind === 'bullet' || kind === 'cannon' || kind === 'missile' || kind === 'rocket') return kind;
	return undefined;
};
const dashTracerRound = function (kind: WeaponDefinition['kind'], rounds: number, slot: number) {
	// Post-fire reserves give each gun its own cadence without a new counter.
	// Stagger the dashes on equally loaded neighboring mounts.
	return kind === 'bullet' && (rounds + slot) % 3 === 0;
};
const muzzleFlash = function (state: CombatStateView, origin: SpatialPoint, direction: SpatialPoint, weapon: WeaponDefinition, slot: number, source: Pick<Shot, 'owner' | 'squadmateId'>, family = feedbackFamily(weapon.kind), recoil = 1) {
	const feedback: WeaponCue | undefined = family ? { type: 'fire', family, heavy: family === 'artillery' || weapon.splash > 0, shooter: source.owner ?? source.squadmateId ?? 0, time: state.time, direction, slot, recoil } : undefined;
	burst(state, origin, 20, weapon.color, { source: 'muzzle', modelId: weapon.modelId, slot, ...(source.squadmateId === undefined ? {} : { squadmateId: source.squadmateId }), ...(feedback ? { feedback } : {}) });
};
export const createEnemyLoadout = function (kind: PresetEnemyKind, commander = false, tier: WeaponTier = 0): WeaponMount[] {
	return getEnemyHardpoints(kind, commander).flatMap(function (hardpoint, slot) {
		const weapon = hardpoint.family === 'launcher' ? 'stream-missiles' : hardpoint.weapons.includes('autocannon') ? 'autocannon' : 'machine-gun';
		return hardpoint.weapons.includes(weapon) ? [{ ...createMount(weaponIdForTier(weapon, tier)), slot }] : [];
	});
};
const enemyMounts = function (enemy: Unit): WeaponMount[] {
	if (enemy.catalog || enemy.kind === 'silo-turret') return enemy.loadout ?? [];
	const hardpoints = getEnemyHardpoints(enemy.kind, enemy.commander);
	const seen = new Set<number>();
	return (enemy.loadout ??= createEnemyLoadout(enemy.kind, enemy.commander)).filter(function (mount, index) {
		const slot = mount.slot ?? index; const hardpoint = hardpoints[slot];
		if (seen.has(slot) || hardpoint?.family !== getWeapon(mount.weapon).family || !hardpoint.weapons.includes(getWeapon(mount.weapon).modelId)) return false;
		seen.add(slot); mount.slot = slot; return true;
	});
};
export const enemyReactor = function (enemy: Unit): ReactorState { return enemy.reactor ??= { heat: 0, overheated: false }; };
export const enemyWeight = function (enemy: Unit) {
	if (enemy.catalog) return frameWeight(enemy.catalog.frameId, enemyMounts(enemy));
	const stats = ENEMY_STATS[enemy.kind];
	return weightMetrics(stats.mass, stats.recommendedMass, enemyMounts(enemy));
};
const targetVolume = function (target: CombatTarget, terrain: FieldTerrain | undefined): HitVolume {
	if (target.kind === 'post') return routePostVolume(target.body, terrain);
	if (target.kind === 'structure' && 'component' in target.body) {
		const { x, y } = target.body;
		return { x, y, radius: RAID_WEAK_RADIUS, halfHeight: RAID_WEAK_HEIGHT / 2, elevation: groundHeight(terrain, target.body) + RAID_WEAK_HEIGHT / 2 };
	}
	return target.kind === 'enemy' ? enemyVolume(target.body, terrain) : facilityVolume(target.body, target.radius, terrain);
};
type ProjectileContact = CombatTarget & { volume: HitVolume };
const projectileContacts = function (targets: readonly CombatTarget[], terrain: FieldTerrain | undefined): ProjectileContact[] {
	return targets.map(function (target) { return { ...target, volume: targetVolume(target, terrain) }; });
};
// The same hit volumes govern mouse acquisition and impacts. Take the midpoint
// inside the foremost volume so the sights stay on the cursor at any elevation.
export const reticleContact = function (state: CombatStateView, ray: { start: SpatialPoint; end: SpatialPoint }) {
	const contacts = projectileContacts(playerCombatTargets(state, true), state.mission?.map.terrain);
	const hit = firstHit3D(hitSegment(ray.start, ray.end), volumeTargets(contacts), { tieTolerance: hitFractionTolerance });
	if (!hit) return undefined;
	const { id: target, fraction } = hit;
	const reverse = hitVolumeFraction(ray.end, ray.start, target.volume);
	if (reverse === undefined) return undefined;
	return { id: target.id, aim: pointAlong(ray.start, ray.end, (fraction + 1 - reverse) / 2) };
};
export const CONE_NEAR_RANGE = 850;
export const coneRange = function (state: CombatStateView) {
	return Math.max(CONE_NEAR_RANGE, missileLockRange(state.frame, state.loadout), mortarProfile(state.frame) ? HARROW_MAX_RANGE : 0);
};
// Direct mouse hits preserve the exact point on the contact. Only near misses
// and controller aim converge the mounts independently of manual steering.
const usesCone = function (aim: AimPoint) {
	return 'controller' in aim || 'mouseGround' in aim && !('elevation' in aim);
};
const outsideCursorDeadZone = function (p: Point, ground: Point, aim: Point) {
	return distance(ground, p) > RIG_RADIUS && distance(aim, p) > RIG_RADIUS;
};
export const coneBearing = function (p: RigBody, aim: AimPoint): number | undefined {
	if ('controller' in aim) return p.turret;
	if (!('mouseGround' in aim)) return undefined;
	// A hit above the ground can have a different bearing from the end of the ray.
	const { x, y } = aim;
	const steering = aim.steeringToAim && outsideCursorDeadZone(p, aim.mouseGround, aim);
	return x === p.x && y === p.y ? undefined : playerConeHeading(p.angle, p.turret, Math.atan2(y - p.y, x - p.x), steering);
};
// The cone is drawn on terrain. Follow the isometric camera ray through
// the airframe to that surface, keeping physical arc and range checks in world space.
const conePoint = function (state: CombatStateView, target: CombatTarget): Point {
	if (target.kind !== 'enemy' || (target.body.kind !== 'helicopter' && target.body.kind !== 'vtol')) return target.body;
	const terrain = state.mission?.map.terrain;
	const center = enemyVolume(target.body, terrain);
	const elevation = Math.min(0, terrain?.elevation?.minHeight ?? 0);
	const drop = center.elevation - elevation;
	const end = { x: center.x - drop, y: center.y - drop, elevation };
	const hit = terrain?.elevation && groundContact(terrain, center, end);
	return hit ? pointAlong(center, end, hit.fraction) : end;
};
const assistAngle = function (p: RigBody, body: Point, point: Point, bearing: number) {
	// An aircraft passing overhead can project ahead of rear-facing guns.
	// Forward-only mounts cannot converge back through the chassis.
	if ((body.x - p.x) * Math.cos(bearing) + (body.y - p.y) * Math.sin(bearing) <= 0) return Infinity;
	const delta = Math.abs(angleDelta(bearing, Math.atan2(point.y - p.y, point.x - p.x)));
	return delta <= CONE_HALF_ANGLE + 1e-9 ? delta : Infinity;
};
// The cursor can move ahead of the torso. Wait for both cones to cover the contact.
const coneAligned = function (state: CombatStateView, aim: AimPoint, target: CombatTarget) {
	const p = state.player;
	const bearing = coneBearing(p, aim);
	if (bearing === undefined || !inFiringArc(p, p.angle, target.body)) return false;
	const point = conePoint(state, target);
	return Number.isFinite(assistAngle(p, target.body, point, bearing))
		&& (bearing === p.turret || Number.isFinite(assistAngle(p, target.body, point, p.turret)));
};
export const coneTarget = function (state: CombatStateView, inRange: (point: Point, range: number) => boolean, bearing = state.player.turret): number | undefined {
	const p = state.player;
	let best: CombatTarget | undefined;
	let angle = Infinity;
	let range = Infinity;
	for (const target of playerCombatTargets(state, true)) {
		// Combatants precede posts, and scenery is surveyed last.
		if (target.kind === 'post' && best && (best.kind !== 'post' || target.body.scenery && !best.body.scenery)) break;
		const { body } = target;
		if (!inFiringArc(p, p.angle, body)) continue;
		const delta = assistAngle(p, body, conePoint(state, target), bearing);
		if (!Number.isFinite(delta) || delta > angle) continue;
		const separation = distance(p, body);
		if (!separation || delta === angle && separation >= range || !inRange(body, separation)) continue;
		best = target;
		angle = delta;
		range = separation;
	}
	return best?.id;
};
export const mouseAim = function (state: CombatStateView, ray: { start: SpatialPoint; end: SpatialPoint }, inRange: (point: Point, range: number) => boolean, steeringToAim = false) {
	const mouseGround = { x: ray.end.x, y: ray.end.y };
	const direct = reticleContact(state, ray);
	const aim = { ...(direct?.aim ?? mouseGround), mouseGround, steeringToAim };
	// The cone holds at the stop behind the rig, but a rear cursor must not acquire a target there.
	const bearing = inFiringArc(state.player, state.player.angle, mouseGround) ? coneBearing(state.player, aim) : undefined;
	return { aim, id: direct?.id ?? (bearing === undefined ? undefined : coneTarget(state, inRange, bearing)) };
};
const contactObstructs = function (origin: SpatialPoint, at: SpatialPoint, id: number, contacts: readonly CombatTarget[], terrain: FieldTerrain | undefined) {
	return contacts.some(function (other) {
		return other.id !== id && other.body.hp > 0 && hitVolumeFraction(origin, at, targetVolume(other, terrain)) !== undefined;
	});
};
// A mech supplies its chassis hardpoints. A silo supplies one swiveling weapon rig.
type WeaponPlatform = FrameId | WeaponRig;
const acceptsMount = function (platform: WeaponPlatform, slot: number, weapon: WeaponId) {
	return typeof platform === 'string' ? canEquipWeapon(platform, slot, weapon) : slot === 0;
};
export const missileLockRange = function (platform: WeaponPlatform, loadout: readonly WeaponMount[]): number {
	return loadout.reduce(function (range, mount, index) {
		const weapon = getWeapon(mount.weapon);
		return !mount.offline && weapon.kind === 'missile' && acceptsMount(platform, mount.slot ?? index, mount.weapon) ? Math.max(range, weapon.range) : range;
	}, 0);
};
interface FireContact { id: number; body: Point & { hp?: number }; volume: HitVolume; airborne?: boolean }
const contactAlive = function (contact: FireContact): boolean { return (contact.body.hp ?? 1) > 0; };
const weaponContacts = function (targets: readonly CombatTarget[], terrain: FieldTerrain | undefined): FireContact[] {
	return targets.map(function (target) { return { id: target.id, body: target.body, volume: targetVolume(target, terrain), airborne: !groundArtilleryTarget(target) }; });
};
const trackMissile = function (rig: RigBody, platform: WeaponPlatform, loadout: readonly WeaponMount[], targets: readonly FireContact[], target: FireContact | undefined, terrain: FieldTerrain | undefined): 'NO GUIDANCE' | 'OUT OF RANGE' | 'OUT OF ARC' | 'BLOCKED' | 'TRACKING' {
	const range = missileLockRange(platform, loadout);
	if (!target || range === 0) return 'NO GUIDANCE';
	if (!withinWeaponRange(distance(rig, target.body), range)) return 'OUT OF RANGE';
	if (!inFiringArc(rig, rig.angle, target.body)) return 'OUT OF ARC';
	const origin = typeof platform === 'string' ? playerVolume(rig, platform, terrain) : weaponPivot(platform, weaponBase(rig, terrain), rig.turret);
	const at = target.volume;
	if (terrain && terrainShotFraction(terrain, origin, at) !== undefined) return 'BLOCKED';
	if (targets.some(function (other) { return other.id !== target.id && contactAlive(other) && hitVolumeFraction(origin, at, other.volume) !== undefined; })) return 'BLOCKED';
	return 'TRACKING';
};
export const insideMissileMinimumRange = function (range: number): boolean { return range < MISSILE_MIN_RANGE - 1e-9; };
export const missileTracking = function (state: CombatStateView, id: number) {
	if (state.player.overheated) return 'NO GUIDANCE';
	const terrain = state.mission?.map.terrain;
	const targets = combatTargets(state);
	const known = targets.some(function (target) { return target.id === id && spottedTarget(state, target); });
	const contacts = weaponContacts(targets, terrain);
	return trackMissile(state.player, state.frame, state.loadout, contacts, known ? contacts.find(function (target) { return target.id === id; }) : undefined, terrain);
};
export const missileLockLabel = function (state: CombatStateView, id: number): string {
	const status = missileTracking(state, id);
	const value = state.player.missileLock?.targetId === id ? state.player.missileLock.progress : 0;
	const progress = value >= 1 - 1e-9 ? 1 : value;
	const target = status === 'TRACKING' && progress < 1 && state.enemies.find(function (candidate) { return candidate.id === id; });
	const field = target && ecmDelay(state, target, false) > 1;
	return `${status === 'TRACKING' ? progress >= 1 ? 'LOCKED' : field ? 'ECM' : 'ACQUIRING' : status} ${Math.floor(progress * 100)}%`;
};
// At a player stop, the mounts can finish aiming out to the hash. Direct
// aim still follows the torso while turning, and AI rigs retain full traverse.
const reachesPastStop = function (state: CombatStateView, rig: RigBody, at: Point) {
	if (rig !== state.player) return false;
	const twist = angleDelta(rig.angle, rig.turret);
	if (Math.abs(twist) < PLAYER_TORSO_LIMIT - 1e-9) return false;
	const offset = Math.sign(twist) * angleDelta(rig.turret, Math.atan2(at.y - rig.y, at.x - rig.x));
	return offset >= 0 && offset <= CONE_HALF_ANGLE + 1e-9;
};
const rigAimAligned = function (state: CombatStateView, rig: RigBody, at: Point, tolerance: number) {
	return Math.abs(angleDelta(rig.turret, Math.atan2(at.y - rig.y, at.x - rig.x))) <= tolerance || reachesPastStop(state, rig, at);
};
const rigConvergence = function (state: CombatStateView, rig: RigBody, at: SpatialPoint, assisted = false) {
	return assisted || reachesPastStop(state, rig, at) ? at : projectAim(rig, rig.turret, at);
};
const rigAimPoint = function (state: CombatStateView, rig: RigBody, assisted = false): SpatialPoint | undefined {
	if (rig.targetId === undefined) return undefined;
	const target = combatTargets(state).find(function (candidate) { return candidate.id === rig.targetId && spottedTarget(state, candidate); });
	if (!target) return undefined;
	const at = targetVolume(target, state.mission?.map.terrain);
	return rigConvergence(state, rig, at, assisted);
};
export const playerAimPoint = function (state: CombatStateView, aim?: AimPoint): SpatialPoint | undefined {
	if (aim && 'elevation' in aim) return rigConvergence(state, state.player, aim);
	return rigAimPoint(state, state.player, aim && usesCone(aim));
};
export const squadmateAimPoint = function (state: CombatStateView, mate: Squadmate): SpatialPoint | undefined {
	return rigAimPoint(state, mate);
};
const closestRig = function (player: RigBody, squadmates: readonly Squadmate[], point: Point): RigBody | Squadmate {
	return squadmates.reduce<RigBody | Squadmate>(function (closest, mate) { return mate.hp > 0 && distance(point, mate) < distance(point, closest) ? mate : closest; }, player);
};
const convoyTarget = function (rig: RigBody | Squadmate, haulers: readonly Hauler[], enemy: Point) {
	return haulers.reduce<RigBody | Squadmate | Hauler>(function (nearest, hauler) {
		return distance(enemy, hauler) < distance(enemy, nearest) ? hauler : nearest;
	}, rig);
};
const haulerVolume = function (hauler: Hauler, terrain: FieldTerrain | undefined): HitVolume {
	return { x: hauler.x, y: hauler.y, elevation: groundHeight(terrain, hauler) + 18, halfHeight: 18, radius: 24 };
};
const enemyTargetVolume = function (state: CombatStateView, target: Point): HitVolume {
	const terrain = state.mission?.map.terrain;
	const hauler = state.mission?.convoy?.haulers.find(function (truck) { return truck === target; });
	if (hauler) return haulerVolume(hauler, terrain);
	if (target === state.player) return playerVolume(target, state.frame, terrain);
	const mate = state.squadmates.find(function (candidate) { return candidate === target; });
	return mate ? playerVolume(mate, mate.frameId, terrain) : facilityVolume(target, 42, terrain);
};
export const enemyAimPoint = function (state: CombatStateView, enemy: Unit): SpatialPoint | undefined {
	if (enemy.crew) return enemy.track && projectAim(enemy, enemy.angle, enemy.track.observed);
	const relay = relayPosition(state);
	const operator = enemy.catalog ?? enemy.silo;
	if (operator) {
		const targetId = operator.targetId;
		if (targetId === undefined) return undefined;
		const target = friendlyContacts(state, relay).find(function (contact) { return contact.id === targetId; });
		return target ? projectAim(enemy, enemy.angle, target.volume) : undefined;
	}
	const rig = convoyTarget(closestRig(state.player, state.squadmates, enemy), liveHaulers(state.mission?.convoy), enemy);
	const target = enemy.squad ? enemy.squad.target === 'relay' && relay ? relay : rig : !relay || enemy.commander || distance(enemy, rig) < ENEMY_STATS[enemy.kind].aggro ? rig : relay;
	return projectAim(enemy, enemy.angle, enemyTargetVolume(state, target));
};
export { isEnemyMech };
const enemyRigSpeedMultiplier = function (enemy: Unit) { return rigSpeedMultiplier(isEnemyMech(enemy) && enemy.reactor?.overheated === true); };
const enemyCanFire = function (enemy: Unit, target: Point): boolean { return !isEnemyMech(enemy) || inFiringArc(enemy, enemy.hullAngle ?? enemy.angle, target); };
const volleySpacing = function (weapon: WeaponDefinition): number { return weapon.kind === 'pulse-laser' ? .1 : .1 * getWeaponTier(weapon.tier).interval; };
// Keep the first round on aim even when ammunition or heat cuts a burst short.
const scatterPosition = function (index: number) { return index % 2 === 0 ? index / 2 : -(index + 1) / 2; };
const fanPosition = function (projectile: number, count: number): number { return projectile - (count - 1) / 2; };
const tubeIndex = function (count: number, sequence: number): number { return count > 0 ? sequence % count : 0; };
const weaponBase = function (body: WeaponBody, terrain: FieldTerrain | undefined, aim?: Point): WeaponBody {
	if (!terrain?.elevation) return body;
	const groundElevation = groundHeight(terrain, body);
	return { ...body, groundElevation, ...(aim ? { aimSlope: groundAimSlope(terrain, body, aim, groundElevation) } : {}) };
};
// Long barrels can extend through a thin wall while the hull is still outside.
const exposedMuzzle = function (terrain: FieldTerrain | undefined, body: Point, muzzle: SpatialPoint): SpatialPoint {
	if (!terrain) return muzzle;
	const base = { x: body.x, y: body.y, elevation: muzzle.elevation };
	const entry = terrainShotFraction(terrain, base, muzzle);
	return entry === undefined ? muzzle : pointAlong(base, muzzle, entry);
};
const muzzleBlocked = function (terrain: FieldTerrain, body: Point, muzzle: SpatialPoint, target: SpatialPoint) {
	return exposedMuzzle(terrain, body, muzzle) !== muzzle || terrainShotFraction(terrain, muzzle, target) !== undefined;
};
const launchEnemy = function (state: CombatStateView, enemy: PresetUnit, mount: WeaponMount, target: Point, damage: number): boolean {
	if (!enemyCanFire(enemy, target)) return false;
	const angle = enemy.angle;
	const slot = mount.slot ?? 0; const weapon = getWeapon(mount.weapon);
	const quality = getWeaponTier(weapon.tier);
	const speedFactor = weapon.family === 'ballistic' ? 4 : 1;
	const speed = (enemy.kind === 'tank' ? 330 : 230) * quality.speed * speedFactor;
	const life = 2.5 / speedFactor;
	const at = enemyTargetVolume(state, target);
	const aim = projectAim(enemy, angle, at);
	const rig = getEnemyWeaponRig(enemy.kind, Boolean(enemy.commander))[slot];
	if (!rig) throw new RangeError(`Missing weapon rig ${enemy.kind}/${slot}`);
	const remaining = weapon.ammunition ? Math.max(0, mount.rounds - 1) : mount.rounds;
	const terrain = state.mission?.map.terrain;
	const base = weaponBase(enemy, terrain);
	const origin = getEnemyMuzzle(enemy.kind, Boolean(enemy.commander), slot, base, angle, tubeIndex(rig.tubes.length, remaining), aim);
	if (terrain && muzzleBlocked(terrain, enemy, origin, at)) return false;
	if (!consumeFire(mount, enemyReactor(enemy))) return false;
	const direction = weaponDirection(rig, base, angle, aim);
	const mate = state.squadmates.find(function (candidate) { return candidate === target; });
	const hauler = state.mission?.convoy?.haulers.find(function (truck) { return truck === target; });
	const enemyTarget: EnemyTarget = hauler ? { haulerId: hauler.id } : mate ? { squadmateId: mate.pilotId } : target === state.player ? 'player' : 'relay';
	state.shots.push({ ...origin, origin, age: 0, vx: direction.x * speed, vy: direction.y * speed, vElevation: direction.elevation * speed, life, kind: 'enemy', target: undefined, damage: damage * quality.damage / weapon.projectiles,
		weapon: mount.weapon, slot, owner: enemy.id, ownerKind: enemy.kind, ...(weapon.kind === 'missile' ? { enemyTarget } : {}),
		...(dashTracerRound(weapon.kind, mount.rounds, slot) ? { dashTracer: true } : {}) });
	muzzleFlash(state, origin, direction, weapon, slot, { owner: enemy.id });
	mount.firing = true;
	return true;
};
const fireEnemyMount = function (state: CombatStateView, enemy: PresetUnit, mount: WeaponMount, target: Point, damage: number) {
	const weapon = getWeapon(mount.weapon);
	const delayed = weapon.kind === 'rocket' || weapon.stream;
	let emitted = 0;
	for (let round = 0; round < (delayed ? 1 : weapon.projectiles); round++) {
		if (!launchEnemy(state, enemy, mount, target, damage)) break;
		emitted++;
	}
	if (emitted === 0) return;
	mount.cooldown = weapon.interval;
	if (delayed && weapon.projectiles > 1 && usableMount(mount) && !enemyReactor(enemy).overheated) mount.rocketVolley = { remaining: Math.min(weapon.projectiles - 1, mount.rounds), nextIn: volleySpacing(weapon) };
};
interface RigGunner {
	duelist?: DuelPilot;
	earlyLaserTrack?: EnemyTrack | undefined;
	freeHeading?: number;
	body: RigBody;
	platform: WeaponPlatform;
	loadout: WeaponMount[];
	pose: AuthoredPoseContext | undefined;
	shots: () => number;
	countShot: () => number;
	spread: number;
	damage: number;
	source: Pick<Shot, 'owner' | 'squadmateId'>;
}
const mountedMuzzle = function (gunner: RigGunner, base: WeaponBody, slot: number, round: number | undefined, target: SpatialPoint | undefined) {
	const { platform, body: { turret } } = gunner;
	if (typeof platform !== 'string') return rigMuzzle(platform, base, turret, round, target);
	const tube = round === undefined ? undefined : tubeIndex(getPlayerWeaponRig(platform)[slot]?.tubes.length ?? 0, round);
	return getPlayerMuzzle(platform, slot, base, turret, tube, target, gunner.pose);
};
const mountedDirection = function (gunner: RigGunner, base: WeaponBody, slot: number, origin: SpatialPoint, target?: SpatialPoint) {
	const { platform, body: { turret } } = gunner;
	const heading = target ? turret : gunner.freeHeading ?? turret;
	return typeof platform === 'string' ? getPlayerFiringDirection(platform, slot, base, heading, origin, target) : weaponDirection(platform, base, heading, target);
};
const launchWeapon = function (state: CombatStateView, gunner: RigGunner, base: WeaponBody, mount: WeaponMount, angle: number, slot: number, selected: FireContact | undefined, aim: SpatialPoint | undefined, volleyRound?: number, committedDirection?: SpatialPoint) {
	const weapon = getWeapon(mount.weapon);
	if (weapon.kind === 'laser') throw new RangeError('Beam weapons do not launch projectiles');
	const { body, platform, source } = gunner;
	gunner.countShot();
	// Each rack cycles its own physical exits even when both triggers are held.
	const terrain = state.mission?.map.terrain;
	const muzzle = mountedMuzzle(gunner, base, slot, mount.rounds, aim);
	const origin = exposedMuzzle(terrain, body, muzzle);
	const direction = committedDirection ?? mountedDirection(gunner, base, slot, origin, aim);
	// The six tubes cover a deterministic fan, including every follow-up.
	const saturation = [0, -2, 2, -1, 1, -.5][volleyRound ?? 0] ?? 0;
	const dispersion = platform === 'morrow-saturation' && weapon.kind === 'rocket' ? saturation * .043 + (slot === 0 ? -.023 : .023) : 0;
	const spread = (angle - body.turret + dispersion) * rigStats(body.build).spread; const cosine = Math.cos(spread); const sine = Math.sin(spread);
	const loft = weapon.kind === 'missile' ? selected : undefined;
	const bearing = Math.atan2(direction.y, direction.x) + spread;
	const heading = loft
		? { x: Math.cos(bearing) * Math.cos(MISSILE_LAUNCH_PITCH), y: Math.sin(bearing) * Math.cos(MISSILE_LAUNCH_PITCH), elevation: Math.sin(MISSILE_LAUNCH_PITCH) }
		: { x: direction.x * cosine - direction.y * sine, y: direction.y * cosine + direction.x * sine, elevation: direction.elevation };
	// Short shots bend back sooner. Long shots get a sustained climb before terminal homing.
	const missileLoftSeconds = loft ? clamp(distance(origin, loft.body) / weapon.speed * .62, .14, .9) : undefined;
	state.shots.push({ ...origin, origin, age: 0, vx: heading.x * weapon.speed, vy: heading.y * weapon.speed, vElevation: heading.elevation * weapon.speed, life: weapon.range / weapon.speed + (loft ? .15 : 0),
		...(missileLoftSeconds === undefined ? {} : { missileLoftSeconds, tracking: rigStats(body.build).tracking }),
		...(body.armTrack && body.armTrack.progress === 1 && weapon.family !== 'launcher' ? { called: body.armTrack } : {}),
		kind: weapon.kind, weapon: weapon.id, slot, target: weapon.kind === 'missile' ? selected?.id : undefined, damage: weapon.damage * gunner.damage, ...source,
		...(weapon.splash > 0 ? { splash: weapon.splash } : {}), ...(weapon.piercing ? { hitIds: [] } : {}),
		...(dashTracerRound(weapon.kind, mount.rounds, slot) ? { dashTracer: true } : {}) });
	if (weapon.modelId !== 'scattergun' || !volleyRound) muzzleFlash(state, origin, heading, weapon, slot, source, undefined, rigStats(body.build).recoil);
};
export const getEnemyDefense = function (state: CombatStateView, enemy: Unit): { frontalMultiplier: number; exposed: boolean; enraged: boolean } {
	if (enemy.brood) return { frontalMultiplier: 1, exposed: false, enraged: enemy.brood === 'matriarch' && enemy.hp < enemy.maxHp * .5 };
	if (enemy.catalog) return { frontalMultiplier: hasBastionPlate(enemy.catalog.frameId) ? BASTION_PLATE_DAMAGE : 1, exposed: false, enraged: false };
	return {
		frontalMultiplier: enemy.kind === 'tank' ? state.difficulty === 'story' ? 0.85 : 0.65 : enemy.kind !== 'siege' ? 1 : state.difficulty === 'story' ? 0.8 : enemy.commander ? 0.5 : 0.6,
		exposed: enemy.kind === 'siege' && enemy.attack?.phase === 'recovery',
		enraged: Boolean(enemy.commander) && enemy.hp < enemy.maxHp * 0.5,
	};
};
const hurtEnemy = function (state: CombatStateView, enemy: Unit, damage: number, from: Point, playerFire: boolean, incoming?: SpatialPoint, called?: Arm) {
	const defense = getEnemyDefense(state, enemy);
	const frontal = Math.abs(angleDelta(enemy.kind === 'tank' ? enemy.hullAngle ?? enemy.angle : enemy.angle, Math.atan2(from.y - enemy.y, from.x - enemy.x))) < Math.PI / 3;
	const armor = enemy.catalog ? incomingArmor(enemy.catalog.frameId, enemy.angle, incoming) : undefined;
	if (armor === BASTION_PLATE_DAMAGE) plateFeedback(state, enemy, enemy.angle);
	const hit = enemy.catalog ? rigIntegrityDamage(enemy.catalog.frameId, damage) : damage;
	const applied = enemy.catalog && armor !== undefined
		? damageRig(state, enemy, enemy.catalog.frameId, enemy.loadout ?? [], enemy.angle, hit * armor, incoming, called)
		: hit * (defense.exposed ? 1.35 : frontal ? defense.frontalMultiplier : 1);
	if (playerFire) state.stats.damageDealt += Math.min(Math.max(0, enemy.hp), applied);
	enemy.hp -= applied;
	if (enemy.catalog && enemy.crew && enemy.track && applied > 0) {
		// Disturb a settled sight without losing the contact or resetting acquisition.
		const shock = applied * crewSkills[enemy.crew.rank].impactSensitivity;
		enemy.track = { ...enemy.track, uncertainty: Math.min(1, enemy.track.uncertainty + shock) };
	}
	if (state.mission && !enemy.unmanned) enemy.engaged = true;
};
const destroyRoutePost = function (state: CombatStateView, post: RoutePost) {
	post.hp = 0;
	post.destroyedAt = state.time;
	const terrain = state.mission?.map.terrain;
	const origin = routePostVolume(post, terrain);
	if (post.kind === 'infantry') {
		burst(state, origin, 24, '#cbb294');
		state.events.push('impact');
		return;
	}
	const fuel = post.kind === 'fuel' || post.kind === 'cistern';
	burst(state, origin, fuel ? FUEL_BLAST_RADIUS : 42, '#ffab62');
	state.events.push('explosion');
	if (!fuel) return;
	// A single hit on the tanks can clear the lightly built positions around them.
	for (const nearby of state.mission?.routePosts ?? []) {
		if (nearby.hp <= 0 || distance(post, nearby) > FUEL_BLAST_RADIUS) continue;
		if (terrain && terrainShotFraction(terrain, origin, routePostVolume(nearby, terrain)) !== undefined) continue;
		destroyRoutePost(state, nearby);
	}
};
const wreckScenery = function (state: CombatStateView, origin: Point, radius: number) {
	for (const post of state.mission?.routePosts ?? []) {
		if (post.scenery && post.hp > 0 && distance(post, origin) <= radius) destroyRoutePost(state, post);
	}
};
const hurtTarget = function (state: CombatStateView, target: CombatTarget, damage: number, from: Point, playerFire = true, incoming?: SpatialPoint, called?: ArmTrack) {
	damage *= targetMarked(state, target.id) ? SPECTER_MARK_DAMAGE : 1;
	if (target.kind === 'enemy') {
		const wasAlive = target.body.hp > 0;
		hurtEnemy(state, target.body, damage, from, playerFire, incoming, called?.targetId === target.id && called.progress === 1 ? called.arm : undefined);
		if (wasAlive && target.body.hp <= 0 && state.mission?.warzone) creditWarzoneKill(state.mission, target.body.kind);
		return;
	}
	const body = target.body;
	if (body.hp <= 0) return;
	if (playerFire && !(target.kind === 'post' && target.body.scenery)) state.stats.damageDealt += Math.min(body.hp, damage);
	body.hp = Math.max(0, body.hp - damage);
	if (body.hp > 0) return;
	if (target.kind === 'post') { destroyRoutePost(state, target.body); return; }
	let structure = target.body;
	if ('component' in structure) {
		const site = state.mission?.raidTargets?.[structure.siteIndex];
		if (!site || site.hp <= 0) return;
		structure.breachedAt = state.time;
		burst(state, structure, 112, '#ff6336');
		wreckScenery(state, structure, 112);
		const loss = Math.min(site.hp, site.maxHp * RAID_BREACH_FRACTION);
		site.hp -= loss;
		if (playerFire) state.stats.damageDealt += loss;
		if (site.hp > 0) {
			burst(state, site, 136, '#ffbc58');
			state.events.push('explosion');
			return;
		}
		structure = site;
	} else if (state.mission?.raidWeakPoints) {
		// Retire the component immediately, even for other shots in this tick.
		const index = state.mission.raidTargets?.indexOf(structure);
		const part = state.mission.raidWeakPoints.find(function (point) { return point.siteIndex === index; });
		if (part) part.hp = 0;
	}
	if (state.mission?.raidTargets) wreckScenery(state, structure, 220);
	burst(state, structure, 180, '#ffab62'); state.events.push('explosion'); state.stats.killScore += 1000;
};
const plateFeedback = function (state: CombatStateView, body: Point, turret: number) {
	const at = { x: body.x + Math.cos(turret) * 24, y: body.y + Math.sin(turret) * 24, elevation: groundHeight(state.mission?.map.terrain, body) + 57 };
	if (!state.effects.some(function (effect) { return effect.color === '#83ddff' && distance(at, effect) < 12; })) burst(state, at, 24, '#83ddff');
};
const damageRig = function (state: CombatStateView, body: RigBody | Unit, frame: FrameId, mounts: WeaponMount[], turret: number, damage: number, incoming?: SpatialPoint, called?: Arm) {
	const previous = body.armor?.breach;
	const applied = strikeRig(body, frame, mounts, turret, damage, state.time, incoming, called, function (penetration) {
		const original = body.build;
		if (!original?.equipment.length) return;
		const actor = 'id' in body ? body.id : body === state.player ? 0 : -1 - state.squadmates.findIndex(function (mate) { return mate === body; });
		body.criticalRoll = (body.criticalRoll ?? 0) + 1;
		const random = randomSource(mixSeed(mixSeed(state.seed, actor), body.criticalRoll));
		const damaged = damageEquipment(original, penetration, random);
		if (damaged === original) return;
		body.build = damaged;
		const item = damaged.equipment.find(function (candidate, index) { return candidate !== original.equipment[index]; });
		if (item) body.equipmentHit = { at: state.time, item };
		if (state.mission?.salvageBuild === original) state.mission.salvageBuild = damaged;
		const stats = rigStats(damaged);
		if (!stats.boost) { delete body.boostMotion; delete body.boostUntil; }
		if (!stats.coolant) {
			if (body === state.player) state.coolantCharges = 0;
			else body.coolantCharges = 0;
		}
		if (stats.ammo < rigStats(original).ammo) for (const mount of mounts) {
			mount.capacity = reserveCapacity(mount.weapon, damaged);
			mount.rounds = Math.min(mount.rounds, mount.capacity);
		}
	});
	const breach = body.armor?.breach;
	if (breach && breach !== previous) {
		const angle = turret + (breach.section === 'left' ? -Math.PI / 2 : breach.section === 'right' ? Math.PI / 2 : breach.section === 'rear' ? Math.PI : 0);
		burst(state, { x: body.x + Math.cos(angle) * 26, y: body.y + Math.sin(angle) * 26, elevation: groundHeight(state.mission?.map.terrain, body) + (breach.section === 'front' ? 24 : 65) }, 42, '#ff9251');
	}
	return applied;
};
const hurtPlayer = function (state: CombatStateView, damage: number, directionalFeedback = false, incoming?: SpatialPoint, called?: Arm) {
	const armor = incomingArmor(state.frame, state.player.turret, incoming);
	if (armor === BASTION_PLATE_DAMAGE) plateFeedback(state, state.player, state.player.turret);
	if (state.player.hp <= 0) return;
	const resisted = damageRig(state, state.player, state.frame, state.loadout, state.player.turret, damage * armor, incoming, called);
	if (resisted > 0 && state.player.hp > 0) state.events.push('player-hit');
	state.stats.damageTaken += Math.min(state.player.hp, resisted);
	state.player.hp = Math.max(0, state.player.hp - resisted);
	if (!directionalFeedback) state.shake = 4;
};
const hurtSquadmate = function (state: CombatStateView, mate: Squadmate, damage: number, incoming?: SpatialPoint, called?: Arm) {
	if (mate.hp <= 0) return;
	const armor = incomingArmor(mate.frameId, mate.turret, incoming);
	if (armor === BASTION_PLATE_DAMAGE) plateFeedback(state, mate, mate.turret);
	mate.hp = Math.max(0, mate.hp - damageRig(state, mate, mate.frameId, mate.loadout, mate.turret, damage * armor, incoming, called));
	if (mate.hp > 0) return;
	mate.defeatedAt = state.time;
	mate.speed = 0;
	for (const mount of mate.loadout) { mount.firing = false; delete mount.rocketVolley; }
	burst(state, mate, 65, '#ffab62'); state.events.push('explosion', 'rig-defeat');
};
const hurtRelay = function (state: CombatStateView, damage: number) {
	if (damage > 0 && state.relay > 0) state.events.push('relay-hit');
	state.stats.relayDamage += Math.min(state.relay, damage);
	state.relay = Math.max(0, state.relay - damage);
};
type FriendlyContact = FireContact & ({ side: 'player' | 'relay' } | { side: 'squadmate'; mate: Squadmate } | { side: 'hauler'; hauler: Hauler });
const friendlyContacts = function (state: CombatStateView, relay = relayPosition(state)): FriendlyContact[] {
	const terrain = state.mission?.map.terrain;
	const targets: FriendlyContact[] = [{ id: 0, side: 'player', body: state.player, volume: playerVolume(state.player, state.frame, terrain) }];
	if (relay) targets.push({ id: -1, side: 'relay', body: relay, volume: facilityVolume(relay, 42, terrain) });
	state.squadmates.forEach(function (mate, index) {
		if (mate.hp > 0) targets.push({ id: index + 1, side: 'squadmate', body: mate, mate, volume: playerVolume(mate, mate.frameId, terrain) });
	});
	for (const hauler of liveHaulers(state.mission?.convoy)) targets.push({ id: hauler.id, side: 'hauler', body: hauler, hauler, volume: haulerVolume(hauler, terrain) });
	return targets;
};
const friendlyActor = function (target: FriendlyContact): FeedbackActor | undefined {
	return target.side === 'squadmate' ? target.mate.pilotId : target.side === 'player' ? 0 : undefined;
};
const hurtFriendlyIntegrity = function (state: CombatStateView, target: FriendlyContact, damage: number, directionalFeedback = false, incoming?: SpatialPoint, called?: ArmTrack) {
	damage *= targetMarked(state, target.id, true) ? SPECTER_MARK_DAMAGE : 1;
	const arm = called?.targetId === target.id && called.progress === 1 ? called.arm : undefined;
	if (target.side === 'squadmate') hurtSquadmate(state, target.mate, damage, incoming, arm);
	else if (target.side === 'player') hurtPlayer(state, damage, directionalFeedback, incoming, arm);
	else if (target.side === 'hauler') {
		const truck = target.hauler;
		if (truck.hp <= 0 || truck.delivered) return;
		truck.hp = Math.max(0, truck.hp - damage);
		if (!truck.hp) { burst(state, truck, 65, '#ff985d'); state.events.push('explosion'); }
	} else hurtRelay(state, damage);
};
const hurtFriendlyWithWeapon = function (state: CombatStateView, target: FriendlyContact, damage: number, directionalFeedback = false, incoming?: SpatialPoint, called?: ArmTrack) {
	const loss = target.side === 'relay' || target.side === 'hauler'
		? damage * 100 / (state.mission ? getContractTier(state.mission.contract) : getMissionTier(1)).objectiveHp
		: rigIntegrityDamage(target.side === 'squadmate' ? target.mate.frameId : state.frame, damage);
	hurtFriendlyIntegrity(state, target, loss, directionalFeedback, incoming, called);
};
export const isJammed = function (state: CombatStateView, body: Point, hostile = false): boolean {
	if ('brood' in body && body.brood) return false;
	const near = function (source: Point & { hp: number }) { return source.hp > 0 && distance(body, source) <= SPECTER_JAM_RANGE; };
	if (!hostile) return state.enemies.some(function (enemy) { return enemy.catalog?.frameId === 'specter-b' && near(enemy); });
	return state.frame === 'specter-b' && near(state.player)
		|| state.squadmates.some(function (mate) { return mate.frameId === 'specter-b' && near(mate); });
};
export const targetingDt = function (state: CombatStateView, body: Point, dt: number, hostile = false) {
	return isJammed(state, body, hostile) ? dt * SPECTER_JAM_RATE : dt;
};
const canDesignate = function (state: CombatStateView, body: Point, heading: number, frame: FrameId, target: FireContact): boolean {
	if (!contactAlive(target) || distance(body, target.body) > SPECTER_MARK_RANGE || !inFiringArc(body, heading, target.body)) return false;
	const terrain = state.mission?.map.terrain;
	return !terrain || terrainShotFraction(terrain, playerVolume(body, frame, terrain), target.volume) === undefined;
};
export const targetMarked = function (state: CombatStateView, id: number, hostile = false): boolean {
	const holds = function (mark: RigBody['designation']) {
		return mark?.targetId === id && mark.seconds >= SPECTER_MARK_SECONDS - 1e-9;
	};
	if (hostile) {
		const source = state.enemies.filter(function (enemy) { return enemy.hp > 0 && enemy.catalog?.frameId === 'specter-c' && holds(enemy.catalog.designation); });
		if (source.length === 0) return false;
		const target = friendlyContacts(state).find(function (contact) { return contact.id === id; });
		return Boolean(target && source.some(function (enemy) { return canDesignate(state, enemy, enemy.hullAngle ?? enemy.angle, 'specter-c', target); }));
	}
	const sources = [ ...(state.frame === 'specter-c' ? [state.player] : []), ...state.squadmates.filter(function (mate) { return mate.frameId === 'specter-c'; }) ]
		.filter(function (rig) { return rig.hp > 0 && holds(rig.designation); });
	if (sources.length === 0) return false;
	const target = weaponContacts(combatTargets(state), state.mission?.map.terrain).find(function (contact) { return contact.id === id; });
	return Boolean(target && sources.some(function (rig) { return canDesignate(state, rig, rig.angle, 'specter-c', target); }));
};
export const surveyed = function (state: CombatStateView, enemy: Unit): boolean {
	const range = state.mission?.map.timeOfDay === 'night' ? SPECTER_NIGHT_SURVEY_RANGE : SPECTER_SURVEY_RANGE;
	const near = function (source: Point & CombatRig & { hp: number }) { return source.hp > 0 && distance(enemy, source) <= range * rigStats(source.build).radar; };
	return enemy.hp > 0 && (state.frame === 'specter' && near(state.player) || state.squadmates.some(function (mate) { return mate.frameId === 'specter' && near(mate); }));
};

const commitBarrage = function (state: CombatStateView, enemy: PresetUnit, target: Point, mount: WeaponMount) {
	if (!enemyCanFire(enemy, target)) return;
	const commander = Boolean(enemy.commander);
	const enraged = getEnemyDefense(state, enemy).enraged;
	const permissive = state.difficulty === 'story';
	const duration = commander ? 3.4 : 2.8;
	const radius = commander ? 82 : 62;
	const weapon = getWeapon(mount.weapon), slot = mount.slot ?? 4;
	const damage = (commander ? 12 : 6) * getDifficultyDefinition(state.difficulty).enemyDamage * getWeaponTier(weapon.tier).damage;
	let launched = false;
	const addStrike = function (at: Point, delay: number, size = radius) {
		if (!enemyCanFire(enemy, at) || !consumeFire(mount, enemyReactor(enemy))) return;
		launched = true;
		state.strikes.push({ id: state.nextId++, x: at.x, y: at.y, life: delay, duration: delay, radius: size, damage, owner: enemy.id, slot, weapon: mount.weapon });
	};
	// Every marker commits now. Neither movement nor destruction of the firing
	// frame can move or erase incoming ordnance.
	const pulses = permissive ? 1 : commander ? 3 : 2;
	for (let pulse = 0; pulse < pulses; pulse++) addStrike(target, duration + pulse * 0.7);
	if (commander && !permissive) {
		const offsets = enraged ? [-Math.PI / 2, 0, Math.PI / 2, Math.PI] : [-Math.PI / 2, Math.PI / 2];
		for (const offset of offsets) {
			const heading = enemy.angle + offset;
			addStrike({ x: target.x + Math.cos(heading) * 175, y: target.y + Math.sin(heading) * 175 }, duration + 1.4, 58);
		}
	}
	if (launched) {
		const aim = projectAim(enemy, enemy.angle, enemyTargetVolume(state, target));
		const origin = getEnemyMuzzle(enemy.kind, commander, slot, weaponBase(enemy, state.mission?.map.terrain), enemy.angle, undefined, aim);
		muzzleFlash(state, origin, getFiringDirection(origin, enemy.angle, aim), weapon, slot, { owner: enemy.id }, 'artillery');
	}
	mount.cooldown = weapon.interval;
	enemy.attack = { phase: 'committed', remaining: duration + (pulses - 1) * 0.7, cycle: enraged ? 2 : 1 };
	mount.firing = true;
	state.events.push('artillery');
};

const operateEmplacement = function (state: CombatStateView, gun: Unit, target: RigBody | Squadmate, mount: WeaponMount | undefined, dt: number, cycleDt: number) {
	const heading = Math.atan2(target.y - gun.y, target.x - gun.x);
	gun.hullAngle ??= gun.angle;
	gun.angle += clamp(angleDelta(gun.angle, heading), -Math.PI * dt, Math.PI * dt);
	gun.cooldown = Math.max(0, gun.cooldown - cycleDt);
	const reactor = enemyReactor(gun);
	if (!mount || !usableMount(mount) || mount.cooldown > 0 || reactor.overheated || gun.cooldown > 0 || target.hp <= 0) {
		delete gun.artilleryAim;
		return;
	}
	const targetId = target === state.player ? 0 : state.squadmates.findIndex(function (mate) { return mate === target; }) + 1;
	if (gun.artilleryAim?.targetId !== targetId) {
		gun.artilleryAim = { targetId, remaining: ARTILLERY_TARGETING_SECONDS };
		return;
	}
	gun.artilleryAim.remaining -= dt;
	if (gun.artilleryAim.remaining > 1e-9) return;
	delete gun.artilleryAim;
	if (!consumeFire(mount, reactor)) return;

	const weapon = getWeapon(mount.weapon);
	const tier = getWeaponTier(weapon.tier);
	const id = state.nextId++;
	const impact = scatteredImpact(target, state.mission?.map ?? ARENA, state.seed, id);
	const launch = emplacementLaunch(gun, gun.angle, groundHeight(state.mission?.map.terrain, gun));
	state.strikes.push({ ...impact, id, owner: gun.id, slot: 0, weapon: mount.weapon, radius: EMPLACEMENT_BLAST_RADIUS,
		damage: ENEMY_STATS.artillery.damage * tier.damage * getDifficultyDefinition(state.difficulty).enemyDamage,
		life: ARTILLERY_FLIGHT_SECONDS, duration: ARTILLERY_FLIGHT_SECONDS, emplacement: { ...launch, firedAt: state.time } });
	muzzleFlash(state, launch.origin, launch.direction, weapon, 0, { owner: gun.id }, 'artillery');
	mount.firing = true; mount.cooldown = weapon.interval;
	gun.cooldown = ENEMY_STATS.artillery.reload * tier.interval;
	state.events.push('artillery');
};
export interface OperationReport {
	score: number;
	rank: 'S' | 'A' | 'B' | 'C' | 'D';
	kills: number;
	time: number;
	relay: number;
	armor: number;
	accuracy: number;
	damageDealt: number;
	damageTaken: number;
	relayDamage: number;
	overheats: number;
	commanderDestroyed: boolean;
}
export const getOperationReport = function (state: CombatStateView): OperationReport {
	const won = state.outcome === 'won';
	const completion = won ? 2000 + state.relay * 30 + state.player.hp * 10 + Math.max(0, 600 - state.time) * 4 : 0;
	const score = Math.floor((state.stats.killScore + completion) * getDifficultyDefinition(state.difficulty).scoreMultiplier);
	const rank = !won ? 'D' : state.relay >= 80 && state.player.hp >= 60 && state.stats.overheats <= 3 ? 'S' : state.relay >= 60 && state.player.hp >= 35 ? 'A' : state.relay >= 40 ? 'B' : 'C';
	return { score, rank, kills: state.kills, time: state.time, relay: Math.ceil(state.relay), armor: Math.ceil(state.player.hp), accuracy: state.stats.shotsFired > 0 ? Math.round(state.stats.shotsHit / state.stats.shotsFired * 100) : 0, damageDealt: Math.round(state.stats.damageDealt), damageTaken: Math.round(state.stats.damageTaken), relayDamage: Math.round(state.stats.relayDamage), overheats: state.stats.overheats, commanderDestroyed: state.stats.commanderDestroyed };
};
const serviceRig = function (body: RigBody, mounts: readonly WeaponMount[], cooling: number, dt: number, cycleDt: number, owner: RigBody | Unit = body) {
	coolReactor(body, cooling * coolingFactor(owner, body.overheated), dt);
	const tuned = rigStats(body.build).fireRate > 1;
	for (const mount of mounts) {
		mount.firing = false;
		// Disruptors slow targeting, but a severed bank reconnects on ship time.
		const next = mount.cooldown - (mount.offline ? dt : cycleDt);
		// Carry fractional ticks between successive tuned shots only. Idling,
		// reloading a belt or repairing a bank earns no catch-up burst.
		if (tuned) mount.cycleRemainder = mount.cooldown > 0 && next < 0 && !mount.offline && mount.beltSpent !== BELT_SIZE ? -next : 0;
		mount.cooldown = next > 1e-9 ? next : 0;
		if (mount.beltSpent === BELT_SIZE && mount.cooldown < 1e-9) { delete mount.beltSpent; mount.cooldown = 0; }
		if (mount.offline && mount.cooldown < 1e-9) { delete mount.offline; mount.cooldown = 0; }
	}
};

// A manual vent and the automatic shutdown intercept spend the same charge.
// Training exercises can still issue their own finite vent supplies.
const vent = function (state: CombatStateView, body: RigBody, manual = false) {
	const player = state.player === body;
	const charges = player ? state.coolantCharges : body.coolantCharges ?? 0;
	const fraction = rigStats(body.build).coolant;
	if (!charges || (!manual && (!body.overheated || !fraction))) return;
	if (player) {
		state.coolantCharges--;
		state.events.push('coolant');
	} else body.coolantCharges = charges - 1;
	body.heat = Math.max(0, body.heat - (fraction || .55) * HEAT_LOCK);
	body.overheated = false;
	burst(state, body, 80, '#93e9e1');
};

export const coolingStep = function (state: CombatStateView, input: Controls, dt: number) {
	const p = state.player;
	const frame = rigFrame(state.frame, p.build);
	state.time += dt;
	state.cannonIn = Math.max(0, state.cannonIn - dt);
	const cycleDt = targetingDt(state, p, dt);
	state.shake = Math.max(0, state.shake - dt * 15);
	// Sample power before cooling so a vent pressed while offline can't
	// consume a charge on the very tick the reactor restarts.
	const offline = p.overheated;
	serviceRig(p, state.loadout, frame.cooling, dt, cycleDt);
	if (!offline && input.coolant && !state.coolantHeld && state.coolantCharges > 0 && p.heat > 0) {
		vent(state, p, true);
	}
	state.coolantHeld = input.coolant;
};

const dashDirection = function (p: CombatStateView['player'], input: Controls): Point | undefined {
	// An explicitly centered stick takes precedence over a latched Arcade heading.
	const heading = input.boostHeading === undefined ? input.heading : input.boostHeading;
	if (heading != null) return { x: Math.cos(heading), y: Math.sin(heading) };
	if (Math.abs(p.speed) < .5) return;
	const actual = p.driveVectors?.actual;
	if (actual && Math.hypot(actual.x, actual.y) > 1e-9) return actual;
	const travel = p.travelAngle ?? (p.angle + (p.speed < 0 ? Math.PI : 0));
	return { x: Math.cos(travel), y: Math.sin(travel) };
};

const arcadeFacing = function (p: CombatStateView['player'], input: Controls) {
	if (input.throttleTarget === undefined) return;
	const mouse = input.arcadeMouseAim;
	if (!mouse && !input.faceAim) return;
	// Hold facing while the cursor or an elevated sight crosses the rig itself.
	if (mouse && !outsideCursorDeadZone(p, mouse, input.aim)) return null;
	return Math.atan2(input.aim.y - p.y, input.aim.x - p.x);
};

const SIDESTEP_SECONDS = .25;
const MOVING_WALK_SPEED = 5;
const REVERSE_EXIT = TARGETING_LIMIT - Math.PI / 18;
const WALK_START = { reverseEnter: TARGETING_LIMIT, aimLimit: 85 * Math.PI / 180 };
// Perpendicular screen inputs can be 120° apart on the ground. At 121°
// the 33° between legs and travel still lets the feet leave a flat sidestep.
const WALK_MOVING = { reverseEnter: 121 * Math.PI / 180 + 1e-9, aimLimit: 88 * Math.PI / 180 };

const walkFacing = function (legs: number, aim: number, walk: ArcadeWalk, backing: boolean, turn: number, aimLimit: number) {
	// During a tap, keep the feet planted unless the torso needs room.
	const current = angleDelta(aim, legs);
	const preferred = walk.heading === undefined ? 0 : walk.heldFor <= SIDESTEP_SECONDS ? current
		: angleDelta(aim, walk.heading + (backing ? Math.PI : 0));
	const goal = clamp(preferred, -aimLimit, aimLimit);
	// Stay in aim-relative space. The shortest world turn can take an
	// otherwise reachable shot through the blind sector behind the rig.
	return legs + clamp(goal - current, -turn, turn);
};

const steerArcade = function (p: CombatStateView['player'], heading: number | undefined, aim: number | null | undefined, rate: number, dt: number) {
	const turn = rate * dt;
	let reverseLimited = p.arcadeWalk?.reverseLimited ?? Boolean(p.arcadeBacking);
	if (heading === undefined && Math.abs(p.speed) < .5 && !p.throttle) {
		p.arcadeBacking = false;
		reverseLimited = false;
		// After coasting to a stop without a lock, the next push is relative
		// to the visible legs, even if they finished a turn away from aim.
		if (aim === undefined && p.arcadeWalk) p.arcadeWalk = undefined;
	}
	// Retain the original rate-limited facing for strafe, sprint and reverse
	// speeds, including when the right stick briefly crosses neutral.
	const walk = p.arcadeWalk;
	let driveAngle = walk?.driveAngle ?? p.angle;
	const forwardAtReverseSpeed = walk?.reverseLimited && !p.arcadeBacking;
	// Adjacent keyboard directions are up to 60° apart on the ground.
	// A sharper change starts a fresh sidestep.
	const continuing = heading !== undefined && walk?.heading !== undefined && Math.abs(angleDelta(walk.heading, heading)) <= Math.PI / 3 + 1e-9;
	if (aim === undefined) {
		const releasedFor = (walk?.releasedFor ?? 0) + dt;
		if (heading !== undefined) {
			// Separate enter and exit angles keep diagonal retreats from flipping the legs.
			reverseLimited = Math.abs(angleDelta(driveAngle, heading)) > (reverseLimited ? 1.91 : 2.25);
			const facing = heading + (reverseLimited ? Math.PI : 0);
			driveAngle += clamp(angleDelta(driveAngle, facing), -turn, turn);
			// Give a forward stride the tap window to survive Point crossing
			// neutral. The drive keeps steering at the original retreat speed.
			const keepStride = forwardAtReverseSpeed && continuing && reverseLimited && releasedFor <= SIDESTEP_SECONDS;
			if (!keepStride) {
				p.arcadeBacking = reverseLimited;
				p.angle = walk ? p.angle + clamp(angleDelta(p.angle, facing), -turn, turn) : driveAngle;
			}
		}
		if (walk) p.arcadeWalk = { driveAngle, reverseLimited, heading, heldFor: 0, releasedFor };
		return driveAngle;
	}
	if (aim !== null) driveAngle += clamp(angleDelta(driveAngle, aim), -turn, turn);
	const limits = p.speed >= MOVING_WALK_SPEED ? WALK_MOVING : WALK_START;
	if (heading !== undefined) {
		const offset = Math.abs(angleDelta(driveAngle, heading));
		// The drive can lag a moving sight, especially after Point crosses
		// neutral. Keep an established forward stride while the sight permits it.
		const walkOffset = forwardAtReverseSpeed && aim !== null
			? Math.min(offset, Math.abs(angleDelta(aim, heading))) : offset;
		// Keep the original speed penalty even when the legs can keep walking forward.
		reverseLimited = offset > (reverseLimited ? REVERSE_EXIT : TARGETING_LIMIT);
		p.arcadeBacking = walkOffset > (p.arcadeBacking ? REVERSE_EXIT : limits.reverseEnter);
	}
	const heldFor = heading === undefined ? 0 : (continuing ? walk.heldFor : 0) + dt;
	const next = { driveAngle, reverseLimited, heading, heldFor };
	p.arcadeWalk = next;
	if (aim !== null) p.angle = walkFacing(p.angle, aim, next, Boolean(p.arcadeBacking), turn, limits.aimLimit);
	return driveAngle;
};

const interruptMounts = function (mounts: readonly WeaponMount[]) {
	for (const mount of mounts) {
		delete mount.rocketVolley;
		delete mount.laserElapsed;
		mount.firing = false;
	}
};

const clearTracking = function (pilot: RigBody | CatalogPilot) {
	pilot.armTrack = undefined;
	pilot.brace = undefined;
	pilot.missileLock = undefined;
	pilot.designation = undefined;
};

const shutDownPlayer = function (state: CombatStateView, input: Controls) {
	const p = state.player;
	interruptMounts(state.loadout);
	clearTracking(p);
	if (p.charges) showCharge(p, []);
	p.speed = 0;
	p.motorSpeed = 0;
	p.driveVectors = undefined;
	p.sprinting = false;
	// Tank remembers the lever position, but Stop can still put it in neutral.
	if (input.stop || input.throttleTarget !== undefined) p.throttle = 0;
	else if (p.arcadeBacking) p.throttle = -p.throttle;
	delete p.boostMotion;
	delete p.boostUntil;
	p.travelAngle = undefined;
	p.arcadeBacking = undefined;
	p.arcadeWalk = undefined;
};

export const movementStep = function (state: CombatStateView, input: Controls, dt: number) {
	const p = state.player;
	const { x, y, angle } = p;
	const advancePose = getMechAssetBinding(state.frame)?.advancePose;
	const before = state.authoredPose ?? advancePose?.(undefined, p, state.time - dt, state.mission?.map.terrain);
	const frame = rigFrame(state.frame, p.build);
	const bounds = state.mission?.map ?? ARENA;
	const pivot = pivotRate(frame, p.speed);
	const turn = input.heading === undefined ? input.turn * dt * pivot : clamp(angleDelta(p.angle, input.heading), -dt * pivot, dt * pivot);
	const throttleChange = dt * 0.75;
	const weight = frameWeight(state.frame, state.loadout);
	const sprinting = function (demand: number) {
		return Boolean(input.sprint && !input.stop && !p.overheated && Math.abs(demand) > .001);
	};
	const speedMultiplier = function (demand: number, strafeAngle = 0) {
		p.sprinting = sprinting(demand);
		return rigDriveFactor(p) * rigSpeedMultiplier(p.overheated, p.sprinting, strafeAngle);
	};
	let targetHeading: number;
	let targetSpeed: number;
	let speedLimit: number | undefined;
	const profile = duelBoost(state);
	const dash = !p.overheated && profile && (input.boost || p.boostMotion)
		? boostStep(p, p, profile, input.boost ? dashDirection(p, input) : undefined, weight.modifier, state.time, dt)
		: undefined;
	if (dash && p.overheated) vent(state, p);
	if (p.overheated) {
		if (dash) {
			state.stats.overheats++;
			state.events.push('overheat');
		}
		shutDownPlayer(state, input);
		if (advancePose) state.authoredPose = advancePose(before, p, state.time, state.mission?.map.terrain);
		return;
	}
	const terrain = groundNavigation(state);
	const blockers = groundRigs(p, state.squadmates, state.enemies);
	const legAim = arcadeFacing(p, input);
	// Tank stores signed cruise along the hull. Arcade stores magnitudes
	// and a world heading. Convert before thrust can suspend the drive.
	if (input.throttleTarget === undefined) {
		if (p.arcadeBacking) p.throttle = -p.throttle;
		p.arcadeBacking = undefined;
		if (p.travelAngle !== undefined) {
			p.speed *= Math.cos(p.travelAngle - p.angle);
			p.motorSpeed = p.speed;
			p.travelAngle = undefined;
			p.arcadeWalk = undefined;
		}
	} else if (p.travelAngle === undefined) {
		p.arcadeBacking = p.throttle < 0 || (p.throttle === 0 && p.speed < 0);
		p.travelAngle = p.angle + (p.speed < 0 ? Math.PI : 0);
		p.speed = Math.abs(p.speed);
		p.throttle = Math.abs(p.throttle);
		p.motorSpeed = undefined;
	}
	if (dash && p.boostMotion && p.boostUntil !== undefined) {
		// Suspend drive integration so thrust neither inherits drift nor changes cruise speed.
		targetHeading = Math.atan2(p.boostMotion.y, p.boostMotion.x);
		targetSpeed = Math.abs(p.speed);
		if (input.stop) p.throttle = 0;
		if (input.throttleTarget === undefined) {
			p.motorSpeed = p.speed;
			p.travelAngle = undefined;
			p.arcadeBacking = undefined;
			const reverse = p.speed < 0 || (p.speed === 0 && p.throttle < 0);
			const facing = targetHeading + (reverse ? Math.PI : 0);
			const remaining = Math.max(dt, p.boostUntil - state.time + dt);
			p.angle += angleDelta(p.angle, facing) * dt / remaining;
		} else {
			p.travelAngle = targetHeading;
			steerArcade(p, targetHeading, legAim, frame.turnRate, dt);
		}
		moveBody(p, dash.x, dash.y, bounds, terrain, RIG_RADIUS, blockers);
		p.brace = 0;
		p.sprinting = sprinting(input.throttleTarget ?? p.throttle);
	} else if (input.throttleTarget === undefined) {
		p.angle += turn;
		p.throttle = input.stop ? 0 : clamp(p.throttle + input.drive * throttleChange, -1, 1);
		targetHeading = p.angle;
		targetSpeed = p.throttle * (p.throttle < 0 ? frame.reverseSpeed : frame.speed) * weight.modifier * speedMultiplier(p.throttle);
		advanceDrive(p, targetSpeed, frame.acceleration, dt, bounds, terrain, blockers);
	} else {
		const demand = input.stop ? 0 : clamp(input.throttleTarget, 0, 1);
		const heading = demand > 0 ? input.heading ?? p.angle + turn : undefined;
		const mass = clamp((frame.mass - 40) / 65, 0, 1);
		const driveAngle = steerArcade(p, heading, legAim, pivot, dt);
		const response = demand === 0 ? 1.8 : 1.15 - .35 * mass;
		// Stop cancels the setting immediately. Mass still governs braking distance.
		p.throttle = input.stop ? 0 : p.throttle + clamp(demand - p.throttle, -response * dt, response * dt);
		targetHeading = heading ?? p.travelAngle ?? p.angle;
		const strafe = targetHeading - driveAngle;
		const side = Math.sin(strafe) ** 2;
		const reverseLimited = p.arcadeWalk?.reverseLimited ?? p.arcadeBacking;
		const limit = (reverseLimited ? frame.reverseSpeed : frame.speed) * weight.modifier;
		speedLimit = limit * (1 - (.38 + .22 * mass) * side) * speedMultiplier(demand, strafe);
		targetSpeed = p.throttle * speedLimit;
		const acceleration = (input.stop ? 4.8 : demand ? 1.95 : 3.3) * (1 - .46 * mass) * rigStats(p.build).mobility;
		advanceArcadeDrive(p, heading, targetSpeed, acceleration, dt, bounds, terrain, blockers);
		p.motorSpeed = undefined;
	}
	// Measure ground travel after collision resolution, separately from the
	// target set by the drive. Hull and torso facing need not match either.
	if (dt > 0) p.driveVectors = {
		actual: { x: (p.x - x) / dt, y: (p.y - y) / dt },
		target: { x: Math.cos(targetHeading) * targetSpeed, y: Math.sin(targetHeading) * targetSpeed },
		...(speedLimit === undefined ? {} : { speedLimit }),
	};
	if (p.sprinting) {
		p.heat = Math.min(HEAT_LOCK, p.heat + SPRINT_HEAT_PER_SECOND * dt);
		if (p.heat >= HEAT_LOCK) { p.overheated = true; vent(state, p); }
		if (p.overheated) {
			state.stats.overheats++;
			state.events.push('overheat');
			shutDownPlayer(state, input);
		}
	}
	const aimAngle = input.centerTorso ? p.angle : Math.atan2(input.aim.y - p.y, input.aim.x - p.x);
	const torsoTarget = legAim !== undefined && p.angle !== angle ? playerConeHeading(p.angle, p.turret, aimAngle, true) : aimAngle;
	const turretRate = input.centerTorso ? frame.turretRate * 0.5 : frame.turretRate;
	// A recentering torso must keep up with a stationary leg pivot.
	const follow = input.centerTorso ? Math.abs(p.angle - angle) : 0;
	const travel = follow + targetingDt(state, p, dt) * turretRate * barrageTracking(frame, state.loadout);
	if (!p.overheated) p.turret = turnTorso(p.angle, p.turret, torsoTarget, travel, input.turretTurn, PLAYER_TORSO_LIMIT);
	if (advancePose) state.authoredPose = advancePose(before, p, state.time, state.mission?.map.terrain, dashProgress(p, state.time));
};

const mortarAimStatus = function (state: CombatStateView, body: RigBody, at: Point) {
	const bounds = state.mission?.map ?? ARENA;
	const range = distance(body, at);
	if (range < HARROW_MIN_RANGE - 1e-9) return `MIN RANGE ${HARROW_MIN_RANGE} M`;
	if (range > HARROW_MAX_RANGE + 1e-9) return `MAX RANGE ${HARROW_MAX_RANGE} M`;
	if (at.x < 0 || at.y < 0 || at.x > bounds.width || at.y > bounds.height) return 'OFF FIELD';
	if (!inFiringArc(body, body.angle, at)) return 'OUT OF ARC';
	if (!rigAimAligned(state, body, at, .1)) return 'ALIGN TORSO';
	return undefined;
};
const braceMoving = function (body: RigBody): boolean {
	return Math.abs(body.speed) > 2 || Math.abs(body.motorSpeed ?? body.speed) > 2 || Math.abs(body.throttle) > .001;
};
export const artilleryAimStatus = function (state: CombatStateView, at: Point): string {
	const p = state.player;
	const mount = state.loadout.find(function (candidate, index) { return (candidate.slot ?? index) === 0; });
	if (!mount || !usableMount(mount)) return 'NO AMMO';
	if (p.overheated) return 'SHUTDOWN';
	const aim = mortarAimStatus(state, p, at);
	if (aim) return aim;
	if (braceMoving(p)) return 'STOP TO BRACE';
	if ((p.brace ?? 0) < HARROW_BRACE_SECONDS - 1e-9) return `BRACING ${Math.round((p.brace ?? 0) / HARROW_BRACE_SECONDS * 100)}%`;
	if (mount.cooldown > 0) return `RELOAD ${mount.cooldown.toFixed(1)}s`;
	return 'BRACED / READY';
};
export interface MountSolution {
	readonly slot: number;
	readonly range: number;
	readonly status: 'OFFLINE' | 'EMPTY' | 'SPRINT' | 'HEAT' | 'ARC' | 'MIN' | 'FAR' | 'COVER' | 'LOCK' | 'BRACE' | 'READY' | 'CYCLE' | 'CHARGE' | 'FIRING' | 'TRACK' | 'GROUND' | 'AIM';
}

// The console and grouped triggers share the same solution. Individual triggers
// still allow manual shots, including leading a crossing target and firing at cover.
export const playerFiringSolution = function (state: CombatStateView, targetId = state.player.targetId, aim?: AimPoint): readonly MountSolution[] {
	const p = state.player;
	const targets = targetId === undefined ? [] : combatTargets(state);
	const target = targets.find(function (candidate) { return candidate.id === targetId && spottedTarget(state, candidate); });
	const terrain = state.mission?.map.terrain;
	const volume = target && targetVolume(target, terrain);
	const manual = aim && 'elevation' in aim ? aim : undefined;
	const base = weaponBase(p, terrain);
	const status = function (mount: WeaponMount, slot: number, range: number): MountSolution['status'] {
		if (mount.offline) return 'OFFLINE';
		if (!usableMount(mount)) return 'EMPTY';
		if (p.overheated) return 'HEAT';
		if (p.sprinting) return 'SPRINT';
		const weapon = getWeapon(mount.weapon);
		const guided = weapon.kind === 'missile';
		const mortar = mortarProfile(state.frame, slot);
		if (target && volume) {
			const at = guided ? volume : manual ?? volume;
			const separation = distance(p, at);
			if (!inFiringArc(p, p.angle, at)) return 'ARC';
			if (!withinWeaponRange(separation, range)) return 'FAR';
			if (aim && usesCone(aim) && !coneAligned(state, aim, target)) return 'TRACK';
			if (mortar) {
				if (!groundArtilleryTarget(target)) return 'GROUND';
				if (separation < HARROW_MIN_RANGE) return 'MIN';
				if (mortarAimStatus(state, p, at)) return 'TRACK';
				if (braceMoving(p) || (p.brace ?? 0) < HARROW_BRACE_SECONDS - 1e-9) return 'BRACE';
			} else if (guided) {
				if (insideMissileMinimumRange(separation)) return 'MIN';
				if (missileTracking(state, target.id) === 'BLOCKED') return 'COVER';
				if (p.missileLock?.targetId !== target.id || p.missileLock.progress < 1 - 1e-9) return 'LOCK';
			} else {
				if (!(aim && usesCone(aim)) && !rigAimAligned(state, p, at, Math.atan2(volume.radius, separation))) return 'TRACK';
				const muzzle = getPlayerMuzzle(state.frame, slot, base, p.turret, undefined, at, state.authoredPose);
				if (terrain && muzzleBlocked(terrain, p, muzzle, at)
					|| !weapon.piercing && contactObstructs(muzzle, at, target.id, targets, terrain)) return 'COVER';
			}
		} else if (guided) return 'LOCK';
		if (mount.firing || mount.rocketVolley) return 'FIRING';
		if (mount.cooldown > 0) return 'CYCLE';
		if (mount.laserElapsed || p.charges?.some(function (charge) { return charge.slot === slot; })) return 'CHARGE';
		return target ? 'READY' : 'AIM';
	};
	return state.loadout.map(function (mount, index) {
		const slot = mount.slot ?? index;
		const range = mortarProfile(state.frame, slot) ? HARROW_MAX_RANGE : getWeapon(mount.weapon).range;
		return { slot, range, status: status(mount, slot, range) };
	});
};

const directBank = function (frame: FrameId, loadout: readonly WeaponMount[], solutions?: readonly MountSolution[]) {
	return loadout.some(function (mount, i) {
		const slot = mount.slot ?? i;
		if (!usableMount(mount) || getWeapon(mount.weapon).family === 'launcher' || mortarProfile(frame, slot)) return false;
		if (!solutions) return true;
		const status = solutions.find(function (item) { return item.slot === slot; })?.status;
		return status === 'READY' || status === 'CHARGE' || status === 'CYCLE' || status === 'FIRING';
	});
};

// An aimed shot can knock out one bank through the front. To hit the other
// during the outage, a pilot must get around the target's flank.
const exposedBank = function (from: Point, to: Point & { armor?: RigArmor | undefined }, turret: number, frame: FrameId, mounts: readonly WeaponMount[]) {
	if (distance(from, to) > ARM_TRACK_RANGE || mounts.some(function (mount) { return mount.offline; })
		|| presentedSection(turret, Math.atan2(from.y - to.y, from.x - to.x)) !== 'front') return undefined;
	const candidate = armWeapon(frame, mounts);
	return candidate && to.armor?.[candidate.arm] !== 0 ? candidate : undefined;
};

export const armOpportunity = function (state: CombatStateView, enemy: Unit, solutions?: readonly MountSolution[]) {
	if (!enemy.catalog || !enemy.loadout || !directBank(state.frame, state.loadout, solutions)) return undefined;
	return exposedBank(state.player, enemy, enemy.angle, enemy.catalog.frameId, enemy.loadout);
};

const aimAtBank = function (state: CombatStateView, from: RigBody, frame: FrameId, target: HitVolume, targetId: number, arm: Arm, previous: ArmTrack | undefined, dt: number, hostileSeconds?: number): ArmTrack | undefined {
	if (!inFiringArc(from, from.angle, target) || !rigAimAligned(state, from, target, .065)) return undefined;
	const terrain = state.mission?.map.terrain;
	if (terrain && terrainShotFraction(terrain, playerVolume(from, frame, terrain), target) !== undefined) return undefined;
	const elapsed = previous?.targetId === targetId && previous.arm === arm ? previous.progress : 0;
	const progress = elapsed + targetingDt(state, from, dt, hostileSeconds !== undefined) / (hostileSeconds ?? 1);
	return { targetId, arm, progress: progress >= 1 - 1e-9 ? 1 : progress };
};

const trackArm = function (state: CombatStateView, input: Controls, dt: number): ArmTrack | undefined {
	const p = state.player;
	if (boosting(p, state.time) || !input.stop || Math.abs(p.speed) > 8 || p.overheated || p.sprinting || input.targetId === undefined) return undefined;
	const target = playerCombatTargets(state).find(function (contact) { return contact.id === input.targetId; });
	if (target?.kind !== 'enemy') return undefined;
	const enemy = target.body;
	const candidate = armOpportunity(state, enemy);
	if (!candidate) return undefined;
	return aimAtBank(state, p, state.frame, enemyVolume(enemy, state.mission?.map.terrain), enemy.id, candidate.arm, p.armTrack, dt);
};

// Moving, turning away or taking cover breaks the rival’s arm targeting.
const hostileAim = function (state: CombatStateView, body: RigBody, pilot: CatalogPilot, mounts: readonly WeaponMount[], target: FriendlyContact | undefined, dt: number, seconds: number) {
	if (!target || body.overheated || (target.side !== 'player' && target.side !== 'squadmate')) return undefined;
	const mate = target.side === 'squadmate' ? target.mate : undefined;
	const victim = mate ?? state.player;
	if (boosting(victim, state.time) || Math.abs(victim.speed) > 8 || !directBank(pilot.frameId, mounts)) return undefined;
	const candidate = exposedBank(body, victim, victim.turret, mate?.frameId ?? state.frame, mate?.loadout ?? state.loadout);
	return candidate && aimAtBank(state, body, pilot.frameId, target.volume, target.id, candidate.arm, pilot.armTrack, dt, seconds);
};

const fireMortar = function (state: CombatStateView, gunner: RigGunner, frame: FrameId, mount: WeaponMount, at: Point) {
	const { body, source } = gunner;
	const profile = mortarProfile(frame);
	const bounds = state.mission?.map ?? ARENA;
	if (!profile || (body.brace ?? 0) < HARROW_BRACE_SECONDS - 1e-9 || mortarAimStatus(state, body, at) || mount.cooldown > 0) return;
	const weapon = getWeapon(mount.weapon);
	const bearing = Math.atan2(at.y - body.y, at.x - body.x);
	const quality = getWeaponTier(weapon.tier);
	const direction = { x: Math.cos(bearing) * .6, y: Math.sin(bearing) * .6, elevation: .8 };
	let launched = false;
	for (const [index, offset] of profile.offsets.entries()) {
		if (!consumeFire(mount, body)) break;
		launched = true;
		gunner.countShot();
		const duration = profile.delay + index * profile.stagger;
		state.strikes.push({ id: state.nextId++, x: clamp(at.x - Math.sin(bearing) * offset, 0, bounds.width), y: clamp(at.y + Math.cos(bearing) * offset, 0, bounds.height),
			life: duration, duration, radius: profile.radius, damage: profile.damage * quality.damage * gunner.damage, weapon: mount.weapon, slot: 0, ...source, ...(source.owner === undefined ? { friendly: true } : {}), facilityMultiplier: profile.facility });
		const origin = getPlayerMuzzle(frame, 0, weaponBase(body, state.mission?.map.terrain), body.turret, frame === 'harrow-b' ? index : undefined, undefined, gunner.pose);
		muzzleFlash(state, origin, direction, weapon, 0, source, 'artillery', rigStats(body.build).recoil);
	}
	if (!launched) return;
	mount.cooldown = mountInterval(frame, 0, weapon) / rigStats(body.build).fireRate - (mount.cycleRemainder ?? 0); mount.firing = true;
	state.events.push('artillery');
};
type TriggerInput = Pick<Controls, 'aim' | 'fire' | 'targetId' | 'turretTurn'>;
const LASER_YAW_RATE = 4; // rad/s, faster than torso traverse
const LASER_PITCH_RATE = 1.5;
// The weapon phase starts a fresh beam list before the player, squad and enemies fire in order.
const previousBeams = new WeakMap<CombatStateView, readonly Beam[]>();
export const laserAimSources = function (state: CombatStateView): readonly Beam[] {
	return state.laserIgnitions.length ? state.beams.concat(state.laserIgnitions) : state.beams;
};
const sweepLaser = function (previous: Readonly<SpatialPoint>, desired: SpatialPoint, dt: number): SpatialPoint {
	const oldYaw = Math.atan2(previous.y, previous.x);
	const yawTravel = angleDelta(oldYaw, Math.atan2(desired.y, desired.x));
	const oldPitch = Math.atan2(previous.elevation, Math.hypot(previous.x, previous.y));
	const pitchTravel = Math.atan2(desired.elevation, Math.hypot(desired.x, desired.y)) - oldPitch;
	if (Math.abs(yawTravel) <= LASER_YAW_RATE * dt && Math.abs(pitchTravel) <= LASER_PITCH_RATE * dt) return desired;
	const yaw = oldYaw + clamp(yawTravel, -LASER_YAW_RATE * dt, LASER_YAW_RATE * dt);
	const pitch = oldPitch + clamp(pitchTravel, -LASER_PITCH_RATE * dt, LASER_PITCH_RATE * dt);
	return { x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(yaw) * Math.cos(pitch), elevation: Math.sin(pitch) };
};
const aimLaser = function (state: CombatStateView, gunner: RigGunner, base: WeaponBody, slot: number, target: SpatialPoint | undefined, dt: number) {
	const { platform, source, body, pose } = gunner;
	const { turret } = body;
	const terrain = state.mission?.map.terrain;
	const binding = typeof platform === 'string' ? getMechAssetBinding(platform) : undefined;
	const rig = typeof platform !== 'string' ? platform : binding ? undefined : getPlayerWeaponRig(platform)[slot];
	const authoredMount = binding?.laserMount?.(base, turret, slot, pose);
	const mount = authoredMount
		?? (rig && rig.fixedPitch === undefined ? { pivot: weaponPivot(rig, base, turret), offset: mountOffset(rig) } : undefined);
	if (!mount) {
		const muzzle = mountedMuzzle(gunner, base, slot, undefined, target);
		const origin = exposedMuzzle(terrain, body, muzzle);
		return { muzzle, origin, direction: mountedDirection(gunner, base, slot, origin, target) };
	}
	const rawAim = target ? convergeWeapon(mount.pivot, mount.offset, turret, target) : mountedDirection(gunner, base, slot, mount.pivot);
	const desired = authoredMount ? limitWeaponTraverse(rawAim, authoredMount.traverse) : rawAim;
	const previous = previousBeams.get(state)?.find(function (beam) {
		return beam.slot === slot && beam.owner === source.owner && beam.squadmateId === source.squadmateId;
	})?.aim;
	const targetId = body.targetId;
	// Only retargeting slews. Ordinary tracking and the first shot remain responsive.
	const swept = previous && (previous.sweeping || previous.targetId !== targetId)
		? sweepLaser(previous.direction, desired, dt) : desired;
	const direction = authoredMount && swept !== desired ? limitWeaponTraverse(swept, authoredMount.traverse) : swept;
	const muzzle = weaponExitAlong(mount.pivot, mount.offset, direction);
	return { muzzle, origin: exposedMuzzle(terrain, body, muzzle), direction, aim: { direction, targetId, sweeping: swept !== desired } };
};
const bulletSpread = function (sequence: number): number {
	// Hash the shot index so dispersion is repeatable without a rhythmic sweep.
	let bits = Math.imul(sequence + 1, 0x9e3779b9);
	bits = Math.imul(bits ^ (bits >>> 16), 0x21f0aaad);
	bits = Math.imul(bits ^ (bits >>> 15), 0x735a2d97);
	return ((bits ^ (bits >>> 15)) >>> 0) / 0x80000000 - 1;
};
export const ecmDelay = function (state: CombatStateView, target: Point, hostileShooter: boolean) {
	let strongest = 0;
	const cover = function (rig: Point & CombatRig & { hp: number }) {
		if (rig.hp <= 0) return;
		const stats = rigStats(rig.build);
		if (stats.ecm > strongest && distance(rig, target) <= stats.ecmRadius) strongest = stats.ecm;
	};
	if (hostileShooter) { cover(state.player); state.squadmates.forEach(cover); }
	else state.enemies.forEach(cover);
	return 1 + strongest;
};

const fireMountedRig = function (state: CombatStateView, gunner: RigGunner, input: TriggerInput, targets: readonly FireContact[], hitBeam: (id: number, damage: number, origin: Point, incoming: SpatialPoint) => void, dt: number) {
	const { body: p, platform, loadout } = gunner;
	const frame = typeof platform === 'string' ? platform : undefined;
	const automated = gunner.source.squadmateId !== undefined || gunner.source.owner !== undefined;
	const selected = targets.find(function (target) { return target.id === input.targetId && contactAlive(target); });
	p.targetId = selected?.id;
	const manual = !automated && 'elevation' in input.aim ? input.aim : undefined;
	const at = manual ?? selected?.volume;
	const convergence = at && rigConvergence(state, p, at, usesCone(input.aim));
	if (frame && mortarProfile(frame)) p.brace = braceMoving(p) ? 0 : Math.min(HARROW_BRACE_SECONDS, (p.brace ?? 0) + dt);
	const fireDt = targetingDt(state, p, dt, gunner.source.owner !== undefined);
	const rate = rigStats(p.build).fireRate;
	const terrain = state.mission?.map.terrain;
	const base = weaponBase(p, terrain, !automated && !selected ? input.aim : undefined);
	if (frame === 'specter-c') {
		const previousMark = p.designation;
		if (!selected || !canDesignate(state, p, p.angle, frame, selected)) p.designation = undefined;
		else if (previousMark?.targetId !== selected.id || previousMark.seconds < SPECTER_MARK_SECONDS) {
			p.designation = { targetId: selected.id, seconds: Math.min(SPECTER_MARK_SECONDS, (previousMark?.targetId === selected.id ? previousMark.seconds : 0) + fireDt) };
		}
	}
	const tracking = trackMissile(p, platform, loadout, targets, selected, terrain);
	const previous = p.missileLock;
	if (!selected || tracking === 'NO GUIDANCE') p.missileLock = undefined;
	else {
		const lock = previous?.targetId === selected.id ? previous : { targetId: selected.id, progress: 0, interrupted: 0 };
		const interrupted = tracking === 'TRACKING' ? 0 : lock.interrupted + dt;
		const decayTime = Math.max(0, interrupted - MISSILE_LOCK_GRACE) - Math.max(0, lock.interrupted - MISSILE_LOCK_GRACE);
		const acquisition = tracking === 'TRACKING' && lock.progress < 1 ? fireDt / ecmDelay(state, selected.body, gunner.source.owner !== undefined) : 0;
		p.missileLock = { targetId: selected.id, interrupted, progress: clamp(lock.progress + (acquisition - decayTime) / (frame === 'morrow-pursuer' ? .8 : MISSILE_LOCK_SECONDS), 0, 1) };
	}
	const canFire = inFiringArc(p, p.angle, manual ?? selected?.body ?? (input.turretTurn === undefined ? input.aim : { x: p.x + Math.cos(p.turret), y: p.y + Math.sin(p.turret) }));
	const targetRange = selected ? distance(p, selected.body) : Infinity;
	const locked = tracking === 'TRACKING' && (p.missileLock?.progress ?? 0) >= 1 - 1e-9;
	const wasOverheated = p.overheated;
	const duelist = gunner.duelist;
	const charges: Charge[] = [];
	const firingSlots = new Set<number>();
	let beamTargets: CastTarget3D<FireContact>[] | undefined;
	loadout.forEach(function (mount, index) {
		// Only an uninterrupted, eligible trigger carries its charge into the next tick.
		const previousElapsed = mount.laserElapsed ?? 0;
		if (previousElapsed > 0) { mount.laserElapsed = 0; mount.firing = false; }
		const slot = mount.slot ?? index;
		if (mount.offline || !acceptsMount(platform, slot, mount.weapon) || firingSlots.has(slot)) return;
		firingSlots.add(slot);
		const weapon = getWeapon(mount.weapon);
		if (frame && mortarProfile(frame, slot)) {
			if (input.fire[slot] && (!automated || !selected?.airborne)) fireMortar(state, gunner, frame, mount, manual ?? selected?.body ?? input.aim);
			return;
		}
		const withinRange = withinWeaponRange(targetRange, weapon.range);
		const ready = weapon.kind === 'missile' ? locked && withinRange && !insideMissileMinimumRange(targetRange) : canFire;
		const pending = duelist?.charges?.find(function (charge) { return charge.slot === slot; });
		// Once committed, the round goes down the original lane even if
		// tracking falls behind. Physical cover still intercepts it.
		if (!pending && (!ready || automated && (!withinRange || !input.fire[slot]))) { delete mount.rocketVolley; return; }
		if (!pending && automated && selected && terrain && weapon.kind !== 'laser') {
			const muzzle = mountedMuzzle(gunner, base, slot, Math.max(0, mount.rounds - 1), convergence);
			if (muzzleBlocked(terrain, p, muzzle, selected.volume)) { delete mount.rocketVolley; return; }
		}
		const volley = mount.rocketVolley;
		if (volley && (weapon.kind === 'rocket' || weapon.kind === 'missile' || weapon.kind === 'pulse-laser')) {
			volley.nextIn -= fireDt * rate;
			while (volley.remaining > 0 && volley.nextIn <= 1e-9) {
				if (!consumeFire(mount, p)) { volley.remaining = 0; break; }
				const round = weapon.projectiles - volley.remaining;
				const spread = weapon.kind === 'missile' ? fanPosition(round, weapon.projectiles) * weapon.spread * gunner.spread : 0;
				launchWeapon(state, gunner, base, mount, p.turret + spread, slot, selected, convergence, round);
				volley.remaining--; volley.nextIn += volleySpacing(weapon); mount.firing = true;
				if (!automated) state.events.push(weapon.kind);
			}
			if (volley.remaining === 0 || !usableMount(mount)) delete mount.rocketVolley;
			return;
		}
		if (p.overheated || !usableMount(mount) || (!pending && !input.fire[slot])) return;
		if (weapon.kind === 'laser') {
			const target = gunner.earlyLaserTrack && convergence ? earlyLaserAim(gunner.earlyLaserTrack, p.turret, convergence) : convergence;
			const { muzzle, origin, direction, aim } = aimLaser(state, gunner, base, slot, target, fireDt);
			// AI waits for a clear lane to start. Once held, the beam can strike intervening cover.
			if (automated && previousElapsed === 0 && selected && terrain
				&& (origin !== muzzle || terrainShotFraction(terrain, origin, selected.volume) !== undefined)) return;
			const held = previousElapsed + fireDt * rate;
			// Thirty 60 Hz steps reach the threshold even with floating-point roundoff.
			const elapsed = Math.abs(held - LASER_CHARGE_SECONDS) < 1e-9 ? LASER_CHARGE_SECONDS : held;
			const beamDt = Math.min(fireDt * rate, Math.max(0, elapsed - LASER_CHARGE_SECONDS));
			if (!consumeFire(mount, p, beamDt)) return;
			mount.laserElapsed = elapsed;
			const end = { x: origin.x + direction.x * weapon.range, y: origin.y + direction.y * weapon.range, elevation: origin.elevation + direction.elevation * weapon.range };
			beamTargets ??= volumeTargets(targets);
			const path = hitSegment(origin, end);
			const options = { filter: contactAlive, tieTolerance: hitFractionTolerance };
			const cover = terrain ? terrainShotFraction(terrain, origin, end) : groundContact(undefined, origin, end)?.fraction;
			const hit = cover === undefined ? firstHit3D(path, beamTargets, options)
				: allHits3D(path, beamTargets, options).find(function (hit) { return hit.fraction < cover - hitFractionTolerance; });
			const endpoint = hit ? hitPoint(hit.point) : pointAlong(origin, end, cover ?? 1);
			const struck = hit?.id;
			const contact = struck !== undefined || cover !== undefined;
			const ray = { ...endpoint, slot, origin, ...(aim ? { aim } : {}), ...gunner.source };
			if (elapsed < LASER_IGNITION_SECONDS) state.laserIgnitions.push({ ...ray, direction, elapsed });
			if (elapsed < LASER_CHARGE_SECONDS) return;
			state.beams.push({ ...ray, contact });
			if (struck && beamDt > 0) hitBeam(struck.id, weapon.damage * gunner.damage * beamDt, origin, { x: -direction.x, y: -direction.y, elevation: -direction.elevation });
			mount.firing = true;
			return;
		}
		if (mount.cooldown > 0) return;
		let shotAim = convergence;
		let prepared = 0;
		const kind = weapon.kind;
		if (duelist && (kind === 'ppc' || kind === 'cannon' || kind === 'rocket')) {
			const charge: Charge = pending ?? { started: state.time, release: state.time + preparation[kind], slot, kind };
			if (!charge.aim && !charge.direction && charge.release - state.time <= .2 + 1e-9) {
				if (convergence) charge.aim = { ...convergence };
				else charge.direction = mountedDirection(gunner, base, slot, mountedMuzzle(gunner, base, slot, mount.rounds, undefined));
			}
			if (charge.release > state.time + 1e-9) {
				charges.push(charge);
				return;
			}
			shotAim = charge.aim;
			prepared = state.time - charge.started;
		}
		for (let projectile = 0; projectile < (weapon.kind === 'rocket' || weapon.stream ? 1 : weapon.projectiles); projectile++) {
			if (!consumeFire(mount, p)) break;
			const sequence = gunner.shots();
			const dispersion = weapon.kind === 'bullet' ? bulletSpread(sequence)
				: weapon.modelId === 'scattergun' ? scatterPosition(projectile)
				: weapon.projectiles === 1 ? Math.sin(sequence * 2.4) : fanPosition(projectile, weapon.projectiles);
			const spread = dispersion * weapon.spread;
			launchWeapon(state, gunner, base, mount, p.turret + spread * gunner.spread, slot, selected, shotAim, projectile, pending?.direction);
		}
		if ((weapon.kind === 'rocket' || weapon.stream) && weapon.projectiles > 1 && usableMount(mount) && !p.overheated) {
			// A partly loaded missile pod starts at the same edge of the fan and stops when empty.
			const remaining = weapon.kind === 'rocket' ? Math.min(weapon.projectiles - 1, mount.rounds) : weapon.projectiles - 1;
			mount.rocketVolley = { remaining, nextIn: volleySpacing(weapon) };
		}
		const interval = frame ? mountInterval(frame, slot, weapon) : weapon.interval;
		const baseCycle = rate > 1 || weapon.kind === 'pulse-laser' ? fixedInterval(weapon, interval, fireDt) : interval;
		mount.cooldown = Math.max(0, baseCycle / rate - prepared - (mount.cycleRemainder ?? 0));
		if (frame && weapon.kind === 'bullet') {
			mount.beltSpent = (mount.beltSpent ?? 0) + 1;
			if (mount.beltSpent === BELT_SIZE && mount.rounds > 0) mount.cooldown = BELT_RELOAD / rate;
		}
		mount.firing = true;
		if (!automated) {
			if (weapon.kind === 'cannon' || weapon.kind === 'ppc') state.cannonIn = 0.65;
			if (weapon.kind === 'ppc' && weapon.size === 'medium') state.shake = 4 * rigStats(p.build).recoil;
			state.events.push(weapon.modelId === 'scattergun' || weapon.modelId === 'plasma-cannon' ? weapon.modelId : weapon.kind === 'bullet' ? 'machine-gun' : weapon.kind);
		}
	});
	if (!wasOverheated && p.overheated) vent(state, p);
	if (duelist) showCharge(duelist, p.overheated ? [] : charges);
	if (!automated && !wasOverheated && p.overheated) { state.stats.overheats++; state.events.push('overheat'); }
};
const fireRigWeapons = function (state: CombatStateView, input: TriggerInput, dt: number, mate?: Squadmate) {
	const targets = combatTargets(state);
	const { targetId, ...unguided } = input;
	const selection = targetId === undefined || targets.some(function (target) { return target.id === targetId && spottedTarget(state, target); }) ? input : unguided;
	const baseSpread = mate?.specialty === 'marksman' ? 0.5 : 1;
	// Mouse and touch can lead on empty ground out to the hash. Unassisted
	// controller shots stay centered on the displayed cone.
	const lead = !mate && input.turretTurn === undefined && !('controller' in input.aim) && reachesPastStop(state, state.player, input.aim);
	fireMountedRig(state, {
		...(!mate && state.mission?.contract.duel && state.mission.contract.id === 'situation-sim' ? { duelist: state.player } : {}),
		...(lead ? { freeHeading: Math.atan2(input.aim.y - state.player.y, input.aim.x - state.player.x) } : {}),
		body: mate ?? state.player, platform: mate?.frameId ?? state.frame, loadout: mate?.loadout ?? state.loadout,
		pose: mate ? mate.authoredPose : state.authoredPose, spread: baseSpread / pilotCombatMultiplier(mate?.experienceBonus, mate?.coordination), damage: 1,
		source: mate ? { squadmateId: mate.pilotId } : {},
		shots: function () { return mate ? mate.shotsFired : state.stats.shotsFired; },
		countShot: function () { return mate ? ++mate.shotsFired : ++state.stats.shotsFired; },
	}, selection, weaponContacts(targets, state.mission?.map.terrain), function (id, damage, origin, incoming) {
		const hit = targets.find(function (target) { return target.id === id; });
		if (hit) hurtTarget(state, hit, damage, origin, !mate, incoming, mate ? undefined : state.player.armTrack);
	}, dt);
};
export const weaponsStep = function (state: CombatStateView, controls: Controls, dt: number) {
	// Movement can carry the torso past a contact between sampling and firing.
	const { targetId, ...unguided } = controls;
	const input: Controls = targetId !== undefined && usesCone(controls.aim) && !playerCombatTargets(state, true).some(function (target) {
		return target.id === targetId && coneAligned(state, controls.aim, target);
	}) ? unguided : controls;
	// Keep contact inspection responsive even when the mounts are offline.
	// Normally fireRigWeapons updates the selected contact for direct aim.
	const offline = state.player.overheated;
	if (offline || usesCone(input.aim)) state.player.targetId = input.targetId;
	state.player.armTrack = trackArm(state, input, dt);
	previousBeams.set(state, laserAimSources(state));
	state.beams = [];
	state.laserIgnitions = [];
	if (offline) return;
	if (state.player.sprinting) {
		if (state.player.charges) showCharge(state.player, []);
		interruptMounts(state.loadout);
		state.player.brace = undefined;
		state.player.missileLock = undefined;
		return;
	}
	fireRigWeapons(state, input, dt);
	if (state.player.overheated) shutDownPlayer(state, input);
};

const groundArtilleryTarget = function (target: CombatTarget): boolean {
	return target.kind !== 'enemy' || ENEMY_STATS[target.body.kind].elevation <= 42;
};
const rigWeaponRange = function (frame: FrameId, mounts: readonly WeaponMount[]): number {
	return Math.max(0, ...mounts.map(function (mount, index) {
		return !usableMount(mount) ? 0 : mortarProfile(frame, mount.slot ?? index) ? HARROW_MAX_RANGE : getWeapon(mount.weapon).range;
	}));
};
// These carriers can cover a withdrawal with their backup guns. Seek
// missile range until both racks are dry or disabled.
const missileCarrier = function (frame: FrameId) {
	return frame === 'morrow-pursuer' || frame === 'sidelifter-b';
};
const prefersMissileRange = function (frame: FrameId, mounts: readonly WeaponMount[]) {
	let guided = false;
	for (const mount of mounts) {
		if (!usableMount(mount)) continue;
		if (getWeapon(mount.weapon).kind === 'missile') guided = true;
		else if (!missileCarrier(frame)) return false;
	}
	return guided;
};
const squadmateTarget = function (state: CombatStateView, mate: Squadmate, targets: readonly CombatTarget[], range: number, keepRange: boolean): CombatTarget | undefined {
	if (mate.fireDiscipline === 'hold' || !range) return undefined;
	// Free fire supports the commander's current sighted target. A pilot who
	// can't reach it still fights, and a direct Attack order stays exclusive.
	const priority = function (target: CombatTarget) {
		if (target.kind === 'post') return 4;
		if (target.id === state.player.targetId) return 0;
		if (target.kind === 'structure' || target.id === state.mission?.targetId) return 1;
		return target.id === mate.targetId ? 2 : 3;
	};
	const nearby = targets.filter(function (target) {
		// Return fire locally without breaking formation or wasting standoff ordnance.
		if (target.kind === 'post') return !keepRange && !mortarProfile(mate.frameId) && target.body.hp > 0 && target.body.cooldown > 0
			&& distance(mate, target.body) <= Math.min(range, getRoutePostProfile(target.body.kind).range);
		return target.body.hp > 0 && (target.kind === 'enemy' || !state.mission?.reserveFlight) && withinWeaponRange(distance(mate, target.body), range);
	});
	nearby.sort(function (a, b) { return priority(a) - priority(b) || distance(mate, a.body) - distance(mate, b.body) || a.id - b.id; });
	const terrain = state.mission?.map.terrain;
	if (keepRange && missileCarrier(mate.frameId)) {
		// Keep a clear missile shot ahead of gun-only opportunities. A shared
		// target still takes priority whenever any fitted weapon can reach it.
		const racks = mate.loadout.filter(function (mount) { return getWeapon(mount.weapon).kind === 'missile'; });
		const primary = nearby.find(function (target) {
			return squadmateShotClear(mate, mate, target, targets, terrain, target.id === state.player.targetId ? mate.loadout : racks);
		});
		if (primary) return primary;
	}
	return nearby.find(function (target) { return squadmateShotClear(mate, mate, target, targets, terrain); });
};
// Evaluate the firing lane with the rig facing the target. The actual aim,
// lock, heat and muzzle checks still run before each shot.
const pilotShotClear = function (frame: FrameId, mounts: readonly WeaponMount[], point: Point, at: HitVolume, terrain: FieldTerrain | undefined, ground: boolean, obstructed: (origin: HitVolume) => boolean) {
	const separation = distance(point, at);
	const bearing = Math.atan2(at.y - point.y, at.x - point.x);
	const facing = { x: point.x, y: point.y, angle: bearing, groundElevation: groundHeight(terrain, point) };
	const origin = playerVolume(point, frame, terrain);
	return mounts.some(function (mount, index) {
		const weapon = getWeapon(mount.weapon);
		const slot = mount.slot ?? index;
		if (!usableMount(mount) || !canEquipWeapon(frame, slot, mount.weapon)) return false;
		if (mortarProfile(frame, slot)) return mortarInRange(separation) && ground;
		if (!withinWeaponRange(separation, weapon.range)) return false;
		if (weapon.kind === 'missile' && (insideMissileMinimumRange(separation) || obstructed(origin)
			|| terrain && terrainShotFraction(terrain, origin, at) !== undefined)) return false;
		if (!terrain) return true;
		const tube = tubeIndex(getPlayerWeaponRig(frame)[slot]?.tubes.length ?? 0, Math.max(0, mount.rounds - 1));
		const muzzle = getPlayerMuzzle(frame, slot, facing, bearing, tube, at);
		return !muzzleBlocked(terrain, facing, muzzle, at);
	});
};
const squadmateShotClear = function (mate: Squadmate, point: Point, target: CombatTarget, contacts: readonly CombatTarget[], terrain: FieldTerrain | undefined, mounts = mate.loadout) {
	const at = targetVolume(target, terrain);
	return pilotShotClear(mate.frameId, mounts, point, at, terrain, groundArtilleryTarget(target), function (origin) {
		return contactObstructs(origin, at, target.id, contacts, terrain);
	});
};
const squadmateAttackDestination = function (state: CombatStateView, mate: Squadmate, target: CombatTarget, contacts: readonly CombatTarget[], range: number): Point {
	if (range === 0) return mate;
	const separation = distance(mate, target.body);
	if (!withinWeaponRange(separation, range)) return target.body;
	const bearing = Math.atan2(mate.y - target.body.y, mate.x - target.body.x);
	const minRange = mortarProfile(mate.frameId) ? HARROW_MIN_RANGE : prefersMissileRange(mate.frameId, mate.loadout) ? MISSILE_MIN_RANGE : 0;
	const radius = Math.min(Math.max(minRange ? minRange + 35 : 0, separation), range * 0.8);
	const terrain = state.mission?.map.terrain;
	for (const offset of [0, Math.PI / 6, -Math.PI / 6, Math.PI / 3, -Math.PI / 3]) {
		const at = { x: target.body.x + Math.cos(bearing + offset) * radius, y: target.body.y + Math.sin(bearing + offset) * radius };
		if (squadOrderDestinationClear(state, at) && squadmateShotClear(mate, at, target, contacts, terrain)) return at;
	}
	return separation < minRange ? mate : target.body;
};

const squadmateCrossfire = function (state: CombatStateView, mate: Squadmate, index: number, target: CombatTarget, contacts: readonly CombatTarget[]) {
	if (target.kind !== 'enemy' || !target.body.catalog || index > 1 || mate.hp < 35 || mortarProfile(mate.frameId)) return undefined;
	const approach = pilotApproach(mate.frameId, mate.loadout);
	const skirmisher = approach.flank || mate.specialty === 'skirmisher';
	const separation = distance(state.player, target.body);
	if (!mate.order && (!skirmisher || target.id !== state.player.targetId || separation > 740)) return undefined;
	// Split around the commander's line. Short, deliberate flanks leave room
	// for the other wing rather than driving everybody to the target's center.
	const bearing = Math.atan2(state.player.y - target.body.y, state.player.x - target.body.x);
	const side = index === 0 ? 1 : -1;
	const heading = bearing + side * (skirmisher ? 1.15 : .53);
	const radius = Math.max(230, Math.min(approach.range * .87, separation));
	const at = { x: target.body.x + Math.cos(heading) * radius, y: target.body.y + Math.sin(heading) * radius };
	return squadOrderDestinationClear(state, at) && squadmateShotClear(mate, at, target, contacts, state.mission?.map.terrain) ? at : undefined;
};

const squadmateMoveDestination = function (state: CombatStateView, mate: Squadmate, anchor: Point, active: readonly Squadmate[], targets: readonly CombatTarget[], range: number, target: CombatTarget | undefined, progress: SquadMoveProgress): Point {
	const terrain = state.mission?.map.terrain;
	const navigation = groundNavigation(state);
	const nearby = mate.fireDiscipline === 'hold' || range === 0 ? [] : targets.filter(function (contact) {
		return contact.kind !== 'post' && contact.body.hp > 0 && (contact.kind === 'enemy' || !state.mission?.reserveFlight) && withinWeaponRange(distance(anchor, contact.body), range);
	});
	const hasShot = function (at: Point) {
		return nearby.some(function (contact) { return squadmateShotClear(mate, at, contact, targets, terrain); });
	};
	if (nearby.length === 0 || hasShot(anchor)) {
		progress.firingPosition = undefined;
		return anchor;
	}
	if (target && nearby.includes(target)) {
		progress.firingPosition = undefined;
		return mate;
	}
	const reachable = function (point: Point) {
		return (!navigation || terrainPathClear(navigation, anchor, point, RIG_RADIUS) && terrainPathClear(navigation, mate, point, RIG_RADIUS))
			&& active.every(function (other) {
				if (other === mate) return true;
				const order = other.order;
				const assigned = order?.kind === 'move' || order?.kind === 'hold' ? order.point : other;
				const reserved = order?.kind === 'move' ? order.progress?.firingPosition : undefined;
				return distance(point, other) >= 2 * RIG_RADIUS && distance(point, assigned) >= 2 * RIG_RADIUS
					&& (!reserved || distance(point, reserved) >= 2 * RIG_RADIUS);
			});
	};
	if (progress.firingPosition && reachable(progress.firingPosition) && hasShot(progress.firingPosition)) return progress.firingPosition;
	progress.firingPosition = undefined;
	if (state.time < progress.searchAfter) return anchor;
	progress.searchAfter = state.time + SQUAD_MOVE_SEARCH_INTERVAL;
	progress.firingPosition = squadMoveOffsets.map(function (offset) {
		return { x: anchor.x + offset.x, y: anchor.y + offset.y };
	}).find(function (point) {
		return squadOrderDestinationClear(state, point) && reachable(point) && hasShot(point);
	});
	return progress.firingPosition ?? anchor;
};

const squadmateDestination = function (state: CombatStateView, active: readonly Squadmate[], mate: Squadmate, index: number): Point {
	if (mate.order?.kind === 'hold' || mate.order?.kind === 'move') return mate.order.point;
	const player = state.player;
	const mission = state.mission;
	if (mate.order?.kind === 'guard-convoy' && mission?.convoy) {
		const guard = convoyGuardPoint(mission.convoy, index);
		if (guard) return guard;
		return missionPickup(mission);
	}
	if (!mate.order) {
		if (mission?.stage === 'extract') {
			const { objective } = mission.map;
			const extraction = missionPickup(mission);
			return squadDestination(extraction, Math.atan2(extraction.y - objective.y, extraction.x - objective.x), index, 48, 58);
		}
		const nearestSite = mission?.captureSites?.filter(function (site) { return !site.complete && distance(player, site) < CAPTURE_RADIUS + 210; })
			.sort(function (a, b) { return distance(player, a) - distance(player, b); })[0];
		if (nearestSite && active.every(function (other) {
			return other === mate || distance(other, nearestSite) >= (other.order ? CAPTURE_RADIUS : distance(mate, nearestSite));
		})) return nearestSite;
	}
	return mate.specialty === 'skirmisher' ? squadDestination(player, player.angle, index, 54, 115) : squadDestination(player, player.angle, index, 120, 85);
};

const shutDownPilot = function (pilot: Squadmate | CatalogPilot, mounts: readonly WeaponMount[]) {
	pilot.speed = 0;
	pilot.motorSpeed = 0;
	pilot.throttle = 0;
	pilot.targetId = undefined;
	clearTracking(pilot);
	interruptMounts(mounts);
};

export const squadmatesStep = function (state: CombatStateView, dt: number) {
	const squadmates = state.squadmates;
	if (squadmates.length === 0) return;
	const bounds = state.mission?.map ?? ARENA;
	const terrain = state.mission?.map.terrain;
	const navigation = groundNavigation(state);
	const active = squadmates.filter(function (mate) { return mate.hp > 0; });
	const blockers = groundRigs(state.player, active, state.enemies);
	const targets = playerCombatTargets(state);
	for (const [index, mate] of squadmates.entries()) {
		if (mate.hp <= 0) continue;
		const frame = rigFrame(mate.frameId, mate.build);
		const advancePose = getMechAssetBinding(mate.frameId)?.advancePose;
		const previousPose = mate.authoredPose ?? advancePose?.(undefined, mate, state.time - dt, terrain);
		const cycleDt = targetingDt(state, mate, dt);
		serviceRig(mate, mate.loadout, frame.cooling, dt, cycleDt);
		if (mate.overheated) {
			shutDownPilot(mate, mate.loadout);
			if (advancePose) mate.authoredPose = advancePose(previousPose, mate, state.time, terrain);
			continue;
		}
		const order = mate.order;
		const ordered = order?.kind === 'attack' ? targets.find(function (candidate) { return candidate.id === order.targetId && candidate.body.hp > 0; }) : undefined;
		if (order?.kind === 'attack' && !ordered) delete mate.order;
		const range = rigWeaponRange(mate.frameId, mate.loadout);
		const keepRange = range > 0 && prefersMissileRange(mate.frameId, mate.loadout);
		const target = ordered ? (squadmateShotClear(mate, mate, ordered, targets, terrain) ? ordered : undefined) : squadmateTarget(state, mate, targets, range, keepRange);
		let destination = ordered ? (target ? mate : squadmateAttackDestination(state, mate, ordered, targets, range)) : squadmateDestination(state, active, mate, index);
		if (ordered || !order && state.mission?.stage !== 'extract' && !state.mission?.captureSites && mate.fireDiscipline !== 'hold') {
			if (keepRange && target && missileCarrier(mate.frameId) && insideMissileMinimumRange(distance(mate, target.body))) {
				destination = squadmateAttackDestination(state, mate, target, targets, range);
			} else if (keepRange && target && missileCarrier(mate.frameId) && insideMissileMinimumRange(distance(destination, target.body))) {
				destination = mate;
			} else if (keepRange && !ordered) {
				// When the commander closes inside the seeker floor, keep a useful
				// launch position until recalled rather than following into dead range.
				const shared = targets.find(function (candidate) { return candidate.kind === 'enemy' && candidate.id === state.player.targetId; });
				if (shared && distance(state.player, shared.body) < MISSILE_MIN_RANGE) {
					destination = target ? mate : squadmateAttackDestination(state, mate, shared, targets, range);
				}
			} else if (target && !keepRange) destination = squadmateCrossfire(state, mate, index, target, targets) ?? destination;
		}
		let anchor: Point | undefined;
		if (order?.kind === 'move') {
			let progress = order.progress;
			if (!progress && distance(mate, order.point) <= SQUAD_ARRIVAL_RADIUS
				&& (!navigation || terrainPathClear(navigation, mate, order.point, RIG_RADIUS))) {
				progress = { searchAfter: 0 };
				mate.order = { ...order, progress };
			}
			if (progress) {
				anchor = order.point;
				destination = squadmateMoveDestination(state, mate, anchor, active, targets, range, target, progress);
			}
		}
		const mortar = mate.loadout.find(function (mount, index) { return mortarProfile(mate.frameId, mount.slot ?? index) && usableMount(mount); });
		if (mortar && target && groundArtilleryTarget(target) && mortarInRange(distance(mate, target.body)) && (!order || order.kind === 'form')) destination = mate;
		const at = { x: clamp(destination.x, EDGE_CLEARANCE, bounds.width - EDGE_CLEARANCE), y: clamp(destination.y, EDGE_CLEARANCE, bounds.height - EDGE_CLEARANCE) };
		const separation = distance(mate, at);
		const adjusting = anchor !== undefined && destination !== anchor;
		const moving = separation > (adjusting ? 1 : SQUAD_ARRIVAL_RADIUS);
		const heading = travelHeading(navigation, mate, at, RIG_RADIUS);
		const bearing = target ? Math.atan2(target.body.y - mate.y, target.body.x - mate.x) : state.player.angle;
		// Brake along the approach before turning to face a contact. Turning while
		// coasting into a waypoint can carry the rig out of its own arrival radius.
		const holdingPoint = mate.order?.kind === 'hold' || mate.order?.kind === 'move';
		const desiredHeading = moving ? heading : holdingPoint && Math.abs(mate.motorSpeed ?? mate.speed) > .5 ? mate.angle : bearing;
		mate.angle += clamp(angleDelta(mate.angle, desiredHeading), -dt * frame.turnRate, dt * frame.turnRate);
		const demand = moving ? Math.min(1, separation / (adjusting ? 55 : 110)) * Math.max(0, Math.cos(angleDelta(mate.angle, heading))) : 0;
		mate.throttle = demand;
		const weight = frameWeight(mate.frameId, mate.loadout);
		const speed = frame.speed * weight.modifier * demand * rigDriveFactor(mate);
		const before = anchor ? { x: mate.x, y: mate.y } : undefined;
		const boost = boostProfile(mate.frameId, mate.build);
		const rush = boost && moving && demand > .9 && separation > 2 * boost.distance && mate.heat + boost.heat < 75
			&& (order?.kind === 'move' || state.mission?.stage === 'extract' || keepRange && target && insideMissileMinimumRange(distance(mate, target.body)));
		const dash = boost && (rush || mate.boostMotion)
			? boostStep(mate, mate, boost, rush ? { x: Math.cos(heading), y: Math.sin(heading) } : undefined, weight.modifier, state.time, dt) : undefined;
		if (dash) moveBody(mate, dash.x, dash.y, bounds, navigation, RIG_RADIUS, blockers);
		else advanceDrive(mate, speed, frame.acceleration, dt, bounds, navigation, blockers);
		// A turning or braking rig can drift away from its planned straight path.
		if (anchor && before && (distance(mate, anchor) > SQUAD_MOVE_RADIUS || navigation && !terrainPathClear(navigation, mate, anchor, RIG_RADIUS))) {
			mate.x = before.x; mate.y = before.y; mate.speed = 0; mate.motorSpeed = 0;
		}
		const aim = target?.body ?? { x: mate.x + Math.cos(mate.angle), y: mate.y + Math.sin(mate.angle) };
		const aimAngle = Math.atan2(aim.y - mate.y, aim.x - mate.x);
		mate.turret = turnTorso(mate.angle, mate.turret, aimAngle, cycleDt * frame.turretRate * barrageTracking(frame, mate.loadout) * pilotCombatMultiplier(mate.experienceBonus, mate.coordination));
		if (advancePose) mate.authoredPose = advancePose(previousPose, mate, state.time, terrain, dashProgress(mate, state.time));
		const ready = target !== undefined && Math.abs(angleDelta(mate.turret, aimAngle)) <= (mate.specialty === 'marksman' ? 0.035 : 0.075);
		const fire = pilotFire(mate, mate.loadout, mate, distance(mate, aim), MISSILE_MIN_RANGE, ready, dt);
		fireRigWeapons(state, { aim, fire, ...(target ? { targetId: target.id } : {}) }, dt, mate);
		if (mate.overheated) shutDownPilot(mate, mate.loadout);
	}
};

const queueReinforcements = function (state: CombatStateView, spawns: readonly MissionSpawn[], vehicleNotice: number, startedAt: number) {
	const mission = state.mission;
	const field = mission?.map ?? ARENA;
	const terrain = mission?.map.terrain;
	const delayTanks = mission?.contract.kind === 'defend' && mission.contract.delayedTanks === true;
	const objective = relayPosition(state) ?? state.player;
	const rigs = spawns.filter(isEnemyMech);
	const lead = rigs[0];
	const occupied = [state.player, ...state.squadmates, ...state.enemies, ...state.warnings.flatMap(function (w) { return w.drop ? [w, w.drop.flight.origin] : []; })];
	const standoff = mission?.map.defenseApproach?.minimumStandoff ?? (mission?.warzone ? 800 : undefined);
	const friendlies = [state.player, ...state.squadmates.filter(function (mate) { return mate.hp > 0; })];
	const releasePolicy = standoff === undefined ? undefined : {
		preferredSeparation: standoff,
		accepts: function (at: Point) { return distance(at, objective) >= standoff
			&& (!terrain || terrainPointClear(terrain, at, RIG_RADIUS) && hasTerrainRoute(terrain, at, objective, RIG_RADIUS)); },
		separation: function (at: Point) { return Math.min(...friendlies.map(function (rig) { return distance(at, rig); })); },
	};
	const berths = lead ? planRigDrop(lead, objective, field, occupied, rigs.length, startedAt, releasePolicy) : [];
	if (!berths) return false;
	const warnings: Warning[] = [];
	for (const spawn of spawns) {
		const rosterIndex = state.spawned + warnings.length;
		if (isEnemyMech(spawn)) {
			const drop = berths.shift();
			if (!drop) return false;
			const life = rigReleaseTime(drop);
			const { x, y } = dropRigPose(drop, startedAt + life);
			warnings.push({ ...spawn, x, y, drop, life, rosterIndex });
		} else {
			const perimeter = planPerimeterEntry(spawn, objective, field, terrain, state.player);
			if (!perimeter || mission?.warzone && terrain && spawn.kind === 'tank' && !hasTerrainRoute(terrain, perimeter.end, objective, ENEMY_RADIUS)) return false;
			const life = vehicleNotice + (mission?.contract.fieldLayout === 'staged-defense' && mission.contract.tier === 1 ? warnings.length * 4 : 0) + (delayTanks && spawn.kind === 'tank' ? TANK_DELAY_SECONDS : 0);
			warnings.push({ ...spawn, ...perimeter.end, perimeter, life, rosterIndex });
		}
	}
	state.warnings.push(...warnings);
	return true;
};

const warzoneAttackSlots = function (state: CombatStateView) {
	const attackers = state.enemies.filter(function (enemy) {
		return enemy.hp > 0 && enemy.engaged && !isFixedEmplacement(enemy.kind);
	});
	// Spent units remain available to hunt. Once they have withdrawn beyond
	// the squad's weapons range, release their dispatch slots without a kill.
	const withdrawn = new Set(attackers.filter(function (enemy) {
		return enemy.loadout && !enemy.loadout.some(hasAmmunition)
			&& distance(enemy, closestRig(state.player, state.squadmates, enemy)) > 2500;
	}).map(function (enemy) { return enemy.id; }));
	if (withdrawn.size) state.enemies = state.enemies.filter(function (enemy) { return !withdrawn.has(enemy.id); });
	return 6 - (attackers.length - withdrawn.size) - state.warnings.length;
};

const dispatchWarzoneSection = function (state: CombatStateView, mission: MissionRuntime, startedAt: number) {
	const warzone = mission.warzone;
	if (!warzone) return;
	const slots = warzoneAttackSlots(state);
	state.spawnIn = 3;
	if (slots <= 0) return;
	const section = warzoneSection(mission, state.player, Math.min(2, slots), state.time);
	let sent = section.length;
	if (!queueReinforcements(state, section, 4, startedAt)) {
		// A squad can reach terrain that has no route from the armored entry.
		// Send air support while the ground section looks for another opening.
		const lead = section[0];
		if (!lead || !queueReinforcements(state, [{ x: lead.x, y: lead.y, kind: 'helicopter' }], 4, startedAt)) return;
		sent = 1;
	}
	state.spawned += sent;
	warzone.sections++;
	if (mission.stage === 'extract') warzone.bonusSections++;
	state.spawnIn = 32;
};

export const spawningStep = function (state: CombatStateView, dt: number) {
	const mission = state.mission;
	if (mission?.defenseArrivalRadius !== undefined) {
		// Arrival is a one-way gate. Keep the full countdown on the arrival tick.
		if (distance(state.player, mission.map.objective) <= mission.defenseArrivalRadius) delete mission.defenseArrivalRadius;
		return;
	}
	if (mission?.meridian) {
		const reinforcement = meridianDispatch(state, mission, mission.meridian);
		if (reinforcement) {
			const boss = createEnemy(state, reinforcement);
			boss.engaged = true;
			mission.meridian.b17Id = boss.id;
			state.enemies.push(boss);
			state.spawned++;
		}
		return;
	}
	const wave = getWaveDefinition(state.wave);
	const quota = mission?.required ?? wave.enemies.length;
	state.spawnIn = (clearFieldDispatch(state) ?? state.spawnIn) - dt;
	if (mission?.warzone && state.spawnIn <= 0) dispatchWarzoneSection(state, mission, state.time - dt);
	if (state.spawned < quota && state.spawnIn <= 0 && (!mission || mission.contract.kind === 'defend' && mission.stage === 'active')) {
		const startedAt = state.time - dt;
		if (mission) {
			const spawn = missionSpawn(mission.contract, mission.map, state.spawned);
			const count = spawn.formation === undefined ? 1 : Math.min(3, quota - state.spawned);
			const section = Array.from({ length: count }, function (_, i) { return i === 0 ? spawn : missionSpawn(mission.contract, mission.map, state.spawned + i); });
			if (queueReinforcements(state, section, spawn.formation === undefined ? 3 : 10, startedAt)) {
				state.spawned += count;
				const interval = spawn.kind === 'siege' ? 28 : spawn.kind === 'striker' ? 16 : 8;
				state.spawnIn = mission.contract.fieldLayout === 'staged-defense' ? defenseSectionInterval(mission.contract.tier)
					: spawn.formation === undefined ? interval * (state.spawned % 3 === 0 ? 1.5 : 1) : 28;
			} else state.spawnIn = 1;
		} else {
			const spawn = wave.enemies[state.spawned];
			if (!spawn) throw new Error('Missing wave spawn');
			const theta = state.spawned * 2.4 + wave.bearing;
			const approach = { x: ARENA.relayX + Math.cos(theta) * 840, y: ARENA.relayY + Math.sin(theta) * 530, ...spawn };
			if (queueReinforcements(state, [approach], 2, startedAt)) {
				if (state.spawned === 0 && state.wave === 1) state.events.push('wave');
				state.spawned++; state.spawnIn = state.wave === 1 ? wave.interval : state.spawned % 3 === 0 ? wave.interval * 2.4 : 4;
			} else state.spawnIn = 1;
		}
	}
	const warnings = state.warnings;
	let spawned = false;
	for (const warning of warnings) {
		warning.life -= dt;
		if (warning.life > 0) continue;
		const nearby = warning.perimeter && mission?.fog && isVehicleKind(warning.kind)
			? approachSpawn(state.player, warning.perimeter.end, mission.map,
				warning.kind === 'tank' ? groundNavigation(state) : vehicleNavigation(mission.map.terrain, false),
				relayPosition(state) ?? state.player, [...state.squadmates, ...state.enemies], warning.kind,
				function (at) { return pointInSquadSight(state, at); })
			: undefined;
		// If the squad covers every approach, enter from beyond the surveyed boundary.
		const entry = nearby ? undefined : warning.perimeter;
		let spawn = { ...warning, ...(nearby ?? entry?.start) };
		if (warning.drop) {
			const rigs = groundRigs(state.player, state.squadmates, state.enemies);
			const ground = groundNavigation(state);
			const release = rigReleasePoint(warning, warning.drop.flight.heading, rigs, function (at) {
				return rigPositionClear(at, mission?.map ?? ARENA, ground) && (!ground || terrainPathClear(ground, warning, at, RIG_RADIUS));
			});
			if (!release) { warning.life = .25; continue; }
			spawn = { ...warning, x: release.x, y: release.y };
		}
		const enemy = createEnemy(state, spawn, warning.rosterIndex);
		if (mission?.warzone || mission?.raidSupport) enemy.engaged = true;
		if (entry) {
			enemy.entry = entry.end;
			enemy.hullAngle = enemy.angle = Math.atan2(entry.end.y - entry.start.y, entry.end.x - entry.start.x);
		} else if (warning.drop) enemy.hullAngle = enemy.angle = warning.drop.flight.heading;
		state.enemies.push(enemy);
		spawned = true;
	}
	if (spawned) state.warnings = warnings.filter(function (warning) { return warning.life > 0; });
};

const reloadingAllBelts = function (loadout: readonly WeaponMount[]) {
	return loadout.some(reloadingBelt) && !loadout.some(function (mount) { return usableMount(mount) && !reloadingBelt(mount); });
};

const fireHostileWeapons = function (state: CombatStateView, enemy: Unit, body: RigBody, platform: WeaponPlatform, operator: SiloTurret | CatalogPilot, contacts: readonly FriendlyContact[], selected: FriendlyContact | undefined, ready: boolean, dt: number, mortarOnly = false) {
	const loadout = enemyMounts(enemy);
	const warden = enemy.id === state.mission?.meridian?.b17Id;
	let fire: FireInputs = 'frameId' in operator ? getHardpoints(operator.frameId).map(function () { return ready; }) : [ready];
	if ('frameId' in operator) {
		const skill = enemy.crew && crewSkills[enemy.crew.rank];
		operator.armTrack = ready && !boosting(enemy, state.time) && !mortarOnly ? hostileAim(state, body, operator, loadout, selected, dt, skill?.armSeconds ?? 3) : undefined;
		body.armTrack = operator.armTrack;
		// Pilots keep tracking while they hesitate before resuming fire.
		if (skill && (boosting(enemy, state.time) || reloadingAllBelts(loadout))) {
			operator.resumeFireAt = state.time + dt + skill.resumeFire;
		}
		// In the last fifth of their hull, hostile pilots risk a heat lock
		// for one more full burst. Breaking sight can leave them exposed.
		if (state.time + 1e-9 < (operator.resumeFireAt ?? 0)) fire = [];
		// Lockjaw fires both Tempests as soon as they recharge, even when
		// doing so will shut down B-17. The normal reactor still gates fire.
		else if (warden || enemy.hp <= enemy.maxHp * .2) operator.cooling = false;
		else fire = pilotFire(operator, loadout, body, selected ? distance(body, selected.body) : Infinity, MISSILE_MIN_RANGE, ready, dt);
		if (mortarOnly) fire = [Boolean(fire[0])];
	}
	fireMountedRig(state, {
		...('frameId' in operator && (warden || state.mission?.contract.duel && state.mission.contract.id === 'situation-sim') ? { duelist: enemy } : {}),
		earlyLaserTrack: enemy.catalog && state.mission && state.mission.contract.tier < FIRST_RIG_TIER ? enemy.track : undefined,
		body, platform, loadout, pose: enemy.catalog?.authoredPose, spread: 1, damage: getDifficultyDefinition(state.difficulty).enemyDamage,
		source: { owner: enemy.id }, shots: function () { return operator.shotsFired; }, countShot: function () { return ++operator.shotsFired; },
	}, { aim: selected?.body ?? body, fire, ...(selected ? { targetId: selected.id } : {}) }, contacts, function (id, damage, _origin, incoming) {
		const contact = contacts.find(function (candidate) { return candidate.id === id; });
		if (contact) hurtFriendlyWithWeapon(state, contact, damage, false, incoming, body.armTrack);
	}, dt);
	enemy.coolantCharges = body.coolantCharges;
	operator.missileLock = body.missileLock; operator.targetId = body.targetId;
	const reactor = enemyReactor(enemy);
	reactor.heat = body.heat; reactor.overheated = body.overheated;
};

const operateSilo = function (state: CombatStateView, gun: SiloUnit, contacts: readonly FriendlyContact[], dt: number) {
	const { silo } = gun;
	const mount = gun.loadout?.[0];
	if (!mount) return;
	const weapon = getWeapon(mount.weapon);
	if (silo.deployment < 1) {
		const triggerRange = weapon.kind === 'missile' ? weapon.range : SILO_TRIGGER_RADIUS;
		if (silo.deployment === 0 && !contacts.some(function (contact) {
			return contact.side !== 'relay' && contactAlive(contact) && withinWeaponRange(distance(gun, contact.body), triggerRange);
		})) return;
		silo.deployment = Math.min(1, silo.deployment + dt / SILO_DEPLOY_SECONDS);
		return;
	}
	const terrain = state.mission?.map.terrain;
	const platform = siloWeaponRig(weapon);
	const pivot = weaponPivot(platform, weaponBase(gun, terrain), gun.angle);
	const targets = contacts.filter(function (contact) { return contact.side !== 'relay' && contactAlive(contact); })
		.sort(function (a, b) { return distance(gun, a.body) - distance(gun, b.body); });
	const firingTargets = weapon.kind === 'missile' ? targets.filter(function (contact) { return !insideMissileMinimumRange(distance(gun, contact.body)); }) : targets;
	const target = firingTargets.find(function (contact) { return !terrain || terrainShotFraction(terrain, pivot, contact.volume) === undefined; }) ?? firingTargets[0] ?? targets[0];
	const bearing = target ? Math.atan2(target.body.y - gun.y, target.body.x - gun.x) : gun.angle;
	const cycleDt = targetingDt(state, gun, dt, true);
	const turn = angleDelta(gun.angle, bearing);
	const traverse = 1.6 * cycleDt;
	gun.angle += clamp(turn, -traverse, traverse);
	mount.firing = false;
	mount.cooldown = Math.max(0, mount.cooldown - cycleDt);
	const reactor = enemyReactor(gun);
	coolReactor(reactor, ENEMY_STATS['silo-turret'].cooling, dt);
	const body: RigBody = { x: gun.x, y: gun.y, hp: gun.hp, angle: gun.angle, turret: gun.angle, throttle: 0, speed: 0,
		heat: reactor.heat, overheated: reactor.overheated, missileLock: silo.missileLock };
	fireHostileWeapons(state, gun, body, platform, silo, contacts, target, target !== undefined && Math.abs(turn) <= traverse, dt);
};

const catalogShotClear = function (frame: FrameId, mounts: readonly WeaponMount[], point: Point, target: FriendlyContact, contacts: readonly FriendlyContact[], terrain: FieldTerrain | undefined) {
	return pilotShotClear(frame, mounts, point, target.volume, terrain, true, function (origin) {
		return contacts.some(function (other) { return other.id !== target.id && contactAlive(other) && hitVolumeFraction(origin, target.volume, other.volume) !== undefined; });
	});
};
const standoffBearings = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6].map(function (step) { return step * Math.PI / 6; });
const guidedStandoff = function (body: Point, target: FriendlyContact, bounds: { width: number; height: number }, navigation: ObstacleField | undefined, canFire: (point: Point) => boolean) {
	const bearing = Math.atan2(body.y - target.body.y, body.x - target.body.x);
	const radius = MISSILE_MIN_RANGE + 100;
	let fallback = body;
	let furthest = distance(body, target.body);
	const routedFiringPoints: Point[] = [];
	for (const offset of standoffBearings) {
		const heading = bearing + offset;
		const point = {
			x: clamp(target.body.x + Math.cos(heading) * radius, EDGE_CLEARANCE, bounds.width - EDGE_CLEARANCE),
			y: clamp(target.body.y + Math.sin(heading) * radius, EDGE_CLEARANCE, bounds.height - EDGE_CLEARANCE),
		};
		if (navigation && !terrainPointClear(navigation, point, RIG_RADIUS)) continue;
		const separation = distance(point, target.body);
		if (separation >= MISSILE_MIN_RANGE + 50 && canFire(point)) {
			if (!navigation || terrainPathClear(navigation, body, point, RIG_RADIUS)) return point;
			routedFiringPoints.push(point);
		}
		if (separation > furthest + 1) { fallback = point; furthest = separation; }
	}
	// A small field may not have a legal shot. Move away as far as it permits.
	return routedFiringPoints.find(function (point) { return navigation && hasTerrainRoute(navigation, body, point, RIG_RADIUS); }) ?? fallback;
};

// Only the crew's sight moves the turret. Tactics, range, guidance and hit
// detection continue to use the actual contact, including its identity.
const crewAim = function (enemy: Unit, from: Point, contact: FriendlyContact | undefined, clear: boolean, dt: number) {
	const crew = enemy.crew;
	if (!contact) {
		delete enemy.track;
		return { heading: enemy.angle, acquired: false };
	}
	if (!crew) return { heading: Math.atan2(contact.body.y - from.y, contact.body.x - from.x), acquired: true };
	const skill = aimSkill(crew, isEnemyMech(enemy));
	const track = observeTarget(crew, enemy.track, contact.id, clear ? contact.volume : undefined, dt, skill);
	enemy.track = track;
	if (!track) return { heading: enemy.angle, acquired: false };
	const point = track.lostFor ? track.observed : track.estimate;
	return {
		heading: Math.atan2(point.y - from.y, point.x - from.x) + (track.lostFor ? 0 : track.offset),
		acquired: track.visibleFor >= skill.reaction - 1e-9,
	};
};

const shutDownEnemy = function (enemy: Unit, mounts: readonly WeaponMount[]) {
	delete enemy.track;
	delete enemy.boostMotion;
	delete enemy.boostUntil;
	if (enemy.charges) showCharge(enemy, []);
	const pilot = enemy.catalog;
	if (!pilot) {
		interruptMounts(mounts);
		return;
	}
	shutDownPilot(pilot, mounts);
	pilot.intent = 'EXPOSED';
	pilot.burstRemaining = 0;
};

const catalogFight = function (state: CombatStateView, enemy: Unit, pilot: CatalogPilot, target: Point, contacts: readonly FriendlyContact[], bounds: { width: number; height: number }, navigation: ObstacleField | undefined, dt: number, followingRoute: boolean, blockers: readonly Point[]) {
	const terrain = state.mission?.map.terrain;
	const frame = rigFrame(pilot.frameId, enemy.build);
	const reactor = enemyReactor(enemy);
	const loadout = enemyMounts(enemy);
	const body: RigBody = { build: enemy.build, coolantCharges: enemy.coolantCharges, x: enemy.x, y: enemy.y, angle: enemy.hullAngle ?? enemy.angle, turret: enemy.angle,
		hp: enemy.hp, heat: reactor.heat, overheated: reactor.overheated, throttle: pilot.throttle, speed: pilot.speed, motorSpeed: pilot.motorSpeed, missileLock: pilot.missileLock, brace: pilot.brace, designation: pilot.designation };
	const advancePose = getMechAssetBinding(pilot.frameId)?.advancePose;
	const before = pilot.authoredPose ?? advancePose?.(undefined, body, state.time - dt, terrain);
	const cycleDt = targetingDt(state, enemy, dt, true);
	serviceRig(body, loadout, frame.cooling, dt, cycleDt, enemy);
	if (body.overheated) {
		// The usual write back happens in fireHostileWeapons. Keep cooling
		// while the pilot cannot drive, track a target or fire.
		reactor.heat = body.heat;
		body.speed = body.motorSpeed = body.throttle = 0;
		shutDownEnemy(enemy, loadout);
		if (advancePose) pilot.authoredPose = advancePose(before, body, state.time, terrain);
		return;
	}
	const selected = followingRoute && !enemy.engaged ? undefined : contacts.find(function (contact) { return contact.body === target; });
	const canFire = function (point: Point) { return selected !== undefined && catalogShotClear(frame.id, loadout, point, selected, contacts, terrain); };
	const separation = distance(enemy, target);
	const lob = mortarInRange(separation) && loadout.some(function (mount, index) { return mortarProfile(frame.id, mount.slot ?? index) && usableMount(mount); });
	// A clear direct mount can see past low cover. A mortar solution alone
	// never grants the pilot sight for the secondary gun.
	const clear = !lob && canFire(enemy);
	const sight = clear || !terrain || Boolean(selected && terrainShotFraction(terrain, enemyVolume(enemy, terrain), selected.volume) === undefined);
	let intent: PilotIntent = followingRoute ? 'REPOSITIONING' : 'AIMING';
	if (!followingRoute) {
		const range = rigWeaponRange(frame.id, loadout);
		const dry = range === 0;
		const keepRange = !dry && prefersMissileRange(frame.id, loadout);
		const tooClose = keepRange && separation < MISSILE_MIN_RANGE + 45;
		const seekSight = !lob && !dry && !tooClose && withinWeaponRange(separation, range) && !clear;
		const bearing = Math.atan2(target.y - enemy.y, target.x - enemy.x);
		// One local withdrawal per outage. Recomputing this point every tick
		// would chase a disarmed rival all the way to the edge of a large field.
		if (dry) pilot.withdrawal ??= {
			x: clamp(enemy.x - Math.cos(bearing) * 420, EDGE_CLEARANCE, bounds.width - EDGE_CLEARANCE),
			y: clamp(enemy.y - Math.sin(bearing) * 420, EDGE_CLEARANCE, bounds.height - EDGE_CLEARANCE),
		};
		else delete pilot.withdrawal;
		if (!enemy.stationary && keepRange && (tooClose || seekSight && separation <= range) && selected) {
			const previous = pilot.missileStandoff;
			if (!previous || previous.targetId !== selected.id || state.time >= previous.refreshAt || distance(previous.observed, selected.body) > 70) {
				const point = guidedStandoff(enemy, selected, bounds, navigation, canFire);
				// Commit to one side of cover long enough to clear it. Replanning
				// every few ticks can send a turning carrier back and forth forever.
				pilot.missileStandoff = { targetId: selected.id, observed: { x: selected.body.x, y: selected.body.y }, point: { x: point.x, y: point.y }, refreshAt: state.time + 8 };
			}
		} else delete pilot.missileStandoff;
		const tactic = enemy.tactics;
		const destination = pilot.missileStandoff?.point ?? pilot.withdrawal ?? (keepRange || seekSight ? target : tactic?.destination ?? target);
		const closing = keepRange ? separation > range : tactic ? tactic.phase !== 'engage' : separation > range;
		const remaining = distance(enemy, destination);
		const moving = !enemy.stationary && !lob && (dry || tooClose || seekSight || closing) && remaining > 12;
		const heading = moving ? travelHeading(navigation, enemy, destination, RIG_RADIUS) : bearing;
		// Back out under fire without exposing the rear or losing a missile
		// lock. A dry rig still turns to run at its full forward speed.
		const reverse = moving && !dry && Math.abs(angleDelta(heading, bearing)) > TARGETING_LIMIT - .1;
		const moveAngle = reverse ? heading + Math.PI : heading;
		body.angle += clamp(angleDelta(body.angle, moveAngle), -dt * frame.turnRate, dt * frame.turnRate);
		const throttle = moving ? (reverse ? -1 : 1) * Math.min(1, remaining / 100) * Math.max(0, Math.cos(angleDelta(body.angle, moveAngle))) : 0;
		body.throttle += clamp(throttle - body.throttle, -dt * 0.75, dt * 0.75);
		const speed = (body.throttle < 0 ? frame.reverseSpeed : frame.speed) * frameWeight(frame.id, loadout).modifier;
		advanceDrive(body, body.throttle * speed * rigDriveFactor(enemy), frame.acceleration, dt, bounds, navigation, blockers, enemy);
		if (moving) {
			if (dry || reverse) intent = 'WITHDRAWING';
			else if (seekSight || tactic?.phase === 'recover') intent = 'REPOSITIONING';
			else intent = Math.abs(angleDelta(heading, bearing)) > .45 ? 'FLANKING' : 'CLOSING';
		} else if (dry) intent = 'EXPOSED';
		else if (lob && (body.brace ?? 0) < HARROW_BRACE_SECONDS) intent = 'BRACING';
	}
	const profile = boostProfile(frame.id, enemy.build);
	if (profile) {
		const incoming = selected?.side === 'player' && sight && !enemy.stationary && !body.overheated
			&& Math.abs(angleDelta(state.player.turret, Math.atan2(body.y - state.player.y, body.x - state.player.x))) < .35
			&& body.heat + profile.heat < HEAT_LOCK && state.time >= (enemy.boostReadyAt ?? 0);
		const round = incoming && state.loadout.find(function (mount) { return mount.firing && getWeapon(mount.weapon).kind === 'bullet'; });
		const retreat = intent === 'WITHDRAWING' && body.heat + profile.heat < 75;
		const dash = !enemy.boostMotion && Math.abs(body.speed) >= .5 && (retreat || incoming && enemy.crew && rivalResponse(enemy, enemy.crew, state.player,
			round ? getWeapon(round.weapon).interval : undefined, state.time));
		if (dash || enemy.boostMotion) {
			const delta = boostStep(enemy, body, profile, dash ? { x: body.x - enemy.x, y: body.y - enemy.y } : undefined, frameWeight(frame.id, loadout).modifier, state.time, dt);
			if (delta) moveBody(body, delta.x, delta.y, bounds, navigation, RIG_RADIUS, blockers, enemy);
		}
	}
	const aim = crewAim(enemy, body, selected, sight, dt);
	const bearing = Math.atan2(target.y - body.y, target.x - body.x);
	const mortarOnly = selected !== undefined && lob && !aim.acquired;
	const heading = mortarOnly ? bearing : aim.heading;
	body.turret = turnTorso(body.angle, body.turret, selected ? heading : body.angle, cycleDt * frame.turretRate * barrageTracking(frame, loadout));
	if (advancePose) pilot.authoredPose = advancePose(before, body, state.time, terrain, dashProgress(enemy, state.time));
	enemy.cooldown -= cycleDt;
	// Less disciplined pilots start firing before their torso has settled.
	const tolerance = enemy.crew ? crewSkills[enemy.crew.rank].fireTolerance : .18;
	const ready = enemy.cooldown <= 1e-9 && (aim.acquired || mortarOnly) && Math.abs(angleDelta(body.turret, bearing)) < tolerance;
	fireHostileWeapons(state, enemy, body, frame.id, pilot, contacts, selected, ready, dt, mortarOnly);
	const heavyBurst = loadout.some(function (mount) { return mount.firing && getWeapon(mount.weapon).kind !== 'bullet'; });
	pilot.burstRemaining = heavyBurst ? .55 : Math.max(0, (pilot.burstRemaining ?? 0) - dt);
	if (!selected) delete pilot.intent;
	else if (reloadingAllBelts(loadout)) pilot.intent = 'RELOADING';
	else if (pilot.burstRemaining > 0) pilot.intent = 'FIRING';
	else if (pilot.cooling) pilot.intent = 'COOLING';
	else if (body.missileLock && body.missileLock.progress < 1 && body.missileLock.interrupted === 0 && !insideMissileMinimumRange(distance(body, target))) pilot.intent = 'LOCKING';
	else if (intent === 'AIMING' && ready && loadout.some(function (mount) { return !mount.offline && mount.cooldown > 0; })) {
		pilot.intent = loadout.some(function (mount) { return usableMount(mount) && !reloadingBelt(mount) && mount.cooldown > 0 && getWeapon(mount.weapon).kind === 'bullet'; }) ? 'FIRING' : 'RELOADING';
	} else pilot.intent = intent;
	enemy.x = body.x; enemy.y = body.y; enemy.hullAngle = body.angle; enemy.angle = body.turret;
	pilot.speed = body.speed; pilot.motorSpeed = body.motorSpeed; pilot.throttle = body.throttle; pilot.brace = body.brace; pilot.designation = body.designation;
	if (body.overheated) shutDownEnemy(enemy, loadout);
};

const steerEnemyHull = function (enemy: Unit, bearing: number, rate: number, dt: number) {
	const heading = enemy.hullAngle ?? enemy.angle;
	const turn = clamp(angleDelta(heading, bearing), -dt * rate, dt * rate);
	enemy.hullAngle = heading + turn;
	if (dt > 0 && (enemy.kind === 'helicopter' || enemy.kind === 'vtol')) {
		// Five bank silhouettes: level, 6° and 12° either side. Sample the actual turn before yaw is rounded.
		const speed = Math.abs(turn) / dt;
		const degrees = speed < .06 ? 0 : speed < 1 ? 6 : 12;
		enemy.flightBank = Math.sign(turn) * degrees * Math.PI / 180;
	}
	return enemy.hullAngle;
};

const ACID_COLOR = '#bbff48';

// The matriarch commits to the marked position before spitting. The shot
// then uses ordinary swept collisions, including intervening rigs and terrain.
const spitAcid = function (state: CombatStateView, enemy: Unit, aim: SpatialPoint, damage: number) {
	const origin = enemyVolume(enemy, state.mission?.map.terrain);
	const rate = 395 / Math.max(1, spatialDistance(origin, aim));
	const vx = (aim.x - origin.x) * rate, vy = (aim.y - origin.y) * rate, vElevation = (aim.elevation - origin.elevation) * rate;
	state.shots.push({ ...origin, origin, age: 0, life: 1.65, vx, vy, vElevation,
		kind: 'enemy', target: undefined, damage, acid: true, owner: enemy.id });
	burst(state, origin, 36, ACID_COLOR);
};

const broodFight = function (state: CombatStateView, enemy: Unit, target: FriendlyContact,
	pack: readonly Unit[], navigation: ObstacleField | undefined, dt: number) {
	if (dt <= 0) return;
	const terrain = state.mission?.map.terrain;
	const matriarch = enemy.brood === 'matriarch';
	const furious = matriarch && enemy.hp < enemy.maxHp / 2;
	const damage = getDifficultyDefinition(state.difficulty).enemyDamage;
	if (enemy.spitting) {
		enemy.spitting.remaining -= dt;
		if (enemy.spitting.remaining <= 0) {
			spitAcid(state, enemy, enemy.spitting.aim, 9 * damage);
			delete enemy.spitting;
			enemy.cooldown = furious ? 1.25 : 2.4;
		}
		return;
	}
	const body = enemyVolume(enemy, terrain);
	const gap = distance(body, target.volume);
	const inReach = gap <= (matriarch ? 540 : 66)
		&& (!terrain || terrainShotFraction(terrain, body, target.volume) === undefined)
		&& (matriarch || !navigation || terrainPathClear(navigation, body, target.volume, 4));
	const seek = !inReach || !matriarch && gap > 54;
	const bearing = seek ? travelHeading(navigation, body, target.volume, body.radius)
		: Math.atan2(target.volume.y - body.y, target.volume.x - body.x);
	const turn = dt * (matriarch ? 2.7 : 6.5);
	enemy.angle += clamp(angleDelta(enemy.angle, bearing), -turn, turn);
	enemy.hullAngle = enemy.angle;
	enemy.cooldown = Math.max(0, enemy.cooldown - dt);
	if (inReach && enemy.cooldown === 0 && Math.abs(angleDelta(enemy.angle, bearing)) < .35) {
		if (matriarch) {
			enemy.spitting = { aim: target.volume, remaining: .7 };
			burst(state, body, 48, ACID_COLOR);
			return;
		}
		hurtFriendlyIntegrity(state, target, 2.5 * damage, false,
			{ x: body.x - target.volume.x, y: body.y - target.volume.y, elevation: body.elevation - target.volume.elevation });
		burst(state, pointAlong(body, target.volume, .55), 25, ACID_COLOR);
		enemy.cooldown = 1.35 + enemy.id % 3 * .13;
	}
	// Swarm around a contact instead of collapsing onto a single pursuit line.
	const speed = matriarch ? furious ? 66 : 46 : 116 + enemy.id % 4 * 7;
	const advance = seek ? Math.max(0, Math.cos(angleDelta(enemy.angle, bearing))) : 0;
	let dx = Math.cos(enemy.angle) * advance, dy = Math.sin(enemy.angle) * advance;
	if (!matriarch) for (const other of pack) {
		if (other === enemy || !other.brood) continue;
		const apart = distance(body, other);
		const spacing = body.radius + enemyRadius(other) + 18;
		if (apart >= spacing || !apart) continue;
		const push = (spacing - apart) / (18 * apart);
		dx += (body.x - other.x) * push;
		dy += (body.y - other.y) * push;
	}
	// Limit inward movement before normalizing the step. A trailing drone
	// can push past a packmate but should never drive it under the rig.
	const contact = body.radius + target.volume.radius;
	if (gap < contact + speed * dt) {
		const ux = gap ? (body.x - target.volume.x) / gap : -Math.cos(enemy.angle);
		const uy = gap ? (body.y - target.volume.y) / gap : -Math.sin(enemy.angle);
		const push = Math.max(0, Math.min(1, (contact - gap) / (speed * dt)) - (ux * dx + uy * dy));
		dx += push * ux; dy += push * uy;
	}
	const amount = speed * dt / Math.max(1, Math.hypot(dx, dy));
	moveBody(enemy, dx * amount, dy * amount, state.mission?.map ?? ARENA, navigation, body.radius);
};

// Keep a useful firing solution when two targets trade places. A missile
// carrier can look beyond the close screen instead of backing away from the
// nearest rig while a second one sits inside its lock envelope.
const catalogFocus = function (enemy: Unit, contacts: readonly FriendlyContact[], terrain: FieldTerrain | undefined, dt: number) {
	const pilot = enemy.catalog;
	if (!pilot || contacts.length < 2) return undefined;
	pilot.reconsiderIn = (pilot.reconsiderIn ?? 0) - dt;
	if (pilot.reconsiderIn > 0) {
		const current = contacts.find(function (candidate) { return candidate.id === pilot.targetId && candidate.side !== 'relay' && contactAlive(candidate); });
		if (current) return current;
	}
	pilot.reconsiderIn = enemy.crew ? crewSkills[enemy.crew.rank].reconsider : .35;
	const mounts = enemyMounts(enemy);
	const keepRange = prefersMissileRange(pilot.frameId, mounts);
	const range = rigWeaponRange(pilot.frameId, mounts);
	let best = Infinity;
	let target: FriendlyContact | undefined;
	for (const candidate of contacts) {
		if (candidate.side === 'relay' || !contactAlive(candidate)) continue;
		const separation = distance(candidate.body, enemy);
		const reachable = withinWeaponRange(separation, range) && (!keepRange || !insideMissileMinimumRange(separation));
		const clear = reachable && catalogShotClear(pilot.frameId, mounts, enemy, candidate, contacts, terrain);
		const score = separation - (candidate.id === pilot.targetId ? 140 : 0) - (clear ? keepRange ? range : 300 : 0);
		if (score < best) { best = score; target = candidate; }
	}
	return target;
};

export const enemiesStep = function (state: CombatStateView, dt: number) {
	const p = state.player;
	const mission = state.mission;
	const relay = relayPosition(state);
	const bounds = mission?.map ?? ARENA;
	const terrain = mission?.map.terrain;
	const navigation = groundNavigation(state);
	const difficulty = getDifficultyDefinition(state.difficulty);
	// Each mover sees earlier pilots' resolved positions. Keep that order
	// stable even if the ECS returns the same enemies in a different order.
	const enemies = [...state.enemies].sort(function (a, b) { return a.id - b.id; });
	const squadmates = state.squadmates;
	const rigs = groundRigs(p, squadmates, enemies);
	const route = mission?.map.commanderRoute;
	const commander = route ? enemies.find(function (enemy) { return enemy.id === mission?.targetId && enemy.hp > 0; }) : undefined;
	const transferTime = mission ? commanderRouteTime(mission, state.time) : state.time;
	const transferring = route && transferTime - dt < route.destination.time ? commander : undefined;
	if (mission && transferring && route) {
		const speedMultiplier = enemyRigSpeedMultiplier(transferring) * rigDriveFactor(transferring);
		// Stay on the surveyed road. Time spent blocked or powered down
		// shifts the rest of the route, including the crossing estimate.
		const drivingTime = Math.min(dt, Math.max(0, transferTime - route.departure.time));
		const delay = drivingTime * (1 - speedMultiplier);
		const moved = speedMultiplier > 0 && moveTransferringCommander(transferring, route, transferTime - delay, speedMultiplier, dt, rigs);
		const lostTime = moved ? delay : drivingTime;
		if (lostTime > 0) mission.commanderTransferDelay = (mission.commanderTransferDelay ?? 0) + lostTime;
		const routeTime = transferTime - lostTime;
		// Rejoin the garrison. A new sighting or hit can draw it out again.
		if (routeTime >= route.destination.time) delete transferring.engaged;
	}
	const contacts = friendlyContacts(state, relay);
	const haulers = liveHaulers(mission?.convoy);
	const nearestRig = squadmates.length || haulers.length ? new Map(enemies.map(function (enemy) { return [enemy.id, convoyTarget(closestRig(p, squadmates, enemy), haulers, enemy)]; })) : undefined;
	// Wake units before planning so idle garrisons cannot be recruited remotely.
	if (mission && !relay) for (const enemy of enemies) {
		if (enemy.kind === 'silo-turret' || enemy.unmanned || enemy.engaged || enemy.hp <= 0) continue;
		const frame = enemy.catalog?.frameId;
		const missileReach = frame ? missileLockRange(frame, enemyMounts(enemy).filter(usableMount)) : 0;
		const awareness = Math.max(frame && mortarProfile(frame) ? HARROW_MAX_RANGE + 1 : 850, ENEMY_STATS[enemy.kind].aggro, missileReach) * rigStats(enemy.build).radar;
		const woundedAtDrop = mission.meridian?.operation === 'rescue' && enemy.id === mission.targetId;
		if (withinWeaponRange(distance(enemy, nearestRig?.get(enemy.id) ?? p), awareness) || !woundedAtDrop && enemy !== commander && enemy.hp < enemy.maxHp) enemy.engaged = true;
	}
	if (mission?.routePosts) {
		const rigVolumes: HitVolume[] = [];
		for (const contact of contacts) {
			if (contact.side === 'player' || contact.side === 'squadmate') rigVolumes.push(contact.volume);
		}
		const approach = { mission, rigs: rigVolumes, enemies, time: state.time, dt, damageScale: difficulty.enemyDamage };
		for (const post of mission.routePosts) {
			if (post.hp <= 0) continue;
			const action = operateRoutePost(post, approach);
			if (action === 'overrun') destroyRoutePost(state, post);
			else if (action) state.shots.push(action);
		}
	}
	if (nearestRig) for (const enemy of enemies) {
		if (!enemy.catalog || enemy.hp <= 0 || mission && !relay && !enemy.engaged) continue;
		const match = catalogFocus(enemy, contacts, terrain, dt);
		if (match?.side === 'squadmate') nearestRig.set(enemy.id, match.mate);
		else if (match?.side === 'hauler') nearestRig.set(enemy.id, match.hauler);
		else if (match?.side === 'player') nearestRig.set(enemy.id, p);
	}
	const sectionLead = new Map<number, Unit>();
	for (const enemy of enemies) if (enemy.catalog && enemy.hp > 0 && enemy.formation !== undefined && !sectionLead.has(enemy.formation)) sectionLead.set(enemy.formation, enemy);
	if (mission && !relay) for (const enemy of enemies) {
		const lead = enemy.formation === undefined ? undefined : sectionLead.get(enemy.formation);
		if (!enemy.catalog && lead?.engaged && distance(enemy, lead) < 420) enemy.engaged = true;
	}
	const ground = enemies.filter(function (enemy) { return enemy.hp > 0 && !enemy.unmanned && !enemy.entry && enemy.kind !== 'helicopter' && enemy.kind !== 'vtol'; });
	const skirmishers = ground.filter(function (enemy) {
		return enemy !== transferring && !enemy.stationary && (enemy.catalog || !enemy.commander && (enemy.kind === 'scout' || enemy.kind === 'striker')) && enemyMounts(enemy).some(usableMount) && (!mission || relay !== undefined || enemy.engaged);
	});
	const orders = planSquads(skirmishers.map(function (enemy) { return { id: enemy.id, x: enemy.x, y: enemy.y, aggro: ENEMY_STATS[enemy.kind].aggro, ...(enemy.squad ? { order: enemy.squad } : {}) }; }), p, relay, dt);
	const tactics = planGroundTactics(skirmishers.map(function (enemy) {
		const stats = ENEMY_STATS[enemy.kind]; const order = orders.get(enemy.id);
		const rig = nearestRig?.get(enemy.id) ?? p;
		const target = mission?.meridian?.b17Id === enemy.id ? 'player' : order?.target ?? (!relay || distance(enemy, rig) < stats.aggro ? 'player' : 'relay');
		const approach = enemy.catalog ? pilotApproach(enemy.catalog.frameId, enemyMounts(enemy)) : { range: stats.range };
		return { id: enemy.id, x: enemy.x, y: enemy.y, hp: enemy.hp, maxHp: enemy.maxHp, angle: enemy.hullAngle ?? enemy.angle,
			...approach, flankSweep: enemy.crew ? crewSkills[enemy.crew.rank].flankSweep : 1, speed: (enemy.catalog ? rigFrame(enemy.catalog.frameId, enemy.build).speed * rigDriveFactor(enemy) : stats.speed) * enemyWeight(enemy).modifier * enemyRigSpeedMultiplier(enemy), overheated: enemyReactor(enemy).overheated,
			target, at: target === 'relay' && relay ? relay : rig, ...(order ? { squad: order } : {}), ...(enemy.tactics ? { tactics: enemy.tactics } : {}) };
	}), ground, bounds, dt);
	for (const enemy of enemies) {
		if (enemy.unmanned) continue;
		if (dt > 0 && enemy.hp > 0 && enemy.flightBank) enemy.flightBank = 0;
		if (enemy.kind === 'silo-turret') {
			if (enemy.hp > 0) operateSilo(state, enemy, contacts, dt);
			continue;
		}
		if (enemy.entry) {
			const speed = enemy.reserveFlight ? RESERVE_FLIGHT_SPEED : ENEMY_STATS[enemy.kind].speed * enemyWeight(enemy).modifier * enemyRigSpeedMultiplier(enemy);
			if (enemy.hp > 0 && advancePerimeterEntry(enemy, enemy.entry, speed, dt)) {
				delete enemy.entry;
				// The flight holds pickup until a rig comes within contact range.
				if (enemy.reserveFlight) delete enemy.engaged;
			}
			continue;
		}
		const order = orders.get(enemy.id);
		if (order) enemy.squad = order;
		else delete enemy.squad;
		const tactic = tactics.get(enemy.id);
		if (tactic) enemy.tactics = tactic;
		else delete enemy.tactics;
		if (enemy.hp <= 0) continue;
		const stats = ENEMY_STATS[enemy.kind];
		const rig = nearestRig?.get(enemy.id) ?? p;
		if (enemy.brood) {
			const contact = contacts.find(function (candidate) { return candidate.body === rig && contactAlive(candidate); });
			if (contact && enemy.engaged) broodFight(state, enemy, contact, ground, navigation, dt);
			continue;
		}
		const lead = enemy.formation === undefined || enemy.catalog ? undefined : sectionLead.get(enemy.formation);
		const sectionOrder = lead ? orders.get(lead.id) : undefined;
		const individualTarget = !relay || enemy.commander || distance(enemy, rig) < stats.aggro ? rig : relay;
		const shared = order ?? (lead && distance(enemy, lead) < 560 ? sectionOrder : undefined);
		const target = mission?.meridian?.b17Id === enemy.id ? rig : shared ? shared.target === 'relay' && relay ? relay : rig : individualTarget;
		const followingRoute = enemy === transferring;
		if (enemy.catalog) {
			if (!mission || relay || enemy.engaged || followingRoute || enemy.reactor?.overheated) catalogFight(state, enemy, enemy.catalog, target, contacts, bounds, navigation, dt, followingRoute, rigs);
			continue;
		}
		const cycleDt = targetingDt(state, enemy, dt, true);
		const mech = isEnemyMech(enemy);
		const mounts = enemyMounts(enemy);
		const reactor = enemyReactor(enemy);
		coolReactor(reactor, mech ? stats.cooling * coolingFactor(enemy, reactor.overheated) : stats.cooling, dt);
		for (const mount of enemy.loadout ?? []) { mount.firing = false; mount.cooldown = Math.max(0, mount.cooldown - cycleDt); }
		if (mech) {
			if (reactor.overheated) { shutDownEnemy(enemy, mounts); continue; }
			enemy.hullAngle ??= enemy.angle;
			enemy.angle = turnTorso(enemy.hullAngle, enemy.angle, enemy.angle, 0);
		}
		if (enemy.kind === 'artillery') {
			if (!batteryReady(mission, enemy, state.time)) { delete enemy.artilleryAim; continue; }
			operateEmplacement(state, enemy, closestRig(p, squadmates, enemy), mounts[0], dt, cycleDt);
			continue;
		}
		const speed = stats.speed * enemyWeight(enemy).modifier * enemyRigSpeedMultiplier(enemy);
		if (mission && !relay && !enemy.engaged) {
			delete enemy.track;
			continue;
		}
		if (enemy.attack) {
			delete enemy.track;
			enemy.attack.remaining -= enemy.attack.phase === 'committed' ? dt : cycleDt;
			if (enemy.attack.remaining <= 0) {
				if (enemy.attack.phase === 'committed') { enemy.attack.phase = 'recovery'; enemy.attack.remaining = enemy.commander ? 4.2 : 3.2; }
				else { delete enemy.attack; enemy.cooldown = enemy.commander ? getEnemyDefense(state, enemy).enraged ? 1.2 : 2.2 : stats.reload; }
			}
			continue;
		}
		const blockers = mech ? rigs : undefined;
		const navigable = enemy.kind === 'helicopter' || enemy.kind === 'vtol' ? flightTerrain(terrain, enemy.kind) : navigation;
		if (!followingRoute && !enemy.stationary && !mounts.some(usableMount)) {
			delete enemy.track;
			// Local disengagement keeps dry units inside the map and targetable.
			const bearing = Math.atan2(enemy.y - target.y, enemy.x - target.x);
			const away = navigable ? travelHeading(navigable, enemy, {
				x: clamp(enemy.x + Math.cos(bearing) * stats.range, 35, bounds.width - 35),
				y: clamp(enemy.y + Math.sin(bearing) * stats.range, 35, bounds.height - 35),
			}, ENEMY_RADIUS) : bearing;
			const turnRate = enemy.kind === 'tank' ? 0.5 : enemy.kind === 'siege' ? 0.65 : 2;
			const heading = steerEnemyHull(enemy, away, turnRate, dt);
			moveBody(enemy, Math.cos(heading) * speed * dt, Math.sin(heading) * speed * dt, bounds, navigable, ENEMY_RADIUS, blockers);
			if (mech) enemy.angle = turnTorso(heading, enemy.angle, enemy.angle, 0);
			continue;
		}
		const targetAngle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
		const turnRate = enemy.kind === 'tank' ? 0.9 : enemy.kind === 'siege' ? 0.65 : undefined;
		if (enemy.kind === 'tank') enemy.hullAngle ??= enemy.angle;
		const range = enemy.commander ? 690 : stats.range;
		const separation = distance(enemy, target);
		const contact = contacts.find(function (candidate) { return candidate.body === target; });
		const blocked = Boolean(terrain && contact && terrainShotFraction(terrain, enemyVolume(enemy, terrain), contact.volume) !== undefined);
		const seekSight = blocked && !enemy.stationary && !reactor.overheated;
		if (!followingRoute && (enemy.kind === 'helicopter' || enemy.kind === 'vtol')) {
			// Aircraft retain a standoff distance while moving across the firing
			// line. Their gun/pods track independently of the flight heading.
			const radial = clamp((separation - range) / 160, -1, 1);
			const lateral = enemy.kind === 'helicopter' ? (enemy.id % 2 === 0 ? 0.7 : -0.7) : Math.sin(state.time * 0.65 + enemy.id) * 0.85;
			const vx = Math.cos(targetAngle) * radial - Math.sin(targetAngle) * lateral;
			const vy = Math.sin(targetAngle) * radial + Math.cos(targetAngle) * lateral;
			const magnitude = Math.max(1, Math.hypot(vx, vy));
			let dx = vx / magnitude * dt * speed;
			let dy = vy / magnitude * dt * speed;
			if (navigable && (dx || dy)) {
				const bearing = travelHeading(navigable, enemy, { x: enemy.x + vx * 220, y: enemy.y + vy * 220 }, ENEMY_RADIUS);
				const travel = Math.hypot(dx, dy);
				dx = Math.cos(bearing) * travel; dy = Math.sin(bearing) * travel;
			}
			moveBody(enemy, dx, dy, bounds, navigable, ENEMY_RADIUS);
			if (Math.hypot(vx, vy) > 0.05) {
				const bearing = navigable && dt > 0 ? Math.atan2(dy, dx) : Math.atan2(vy, vx);
				steerEnemyHull(enemy, bearing, 2, dt);
			}
		} else if (tactic) {
			// An in-range firing position behind a wall must keep advancing until
			// the unit can see its target. It can then resume the squad's tactics.
			const destination = seekSight ? target : tactic.destination;
			const at = navigable ? terrainWaypoint(navigable, enemy, destination, ENEMY_RADIUS) : destination;
			const travel = distance(enemy, at);
			const heading = enemy.hullAngle ?? enemy.angle;
			const moving = (seekSight || tactic.phase !== 'engage') && travel > 0 && distance(enemy, destination) > 12;
			const bearing = moving && (seekSight || tactic.phase === 'advance') ? Math.atan2(at.y - enemy.y, at.x - enemy.x) : targetAngle;
			enemy.hullAngle = heading + clamp(angleDelta(heading, bearing), -dt * 2, dt * 2);
			if (moving) {
				const amount = Math.min(dt * speed, travel) / travel;
				moveBody(enemy, (at.x - enemy.x) * amount, (at.y - enemy.y) * amount, bounds, navigable, ENEMY_RADIUS, blockers);
			}
		} else if (!followingRoute && (enemy.kind === 'tank' || !enemy.stationary) && (separation > range || seekSight)) {
			const heading = enemy.hullAngle ?? enemy.angle;
			const bearing = navigable ? travelHeading(navigable, enemy, target, ENEMY_RADIUS) : targetAngle;
			const maxTurn = dt * (enemy.kind === 'tank' ? 0.5 : turnRate ?? 2);
			enemy.hullAngle = heading + clamp(angleDelta(heading, bearing), -maxTurn, maxTurn);
			moveBody(enemy, Math.cos(enemy.hullAngle) * dt * speed, Math.sin(enemy.hullAngle) * dt * speed, bounds, navigable, ENEMY_RADIUS, blockers);
		}
		const aim = crewAim(enemy, enemy, contact, !blocked, dt);
		const artillery = enemy.kind === 'siege' || enemy.commander ? mounts.find(function (mount) {
			return usableMount(mount) && mount.cooldown <= 0 && getEnemyHardpoints(enemy.kind, enemy.commander)[mount.slot ?? 0]?.id === 'dorsal-artillery';
		}) : undefined;
		const heading = artillery ? Math.atan2(target.y - enemy.y, target.x - enemy.x) : aim.heading;
		if (mech) {
			const torsoRate = enemy.kind === 'scout' ? getFrame('kestrel').turretRate : enemy.kind === 'siege' ? 0.325 : getFrame('warden').turretRate;
			enemy.angle = turnTorso(enemy.hullAngle ?? enemy.angle, enemy.angle, heading, cycleDt * torsoRate);
		} else enemy.angle = turnRate === undefined ? heading : enemy.angle + clamp(angleDelta(enemy.angle, heading), -cycleDt * turnRate, cycleDt * turnRate);
		for (const mount of mounts) {
			const volley = mount.rocketVolley;
			if (!volley) continue;
			if (!aim.acquired || !enemyCanFire(enemy, target)) { delete mount.rocketVolley; continue; }
			volley.nextIn -= cycleDt;
			while (volley.remaining > 0 && volley.nextIn <= 1e-9) {
				if (!launchEnemy(state, enemy, mount, target, stats.damage * difficulty.enemyDamage)) { volley.remaining = 0; break; }
				volley.remaining--; volley.nextIn += volleySpacing(getWeapon(mount.weapon));
			}
			if (volley.remaining === 0) delete mount.rocketVolley;
		}
		enemy.cooldown -= cycleDt;
		if ((aim.acquired || artillery) && enemyCanFire(enemy, target) && !reactor.overheated && enemy.cooldown <= 1e-9 && distance(enemy, target) < range + ENEMY_FIRING_MARGIN && Math.abs(angleDelta(enemy.angle, Math.atan2(target.y - enemy.y, target.x - enemy.x))) < 0.3) {
			let fired = artillery;
			if (artillery) commitBarrage(state, enemy, target, artillery);
			else {
				const ready = mounts.filter(function (mount) { return usableMount(mount) && mount.cooldown <= 0 && !mount.rocketVolley; });
				const next = enemy.attackSlot ?? 0;
				const mount = Array.from({ length: mounts.length }, function (_unused, offset) { return mounts[(next + offset) % mounts.length]; }).find(function (candidate) { return candidate !== undefined && ready.includes(candidate); });
				if (mount) { fired = mount; fireEnemyMount(state, enemy, mount, target, stats.damage * difficulty.enemyDamage); enemy.attackSlot = mounts.indexOf(mount) + 1; }
			}
			if (mech && reactor.overheated) shutDownEnemy(enemy, mounts);
			enemy.cooldown = stats.reload * (fired ? getWeaponTier(getWeapon(fired.weapon).tier).interval : 1);
		}
	}

};

export const artilleryStep = function (state: CombatStateView, dt: number, tickTime?: number) {
	const strikes = state.strikes;
	const terrain = state.mission?.map.terrain;
	let impacted = false;
	for (const strike of strikes) {
		// The firing tick creates the round and its marker together. Give the
		// player the full flight interval starting from that instant.
		if (tickTime !== undefined && strike.emplacement?.firedAt === tickTime) continue;
		strike.life -= dt;
		if (strike.life > (strike.emplacement ? 1e-9 : 0)) continue;
		strike.life = 0;
		impacted = true;
		const impact = { x: strike.x, y: strike.y, elevation: groundHeight(terrain, strike) };
		const inBlast = function (target: HitVolume, radius: number) {
			if (strike.emplacement) return distance(impact, target) <= strike.radius;
			// Measure the ground burst to the target's footing. Indirect fire
			// can clear a distant ridge, but its blast cannot pass through one.
			const footing = groundHeight(terrain, target);
			return Math.hypot(impact.x - target.x, impact.y - target.y, impact.elevation - footing) < radius
				&& (!terrain?.elevation || (groundContact(terrain, target, impact)?.fraction ?? 1) >= 1 - 1e-8);
		};
		const affected: FeedbackActor[] = [];
		if (!strike.friendly) {
			for (const target of friendlyContacts(state)) {
				if (!contactAlive(target) || !inBlast(target.volume, strike.radius + (target.side === 'relay' ? 30 : 20))) continue;
				const actor = friendlyActor(target);
				if (actor !== undefined) affected.push(actor);
				// Mounted mortars carry a facility modifier. Scripted barrages already deal integrity damage.
				if (strike.emplacement || strike.facilityMultiplier !== undefined) hurtFriendlyWithWeapon(state, target, strike.damage * (target.side === 'relay' ? strike.facilityMultiplier ?? 1 : 1), true);
				else if (target.side === 'relay') hurtRelay(state, strike.damage * .6);
				else hurtFriendlyIntegrity(state, target, strike.damage, true);
			}
			if (strike.emplacement) for (const target of combatTargets(state)) {
				if (target.kind !== 'enemy' || !groundArtilleryTarget(target) || distance(impact, target.body) > strike.radius) continue;
				affected.push(target.id);
				hurtEnemy(state, target.body, strike.damage, impact, false);
			}
		} else {
			const playerFire = strike.squadmateId === undefined;
			let hit = false;
			for (const target of combatTargets(state)) {
				if (!groundArtilleryTarget(target) || !inBlast(targetVolume(target, terrain), strike.radius + target.radius)) continue;
				hit = true;
				if (target.kind === 'enemy') affected.push(target.id);
				hurtTarget(state, target, strike.damage * (target.kind === 'structure' ? strike.facilityMultiplier ?? 1 : 1), strike, playerFire);
			}
			if (hit && playerFire) state.stats.shotsHit++;
		}
		burst(state, impact, strike.radius * 1.7, strike.friendly ? '#ffd08b' : '#ff874d', { feedback: {
			type: 'impact', family: 'artillery', heavy: true, shooter: strike.owner ?? strike.squadmateId ?? (strike.friendly ? 0 : -1), time: state.time, surface: 'ground',
			direction: { x: 0, y: 0, elevation: -1 }, normal: groundNormal(terrain, impact), affected, scuff: true,
		} });
		state.events.push('explosion');
	}
	if (impacted) state.strikes = strikes.filter(function (strike) { return strike.life > 0; });

};

const steerShot = function (shot: Shot, origin: SpatialPoint, target: SpatialPoint, travel: number) {
	const speed = Math.hypot(shot.vx, shot.vy, shot.vElevation ?? 0);
	if (speed === 0) return;
	const current = { x: shot.vx / speed, y: shot.vy / speed, elevation: (shot.vElevation ?? 0) / speed };
	const desired = getFiringDirection(origin, Math.atan2(shot.vy, shot.vx), target);
	const dot = clamp(current.x * desired.x + current.y * desired.y + current.elevation * desired.elevation, -1, 1);
	const loft = shot.missileLoftSeconds;
	const arcPhase = loft ? clamp(((shot.age ?? 0) + travel / 2) / loft, 0, 1) : 1;
	const tracking = arcPhase * arcPhase * (3 - 2 * arcPhase);
	const launchTurnRate = loft ? MISSILE_LAUNCH_PITCH / (.55 * loft) : SHOT_TURN_RATE;
	// Ease into terminal steering instead of changing turn rate at the apex.
	const terminal = Math.max(SHOT_TURN_RATE, launchTurnRate) * (shot.tracking ?? 1);
	const turnRate = launchTurnRate + (terminal - launchTurnRate) * tracking;
	const angle = Math.acos(dot);
	const response = loft ? clamp(spatialDistance(origin, target) / speed * .18, .035, .12) : 0;
	const turn = response ? turnRate * Math.tanh(angle / (turnRate * response)) : turnRate;
	const step = Math.min(angle, travel * turn);
	let tangent = { x: desired.x - dot * current.x, y: desired.y - dot * current.y, elevation: desired.elevation - dot * current.elevation };
	let length = Math.hypot(tangent.x, tangent.y, tangent.elevation);
	if (length < 0.000001) {
		// Opposite headings need a deterministic turn plane rather than a zero blend.
		tangent = Math.hypot(current.x, current.y) > 0.000001 ? { x: -current.y, y: current.x, elevation: 0 } : { x: 1, y: 0, elevation: 0 };
		length = Math.hypot(tangent.x, tangent.y, tangent.elevation);
	}
	const forwardWeight = Math.cos(step); const turnWeight = Math.sin(step) / length;
	shot.vx = (current.x * forwardWeight + tangent.x * turnWeight) * speed;
	shot.vy = (current.y * forwardWeight + tangent.y * turnWeight) * speed;
	shot.vElevation = (current.elevation * forwardWeight + tangent.elevation * turnWeight) * speed;
};
const unitDirection = function (x: number, y: number, elevation: number): SpatialPoint {
	const length = Math.hypot(x, y, elevation);
	return length > 0 ? { x: x / length, y: y / length, elevation: elevation / length } : { x: 0, y: 0, elevation: 1 };
};
const volumeNormal = function (volume: HitVolume, point: SpatialPoint): SpatialPoint {
	return unitDirection((point.x - volume.x) / volume.radius ** 2, (point.y - volume.y) / volume.radius ** 2, (point.elevation - volume.elevation) / volume.halfHeight ** 2);
};
interface ImpactContact {
	surface: ImpactSurface;
	normal: SpatialPoint;
	target?: FeedbackActor | undefined;
	affected?: readonly FeedbackActor[] | undefined;
	scuff?: boolean;
}
const projectileImpact = function (state: CombatStateView, shot: Shot, family: FeedbackFamily | undefined, point: SpatialPoint, size: number, color: string, { surface, normal, target, affected, scuff }: ImpactContact) {
	const feedback: WeaponCue | undefined = family ? {
		type: 'impact', family, heavy: Boolean(shot.splash), shooter: shot.owner ?? shot.squadmateId ?? (shot.kind === 'enemy' ? -1 : 0), time: state.time,
		direction: unitDirection(shot.vx, shot.vy, shot.vElevation ?? 0), surface, normal,
		...(target === undefined ? {} : { target }), ...(affected?.length ? { affected } : {}), ...(scuff ? { scuff: true } : {}),
	} : undefined;
	const weapon = shot.weapon && getWeapon(shot.weapon);
	burst(state, point, size, weapon?.modelId === 'plasma-cannon' || weapon?.kind === 'pulse-laser' ? weapon.color : color, { ...(weapon ? { modelId: weapon.modelId } : {}), ...(feedback ? { feedback } : {}) }); state.events.push('impact');
};
type ShotTarget = FriendlyContact | ProjectileContact;
const projectileHits = function (path: Segment3D, targets: readonly CastTarget3D<ShotTarget>[], shot: Shot, surfaceHit: number) {
	// A tick usually covers only a few metres. Reject distant contacts before
	// doing the exact 3D intersection, without excluding grazing shots.
	const { from, to } = path;
	const left = Math.min(from.x, to.x), right = Math.max(from.x, to.x);
	const top = Math.min(from.y, to.y), bottom = Math.max(from.y, to.y);
	const filter = function (target: ShotTarget) {
		const { x, y, radius } = target.volume;
		return x + radius >= left && x - radius <= right && y + radius >= top && y - radius <= bottom
			&& contactAlive(target) && (shot.kind === 'enemy' || !shot.hitIds?.includes(target.id));
	};
	// Basic enemy rounds keep formation order on ties. Mounted weapons use target IDs.
	const options = {
		filter, tieTolerance: hitFractionTolerance,
		compare: function (a: ShotTarget, b: ShotTarget) { return shot.kind === 'enemy' ? 0 : a.id - b.id; },
	};
	// Ties can put a covered hull ahead of an exposed one in the same group.
	if (Number.isFinite(surfaceHit) || shot.hitIds && shot.kind !== 'enemy') return allHits3D(path, targets, options);
	const first = firstHit3D(path, targets, options);
	return first ? [first] : [];
};
export const projectilesStep = function (state: CombatStateView, dt: number) {
	const shots = state.shots;
	if (!shots.length) return;
	const terrain = state.mission?.map.terrain;
	const friendlies = shots.some(function (shot) { return shot.kind === 'enemy' || shot.owner !== undefined; }) ? friendlyContacts(state) : [];
	// Targets stay in place during this step, but an earlier shot may have killed one.
	const hostiles = shots.some(function (shot) { return shot.kind !== 'enemy' && shot.owner === undefined; })
		? projectileContacts(combatTargets(state), terrain) : [];
	const friendlyVolumes = volumeTargets(friendlies);
	const hostileVolumes = volumeTargets(hostiles);
	// A tank shell can outlive its shooter. Treat live installations as cover,
	// never damageable targets for the garrison's own fire.
	const sites = state.mission?.raidTargets;
	const raidCover = sites && shots.some(function (shot) { return shot.ownerKind === 'tank'; })
		? volumeTargets(sites.map(function (body) { return { body, volume: facilityVolume(body, FACILITY_RADIUS, terrain) }; })) : undefined;
	let expired = false;
	for (const shot of shots) {
		const catalog = shot.owner !== undefined && shot.kind !== 'enemy';
		const family = feedbackFamily(shot.kind === 'enemy' && shot.weapon ? getWeapon(shot.weapon).kind : shot.kind);
		const travel = Math.min(dt, Math.max(0, shot.life)); shot.life -= dt;
		const origin = { x: shot.x, y: shot.y, elevation: shot.elevation ?? groundHeight(terrain, shot) + 42 };
		if (shot.kind === 'enemy' && shot.enemyTarget) {
			const aim = shot.enemyTarget;
			const target = friendlies.find(function (contact) {
				if (typeof aim === 'string') return contact.side === aim;
				return 'haulerId' in aim ? contact.id === aim.haulerId : contact.side === 'squadmate' && contact.mate.pilotId === aim.squadmateId;
			});
			if (target && contactAlive(target)) steerShot(shot, origin, target.volume, travel);
		}
		if (shot.kind === 'missile') {
			if (catalog) {
				const target = friendlies.find(function (contact) { return contact.id === shot.target && contactAlive(contact); });
				if (target) steerShot(shot, origin, target.volume, travel);
			} else {
				const contact = hostiles.find(function (target) { return target.id === shot.target && contactAlive(target); });
				if (contact) steerShot(shot, origin, contact.volume, travel);
			}
		}
		const incoming = { x: -shot.vx, y: -shot.vy, elevation: -(shot.vElevation ?? 0) };
		shot.x += shot.vx * travel; shot.y += shot.vy * travel; shot.elevation = origin.elevation + (shot.vElevation ?? 0) * travel;
		const end = { x: shot.x, y: shot.y, elevation: shot.elevation };
		let stopFraction: number | undefined;
		const ground = groundContact(terrain, origin, end);
		const groundHit = ground?.fraction ?? Infinity;
		const cover = terrain ? terrainShotContact(terrain, origin, end) : undefined;
		const path = hitSegment(origin, end);
		const site = raidCover && shot.ownerKind === 'tank' ? firstHit3D(path, raidCover, {
			filter: function (target) { return target.body.hp > 0; },
		}) : undefined;
		const coverHit = Math.min(cover?.fraction ?? Infinity, site?.fraction ?? Infinity);
		const surfaceHit = Math.min(groundHit, coverHit);
		const targets = shot.kind === 'enemy' || catalog ? friendlyVolumes : hostileVolumes;
		for (const { id: target, fraction, point } of projectileHits(path, targets, shot, surfaceHit)) {
			// Cover wins ties. A hull can still take a direct hit at ground level.
			if (fraction > groundHit + hitFractionTolerance || fraction >= coverHit - hitFractionTolerance) continue;
			const impact = hitPoint(point);
			const normal = volumeNormal(target.volume, impact);
			if ('side' in target) {
				const actor = friendlyActor(target);
				if (shot.kind === 'enemy') {
					hurtFriendlyIntegrity(state, target, shot.damage * (target.side === 'relay' ? .65 : 1), family !== undefined, incoming);
					stopFraction = fraction;
					projectileImpact(state, shot, family, impact, 30, shot.acid ? ACID_COLOR : '#ff985d', { surface: target.side === 'relay' ? 'concrete' : 'armor', target: actor, normal });
					break;
				}
				hurtFriendlyWithWeapon(state, target, shot.damage, family !== undefined, incoming, shot.called);
				const affected = shot.splash ? splashFriendly(state, friendlies, impact, shot, target.id) : undefined;
				projectileImpact(state, shot, family, impact, shot.splash ?? 30, '#ff985d', { surface: actor === undefined ? 'concrete' : 'armor', normal, target: actor, affected });
			} else {
				const playerFire = shot.squadmateId === undefined;
				// Ballistic armor facing comes from actual hull contact, independent of tick length.
				hurtTarget(state, target, shot.damage, shot.kind === 'bullet' || shot.kind === 'cannon' ? impact : origin, playerFire, incoming, shot.called);
				if (playerFire && !shot.hitIds?.length) state.stats.shotsHit++;
				const affected = shot.splash ? splashDamage(state, hostiles, impact, shot, target.id) : undefined;
				const armor = target.kind === 'enemy';
				projectileImpact(state, shot, family, impact, shot.splash ?? (shot.kind === 'ppc' ? 55 : shot.kind === 'cannon' ? 45 : 20), shot.kind === 'ppc' ? '#b1a0ff' : '#ffd28b',
					{ surface: armor ? 'armor' : 'concrete', normal, target: armor ? target.id : undefined, affected });
				if (playerFire && shot.kind === 'ppc' && (!shot.weapon || getWeapon(shot.weapon).size === 'medium')) state.shake = Math.max(state.shake, 2);
			}
			if (!shot.hitIds) { stopFraction = fraction; break; }
			shot.hitIds.push(target.id);
		}
		if (Number.isFinite(surfaceHit) && stopFraction === undefined) {
			const impact = pointAlong(origin, end, surfaceHit); stopFraction = surfaceHit;
			const affected = shot.splash && shot.kind !== 'enemy' ? (catalog ? splashFriendly(state, friendlies, impact, shot) : splashDamage(state, hostiles, impact, shot)) : undefined;
			const obstacle = cover?.fraction === surfaceHit ? cover : undefined;
			const installation = site?.fraction === surfaceHit ? site.id.volume : undefined;
			const kind = obstacle?.obstacle.kind;
			const surface = installation || kind && fieldStructureKinds.has(kind) ? 'concrete' : kind === 'tree' ? 'wood' : 'ground';
			projectileImpact(state, shot, family, impact, shot.splash ?? 18, shot.acid ? ACID_COLOR : '#ffb477', { surface,
				normal: installation ? volumeNormal(installation, impact) : obstacle?.normal ?? ground?.normal ?? { x: 0, y: 0, elevation: 1 }, affected, scuff: surface !== 'wood' });
		}
		shot.age = (shot.age ?? 0) + travel * (stopFraction ?? 1);
		if (stopFraction !== undefined) { shot.life = 0; Object.assign(shot, pointAlong(origin, end, stopFraction)); }
		if (shot.life <= 0) expired = true;
	}
	if (expired) state.shots = shots.filter(function (shot) { return shot.life > 0; });
};
const splashFriendly = function (state: CombatStateView, contacts: readonly FriendlyContact[], impact: SpatialPoint, shot: Shot, directId?: number) {
	const terrain = state.mission?.map.terrain;
	const affected: FeedbackActor[] = [];
	for (const contact of contacts) {
		const radius = (shot.splash ?? 0) + (contact.side === 'relay' ? contact.volume.radius : 0);
		if (contact.id === directId || spatialDistance(contact.volume, impact) >= radius) continue;
		if (terrain && (terrainShotFraction(terrain, contact.volume, impact) ?? 1) < 1 - 1e-8) continue;
		const actor = friendlyActor(contact);
		if (actor !== undefined && contactAlive(contact)) affected.push(actor);
		hurtFriendlyWithWeapon(state, contact, shot.damage * 0.6, true);
	}
	return affected;
};
const splashDamage = function (state: CombatStateView, contacts: readonly ProjectileContact[], impact: SpatialPoint, shot: Shot, directId?: number) {
	const terrain = state.mission?.map.terrain;
	const affected: FeedbackActor[] = [];
	for (const nearby of contacts) {
		const { volume } = nearby;
		if (nearby.id === directId || nearby.body.hp <= 0 || spatialDistance(volume, impact) >= (shot.splash ?? 0) + (nearby.kind === 'structure' ? nearby.radius : 0)) continue;
		// Trace toward the blast so its own wall face is the permitted endpoint.
		if (terrain && (terrainShotFraction(terrain, volume, impact) ?? 1) < 1 - 1e-8) continue;
		if (nearby.kind === 'enemy') affected.push(nearby.id);
		hurtTarget(state, nearby, shot.damage * 0.6, impact, shot.squadmateId === undefined);
	}
	return affected;
};

export const deathsStep = function (state: CombatStateView, leaveWreck: (wreck: Wreck, enemy: Unit) => void = function (wreck) { state.wrecks.push(wreck); }) {
	let defeated = false;
	for (const enemy of state.enemies) if (enemy.hp <= 0) {
		defeated = true;
		if (state.mission?.meridian) meridianKill(state.mission, enemy.id, state.time);
		state.kills++; state.stats.killScore += enemy.commander ? 1800 : ENEMY_STATS[enemy.kind].score;
		if (enemy.commander) state.stats.commanderDestroyed = true;
		const wreck: Wreck = { x: enemy.x, y: enemy.y, angle: enemy.angle, kind: enemy.kind };
		if (enemy.brood) {
			burst(state, enemyVolume(enemy, state.mission?.map.terrain), enemy.heavy ? 96 : 43, ACID_COLOR);
			state.events.push('impact');
			leaveWreck({ ...wreck, brood: { kind: enemy.brood, defeatedAt: state.time } }, enemy);
			continue;
		}
		const height = ENEMY_STATS[enemy.kind].elevation;
		burst(state, { ...enemy, elevation: groundHeight(state.mission?.map.terrain, enemy) + (height === 42 ? 36 : height) }, 65, '#ffab62');
		state.events.push('explosion');
		if (isEnemyMech(enemy)) {
			state.events.push('rig-defeat');
			wreck.rig = {
				defeatedAt: state.time, hullAngle: enemy.hullAngle ?? enemy.angle, commander: Boolean(enemy.commander),
				...(enemy.catalog ? { frame: enemy.catalog.frameId } : {}),
				equippedSlots: (enemy.loadout ?? []).map(function (mount, index) { return mount.slot ?? index; }),
			};
		} else if (isVehicleKind(enemy.kind)) {
			const vehicle: VehicleDefeat = { kind: enemy.kind, defeatedAt: state.time, origin: { x: enemy.x, y: enemy.y },
				hullAngle: enemy.hullAngle ?? enemy.angle, spin: enemy.id % 2 === 0 ? 1 : -1,
				...(enemy.flightBank ? { flightBank: enemy.flightBank } : {}) };
			Object.assign(wreck, vehicleLanding(vehicle, state.mission?.map ?? ARENA, state.mission?.map.terrain), { vehicle });
		}
		leaveWreck(wreck, enemy);
	}
	if (!defeated) return;
	state.enemies = state.enemies.filter(function (enemy) { return enemy.hp > 0; });
	if (state.mission?.warzone) {
		// Unlimited reserves must not retain every wreck.
		const wrecks = state.wrecks;
		if (wrecks.length > 40) {
			// The finite set of gun foundations continues to block ground traffic.
			const retained = wrecks.filter(function (wreck, i) { return i >= wrecks.length - 40 || isFixedEmplacement(wreck.kind); });
			if (retained.length !== wrecks.length) state.wrecks = retained;
		}
	}
};

export const effectsStep = function (state: CombatStateView, dt: number) {
	const effects = state.effects;
	let expired = false;
	for (const effect of effects) {
		effect.life -= dt;
		if (effect.life <= 0) expired = true;
	}
	if (expired) state.effects = effects.filter(function (effect) { return effect.life > 0; });
};

const updateRecoveryFlight = function (state: CombatStateView, mission: MissionRuntime) {
	const flight = mission.reserveFlight;
	if (flight?.status === 'inbound') {
		if (!state.enemies.some(function (enemy) { return enemy.reserveFlight && enemy.hp > 0; })) mission.reserveFlight = { status: 'eliminated' };
		return;
	}
	if (flight?.status !== 'standby') return;
	if (mission.structure?.hp === 0) {
		mission.reserveFlight = { status: 'grounded' };
		return;
	}
	if (mission.stage !== 'extract') return;
	mission.reserveFlight = { status: 'inbound', dispatchedAt: state.time };
	for (const { start, arrival } of recoveryFlightPlan(mission.map, missionPickup(mission))) {
		const enemy = createEnemy(state, { ...start, kind: 'helicopter' });
		enemy.reserveFlight = true;
		enemy.entry = arrival;
		enemy.hullAngle = enemy.angle = Math.atan2(arrival.y - start.y, arrival.x - start.x);
		state.enemies.push(enemy);
		state.spawned++;
	}
};

const openFieldPickup = function (state: CombatStateView, mission: MissionRuntime) {
	// A live transmitter exposes the ship. Commit to the surveyed perimeter
	// pad, including on the frame that completes the copy and sends the alarm.
	if (mission.reserveFlight?.status === 'standby' && mission.structure && mission.structure.hp > 0) return;
	const driveField = groundNavigation(state) ?? { obstacles: [] };
	const landingField = { obstacles: [
		...driveField.obstacles,
		...combatTargets(state).filter(function (target) { return target.kind === 'post' || target.kind === 'enemy' && target.body.kind !== 'helicopter' && target.body.kind !== 'vtol'; })
			.map(function (target) { return landingFootprint(target.body, target.radius); }),
		...missionStructures(mission).map(function ({ body }) { return landingFootprint(body, FACILITY_RADIUS); }),
		...(mission.captureSites ?? []).map(function (site) { return landingFootprint(site, 24); }),
		...state.wrecks.map(function (wreck) { return landingFootprint(wreck, wreck.rig ? 48 : 30); }),
		...(mission.contract.kind === 'defend' ? [landingFootprint(mission.map.objective, 68)] : []),
	] };
	mission.fieldPickup = nearbyFieldPickup(mission.map, state.player, EXTRACTION_RADIUS, driveField, landingField);
};

export const outcomeStep = function (state: CombatStateView, dt: number) {
	const p = state.player;
	const relay = relayPosition(state);
	const mission = state.mission;
	if (p.hp <= 0 || relay && state.relay <= 0) { state.outcome = 'lost'; state.events.push('defeat'); }
	else if (mission) {
		const squadmates = state.squadmates;
		const alliesInZone = function (site: Point, radius: number) {
			return squadmates.some(function (mate) { return mate.hp > 0 && distance(mate, site) <= radius; });
		};
		if (mission.stage === 'active' && mission.captureSites && !huntingFlint(state)) {
			const duration = mission.contract.kind === 'recovery' ? RECOVERY_SECONDS : BEACON_SECONDS;
			for (const site of mission.captureSites) {
				if (site.complete) continue;
				const occupied = distance(p, site) <= CAPTURE_RADIUS || alliesInZone(site, CAPTURE_RADIUS);
				site.holdTime = occupied ? Math.min(duration, site.holdTime + dt) : 0;
				if (site.holdTime >= duration - 1e-9) { site.complete = true; site.holdTime = duration; burst(state, site, 130, '#93e9e1'); }
			}
		}
		if (mission.convoy && mission.map.convoyRoute) {
			const convoy = mission.convoy;
			if (convoy.haulers.filter(function (hauler) { return hauler.hp > 0; }).length < CONVOY_REQUIRED) {
				state.outcome = 'lost'; state.events.push('defeat'); return;
			}
			advanceConvoy(convoy, mission.map.convoyRoute, p, dt);
		}
		const previous = mission.progress;
		if (mission.meridian?.operation === 'deed') {
			if (mission.defenseArrivalRadius === undefined) mission.progress = Math.min(mission.required, mission.progress + dt);
		} else if (!mission.warzone) mission.progress = mission.convoy ? mission.convoy.haulers.filter(function (hauler) { return hauler.delivered; }).length
			: mission.contract.kind === 'raid' ? mission.raidTargets?.filter(function (site) { return site.hp <= 0; }).length ?? 0
			: mission.captureSites ? mission.captureSites.filter(function (site) { return site.complete; }).length
			: mission.contract.kind === 'demolition' ? Number(mission.structure?.hp === 0)
			: mission.contract.kind === 'assassination' ? Number(mission.targetId !== undefined && !state.enemies.some(function (enemy) { return enemy.id === mission.targetId; })) : state.kills;
		if (mission.raidSupport && mission.stage === 'active' && previous !== mission.progress) {
			respondToRaid(state, function (spawn) {
				if (!queueReinforcements(state, [spawn], 5, state.time)) return false;
				state.spawned++;
				return true;
			});
		}
		if (mission.stage === 'active' && mission.acquisitionTime !== undefined) {
			mission.acquisitionTime = Math.max(0, mission.acquisitionTime - dt);
			if (mission.acquisitionTime === 0) { state.outcome = 'lost'; state.events.push('defeat'); return; }
		}
		if (mission.stage === 'active' && mission.progress >= mission.required && (mission.contract.kind !== 'defend' || mission.meridian?.operation === 'deed' || state.spawned === mission.required && state.warnings.length === 0)) {
			if (mission.fieldPickup) openFieldPickup(state, mission);
			if (mission.meridian) meridianPickup(mission.meridian, state.time);
			mission.stage = 'extract'; mission.extractTime = 0;
			burst(state, missionPickup(mission), 180, '#93e9e1'); state.events.push('objective-complete');
		}
		if (mission.reserveFlight) updateRecoveryFlight(state, mission);
		if (mission.stage === 'extract') {
			const pickup = missionPickup(mission);
			const playerAtPickup = distance(p, pickup) <= EXTRACTION_RADIUS;
			const occupied = playerAtPickup || alliesInZone(pickup, EXTRACTION_RADIUS);
			mission.extractTime = occupied ? Math.min(EXTRACTION_SECONDS, mission.extractTime + dt) : 0;
			if (mission.extractTime >= EXTRACTION_SECONDS - 1e-9) {
				mission.extractTime = EXTRACTION_SECONDS;
				if (playerAtPickup) { state.outcome = 'won'; state.events.push('victory'); }
			}
		}
	}
	else if (state.spawned === getWaveDefinition(state.wave).enemies.length && state.enemies.length === 0 && state.warnings.length === 0 && state.strikes.length === 0 && !state.shots.some(function (shot) { return shot.kind === 'enemy'; })) {
		state.intermission += dt;
		if (state.intermission >= 4) {
			if (state.wave === WAVES.length) { state.outcome = 'won'; state.events.push('victory'); }
			else {
				state.wave++; state.spawned = 0; state.spawnIn = 4; state.intermission = 0;
				state.events.push('wave');
			}
		}
	}
};

// Compatibility entry point for deterministic domain callers. The browser runtime
// registers these same responsibilities as separately ordered ECS systems.
export const step = function (state: CombatStateView, input: Controls, dt: number) {
	state.events = [];
	if (state.outcome !== 'playing' || state.phase !== 'combat' || dt <= 0) return;
	dt = Math.min(dt, 0.04);
	coolingStep(state, input, dt);
	movementStep(state, input, dt);
	weaponsStep(state, input, dt);
	squadmatesStep(state, dt);
	spawningStep(state, dt);
	enemiesStep(state, dt);
	updateBattlefieldIntel(state);
	artilleryStep(state, dt, state.time);
	projectilesStep(state, dt);
	deathsStep(state);
	effectsStep(state, dt);
	outcomeStep(state, dt);
};
