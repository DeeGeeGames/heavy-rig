import { contractPayment, maximumSponsorDeduction, repairRepaymentLimit, returnLoaner, validSponsorship, type Sponsorship } from './sponsorship';
import { DOCTRINES } from './doctrine';
import { NON_STATE_FORCES } from './campaign-types';
import { deploymentFee } from './deployment-fees';
import { LOCAL_SHIP_FUNDS, recordShipExpense, shipAccount, recordShipRevenue, withShipAccount, type LocalShipFunds } from './ship-finances';
import { companyRank, FIRST_RIG_TIER, getContractTier, getMissionTier, isMissionTier, MAX_COMPANY_REPUTATION, missionTierPressure, unlockedMissionTier, reputationChange } from './reputation';
import { defenseFieldsTanks } from './missions';
import { ACQUISITION_SECONDS, acquisitionSeconds, isSavedFieldLayout, newFieldLayout } from './mission-layout-policy';
import type { Contract, FactionId, MissionKind, PlanetId } from './campaign-types';
import type { MissionTier } from './reputation';
import { trackedLead } from './mission-leads';
import { missionHistory, MISSION_HISTORY_LIMIT, type MissionRecord } from './mission-history';
import { parseSignals, storyFor, storyOffers, storyUpdate, storyProgress, createMeridianProgress, createOpeningProgress, getChainStatus, isAuthoredContract, MERIDIAN_FREIGHT, parseChainProgress, type ChainProgress } from './contract-chains';
import { parseMeridianRecord, settleMeridian, type MeridianRecord } from './meridian-company';
export { recordMeridianEscape, resolveBlackstepSalvage } from './meridian-company';
import { createUniverse, dayFrontChange, FACTION_IDS, factionValues, isFactionId, getJumpRoute, JUMP_FARE_PER_LEG, tripDays, getPlanet, getSystemIntel, getSystemScores, isPlanetId, missionInfluenceDelta, mixSeed, PLANETS, settleMissionTerritory, type DisruptedReserve, type FrontChange, type TerritoryResult, type UniverseState } from './universe';
import { isArmoredReserveRaid, isStrategicTerms, strategicTerms } from './strategic-impact';
import { MISSION_VARIANTS, quoteBoardVariant } from './mission-variants';
import { isWarzoneKills, warzoneBonus, type WarzoneClaim, type WarzonePayment } from './warzone';
import { isContractRisk, quoteContractRisk } from './contract-risk';
import { factionStanding, isStandingPayPercent, priceAtPercent } from './faction-standing';
export { getPlanet, PLANETS, type PlanetDefinition } from './universe';

import { advanceCalendarDay, beginDeployment, createCompany, deploymentIssue, forecastCalendar, isAssignment, isDeployedSquad, isSortieSquad, MAX_DAY, parseCompany, type CompanyState, type DeployedPilot } from './company';
import { isCompanyEventState, isPendingCompanyEventValid, type CompanyEventState } from './company-events';
import { isPilotRelationships, retiredPilots, type PilotRelationship } from './pilot-relationships';
import { forecastCrew, resolveCrew, type CrewCheck, type CrewForecast, type CrewResolution } from './crew-resolution';
import { getPilot, isCompanyPilotId, isPilotId, MAX_PILOT_WINS, recordPilotWins, SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { carrierCompany, carrierInTransit, isCarrierId, isCarrierTransit, isValidTransitRoute, parseCarriers, updateCarrier, type Carrier, type CarrierId, type CarrierTransit } from './carriers';
import { advanceFleetDays, parseCommandDecisions } from './fleet-day';
import type { CommandDecision } from './autonomous-command';
import { contractPolicyIssue, parseFleetPolicy, type FleetPolicy } from './fleet-policy';
import { fleetOrderIssue, getFleetOrder, parseFleetActivity, parseFleetOrders, RESERVATION_PREP_DAYS, setFleetOrder, type FleetActivity, type FleetOrder } from './fleet-orders';
import { isTransportId, minimumTransportComplement, transportSeats, type OwnedTransport, type TransportId } from './transports';
import { B17_RIG_ID, rigName, type RigBuild, type RigId } from './rigs';

import { advanceInfestation, containmentOffer, isContainment, isInfestation, resolveContainment, signedHunt, type Infestation } from './infestation';
import { parseDirectives, type Directives } from './command-priority';
import { awardDistinctions, isCompanyHistory, type CompanyFirst } from './company-records';
import { charterOffers, isCharter, settleCharter, yardContract, type Charter } from './charter';
import { isCivilRelief, isLifeline, isLocalDispatch, isMeridianPatrol, lifelineContract, meridianPatrol } from './lifeline';
import { advanceFronts, isFrontWar, diplomaticStanding } from './fronts';
import { parsePilotService, recordPilotService, type PilotService } from './pilot-service';
import { settleTerms, termsReward, validContractTerms, validTermsReceipt, type ContractTerms, type TermsReceipt } from './contract-terms';

export interface FactionDefinition {
	insignia: string;
	id: FactionId;
	name: string;
	shortName: string;
	description: string;
	color: string;
}

const factionDefinitions: Readonly<Record<FactionId, FactionDefinition>> = {
	freeholds: { id: 'freeholds', insignia: DOCTRINES.freeholds.insignia, name: 'Frontier Freeholds', shortName: 'FREEHOLDS', description: 'Independent settlements defending water, farmland, and the right to govern themselves.', color: '#92ceb4' },
	combine: { id: 'combine', insignia: DOCTRINES.combine.insignia, name: 'Ferric Combine', shortName: 'COMBINE', description: 'An industrial consortium that treats every mine, transit lane, and garrison as an investment.', color: '#e4ae74' },
	accord: { id: 'accord', insignia: DOCTRINES.accord.insignia, name: 'Signal Accord', shortName: 'ACCORD', description: 'A network of orbital stations protecting communication routes and its own expanding influence.', color: '#a8bce8' },
	directorate: { id: 'directorate', insignia: DOCTRINES.directorate.insignia, name: 'Vanguard Directorate', shortName: 'DIRECTORATE', description: 'Expansionist command state. Its weapons foundries provision combined-arms offensives.', color: '#ed7884' },
	exchange: { id: 'exchange', insignia: DOCTRINES.exchange.insignia, name: 'Drywell Exchange', shortName: 'EXCHANGE', description: 'A league of traders financing convoy protection and proxy forces along its shipping lanes.', color: '#56d5de' },
	covenant: { id: 'covenant', insignia: DOCTRINES.covenant.insignia, name: 'Reactor Covenant', shortName: 'COVENANT', description: 'Fortress communities defending reactor sanctuaries with energy weapons and swift reprisals.', color: '#c691eb' },
};

export const FACTIONS: readonly FactionDefinition[] = Object.values(factionDefinitions);
export const getFaction = function (id: FactionId): FactionDefinition { return factionDefinitions[id]; };

interface FieldLeadPayment {
	pilotId: PilotId;
	fee: number;
}

export interface CampaignResult {
	diplomaticChanges?: Partial<Record<FactionId, number>>;
	sponsorDeduction?: number;
	termsReceipt?: TermsReceipt;
	shipId?: CarrierId;
	transportIds?: readonly TransportId[];
	contract: Contract;
	won: boolean;
	aborted: boolean;
	payout: number;
	warzoneBonus?: WarzonePayment;
	repairRepayment?: number;
	favor: number;
	companyReputation: number;
	day: number;
	territory?: TerritoryResult;
	front?: FrontChange;
	fieldLead?: FieldLeadPayment;
	squad?: readonly DeployedPilot[];
	crew?: Pick<CrewResolution, 'objective' | 'extraction'>;
}

export interface PlannedOperation {
	terms?: ContractTerms | undefined;
	shipId: CarrierId;
	transportIds: readonly TransportId[];
	manualTransportSelection?: true;
	contract: Contract;
	lineup: readonly PilotAssignment[];
	leaderId?: PilotId | undefined;
}

interface CrewSortie {
	terms?: ContractTerms | undefined;
	/** Absent on signed sorties paid to the company under the earlier agreement. */
	payShipAccount?: true;
	shipId?: CarrierId;
	transportIds: readonly TransportId[];
	contract: Contract;
	resolution: CrewResolution;
}

export interface OperationReview {
	operation: PlannedOperation;
	postingAvailable: boolean;
	live: boolean;
	leaderId: PilotId | undefined;
	issues: readonly string[];
	forecast?: CrewForecast;
}

type ContractSlot = Contract | { readonly readyDay: number };
interface SystemContractBoard {
	readonly planetId: PlanetId;
	readonly slots: readonly ContractSlot[];
}

export interface Campaign extends CompanyState {
	peakReputation?: number;
	sponsorship?: Sponsorship | undefined;
	signed?: {
		contract: Contract;
		withdrawn?: true;
		replacementId?: string;
		reservedFrom?: PlanetId;
		reservedUntil?: number;
		/** A locally signed replacement keeps the paid route's fare cap, without starting a new travel hold. */
		replacementFrom?: PlanetId;
	} | undefined;
	infestation?: Infestation;
	directives?: Directives;
	history?: readonly CompanyFirst[];
	previousMissions?: readonly MissionRecord[];
	charter?: Charter;
	yardDelivery?: { rig: boolean; pod: boolean };
	pilotService?: readonly PilotService[];
	liveTerms?: ContractTerms | undefined;
	readonly [LOCAL_SHIP_FUNDS]?: LocalShipFunds;
	factionPolicy?: FleetPolicy;
	commandDecisions?: readonly CommandDecision[];
	fleetOrders?: Partial<Record<CarrierId, FleetOrder>>;
	lastFleetActivity?: readonly FleetActivity[];
	carriers?: readonly Carrier[];
	transit?: CarrierTransit;
	leadWins?: Partial<Record<PilotId, number>>;
	version: 9;
	introComplete: boolean;
	mode?: 'campaign' | 'career';
	story?: ChainProgress;
	signals?: readonly ChainProgress[];
	trackedLead?: string | undefined;
	meridian?: MeridianRecord;
	companyName?: string;
	universe: UniverseState;
	seed: number;
	planetId: PlanetId;
	day: number;
	boardRevision: number;
	contractBoards: readonly SystemContractBoard[];
	credits: number;
	upkeepOwed?: number;
	repairDebt?: number;
	launchCredit?: number;
	companyReputation: number;
	completed: number;
	failed: number;
	reputation: Record<FactionId, number>;
	boardReputation: Record<FactionId, number>;
	active: Contract | undefined;
	liveTransportIds?: readonly TransportId[] | undefined;
	lastResult: CampaignResult | undefined;
	operations?: readonly PlannedOperation[] | undefined;
	committedCrew?: readonly CrewSortie[] | undefined;
	lastOperationDay?: readonly CampaignResult[] | undefined;
	preferredLineup?: readonly PilotAssignment[];
	pilotWins?: Partial<Record<PilotId, number>>;
	events?: CompanyEventState;
	relationships?: readonly PilotRelationship[];
}

const CAMPAIGN_VERSION = 9;
// The last single-slot save. Current companies live exclusively in their mode slots.
export const CAMPAIGN_STORAGE_KEY = 'heavy-rig:campaign:v8';
const postingPrefix = 'mission:';
const stockedPrefix = `${postingPrefix}stock:`;
const MIN_REFILL_DAYS = 4;
const MAX_REFILL_DAYS = 6;
// Save format bounds are independent of balance tuning for new postings.
const MAX_SAVED_BOARD_SLOTS = 3;
const MAX_SAVED_REFILL_DAYS = 365;
const postingKey = function (id: string): string { return id.startsWith(postingPrefix) ? id.slice(postingPrefix.length) : id; };
export const MISSION_KINDS: readonly MissionKind[] = ['defend', 'demolition', 'assassination', 'clearance', 'raid', 'recovery', 'acquisition', 'escort'];
const MAX_COUNT = 1_000_000;
// At most one operation per slot, plus outbreak and commander assignments.
const MAX_FLEET_OPERATIONS = PLANETS.length * (MAX_SAVED_BOARD_SLOTS + 1) + 1;
export const MAX_CREDITS = 1_000_000_000_000;
export const STARTING_CREDITS = 750;
export const fieldLeadFee = function (contract: Contract): number { return Math.round(contract.reward / 4); };
const isInteger = function (value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
};
const object = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
const isMissionKind = function (value: unknown): value is MissionKind { return value === 'defend' || value === 'demolition' || value === 'assassination' || value === 'clearance' || value === 'raid' || value === 'recovery' || value === 'acquisition' || value === 'escort'; };
export const boundedReputation = function (value: number) { return Math.max(-100, Math.min(100, value)); };
const freshSeed = function () {
	try { return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1; } catch { return Date.now() >>> 0; }
};

export const createCampaign = function (seed?: number, mode?: Campaign['mode']): Campaign {
	return enableContractBoards({
		...createCompany(), version: CAMPAIGN_VERSION, contractBoards: [], introComplete: false, universe: createUniverse(), seed: isInteger(seed, 0, 0xffffffff) ? seed : freshSeed(), planetId: 'meridian', day: 1, boardRevision: 0,
		credits: STARTING_CREDITS, companyReputation: 0, completed: 0, failed: 0, reputation: factionValues(), boardReputation: factionValues(), active: undefined, lastResult: undefined,
		...(mode ? { mode, introComplete: mode === 'career' } : {}),
		...(mode === 'campaign' ? { story: createOpeningProgress() } : {}),
	});
};

export const createMeridianCampaign = function (seed?: number): Campaign {
	return { ...createCampaign(seed, 'campaign'), story: createMeridianProgress() };
};

export const CONTRACT_COPY: Readonly<Record<MissionKind, Readonly<{ title: string; briefing: string; reward: number }>>> = {
	escort: { title: 'Run the freight column', briefing: 'Rendezvous at dispatch to release three haulers. They will follow the surveyed freight road independently. Protect at least two all the way to the landing yard, then reach pickup.', reward: 1800 },
	defend: { title: 'Hold the signal', briefing: 'Defend the contracted uplink through the hostile assault. Keep its integrity above zero, then rendezvous with your dropship.', reward: 1200 },
	demolition: { title: 'Break the supply line', briefing: 'Locate and destroy the marked processing facility. Its garrison is expendable; the facility is the objective. Reach extraction after demolition.', reward: 1400 },
	assassination: { title: 'Cut the command link', briefing: 'Find and destroy the designated command frame. Supporting forces are optional targets. Leave the surface through the extraction zone.', reward: 1700 },
	raid: { title: 'Sever the supply network', briefing: 'Destroy three marked supply installations in any order. Their defenders are optional. Return to extraction after all three are destroyed.', reward: 1700 },
	recovery: { title: 'Recover the black box', briefing: 'Reach the marked cache and stay inside its zone for five uninterrupted seconds to recover the data. Fighting the guards is optional. Extract with the recovered data.', reward: 1500 },
	acquisition: { title: 'Mark the strike corridor', briefing: `Activate three targeting beacons within ${ACQUISITION_SECONDS / 60} minutes. Stay in each zone for three uninterrupted seconds; activated beacons remain active. Then return to extraction. Fighting defenders is optional.`, reward: 1900 },
	clearance: { title: 'Sweep the basin', briefing: 'Clear all three occupied sites of patrols and any fixed guns, then return to the extraction zone.', reward: 1600 },
};
const spreadBriefings: Readonly<Record<Exclude<MissionKind, 'defend'>, string>> = {
	escort: CONTRACT_COPY.escort.briefing,
	demolition: 'Destroy the marked processing facility and reach pickup. Outposts guard the approaches. Fighting their garrisons is optional.',
	assassination: 'Hunt the designated command frame and reach pickup. The outlying garrisons guard the routes into the sector. You can bypass them.',
	raid: 'Destroy four marked targets across three bases in any order. Hit the tank farm and its pump yard, the freight depot and the transfer station. Each base has a local garrison. Surviving defenders are optional. Reach pickup after all four targets are down.',
	recovery: 'Carry the data from the marked cache to pickup. Hold the cache zone for five uninterrupted seconds. The outposts along the approaches are optional.',
	acquisition: `Activate five widely separated beacons in any order within ${acquisitionSeconds({ fieldLayout: 'spread-sites' }) / 60} minutes. Hold each zone for three uninterrupted seconds. The deadline stops once all five are active. Bypass or engage the garrisons and reach pickup.`,
	clearance: 'Sweep five separated garrisons in any order. Eliminate every patrol and fixed gun, then reach pickup.',
};
export const contractCopy = function (kind: MissionKind, tier: MissionTier,
	layout: Pick<Contract, 'fieldLayout'> = { fieldLayout: newFieldLayout(kind) }): Readonly<{ title: string; briefing: string; reward: number }> {
	const copy = CONTRACT_COPY[kind];
	const briefing = layout.fieldLayout === 'spread-sites' && kind !== 'defend' ? spreadBriefings[kind] : copy.briefing;
	return { ...copy, reward: kind === 'defend' && tier >= 6 ? Math.round(copy.reward * 1.2) : copy.reward, briefing: kind === 'assassination'
		? briefing.replace('command frame', tier < FIRST_RIG_TIER ? 'command vehicle' : 'command rig') : briefing };
};

const reserveMatches = function (reserve: DisruptedReserve, contract: Contract): boolean {
	return reserve.planetId === contract.planetId && reserve.factionId === contract.opponent;
};
const rateContract = function (contract: Contract, disrupted: boolean): Contract {
	const rated = { ...contract, strategy: strategicTerms(contract, disrupted) };
	if (isArmoredReserveRaid(rated)) return { ...rated, title: 'Raid the armored reserve depots' };
	return disrupted && defenseFieldsTanks(contract) ? { ...rated, delayedTanks: true } : rated;
};
const hasDisruptedReserve = function (campaign: Campaign, contract: Contract): boolean {
	const claimed = campaign.active?.delayedTanks ? campaign.active : undefined;
	return Boolean(campaign.universe.disruptedReserves?.some(function (reserve) { return reserveMatches(reserve, contract); })
		|| claimed?.planetId === contract.planetId && claimed.opponent === contract.opponent);
};
const stockedId = function (seed: number, planetId: PlanetId, day: number, slot: number): string {
	return `${stockedPrefix}${seed}:${planetId}:${day}:${slot}`;
};
const boardSeedFor = function (seed: number, planetId: PlanetId): number {
	return mixSeed(seed, PLANETS.findIndex(function (world) { return world.id === planetId; }) + 1);
};
const boardCapacity = function (seed: number, planetId: PlanetId): number {
	const density = boardSeedFor(seed, planetId) % 5;
	return planetId === 'meridian' ? 2 : density === 0 ? 1 : density === 4 ? 3 : 2;
};
// Retain the existing commerce bands. Access groups adjacent price bands
// into five relationships so the same rule drives every view of a posting.
export const employerTier = function (campaign: Campaign, employer: FactionId): number {
	const standing = campaign.reputation[employer];
	if (standing < -59) return 0;
	const adjustment = standing >= 60 ? 2 : standing >= 20 ? 1 : standing < -19 ? -1 : 0;
	return Math.max(1, Math.min(10, unlockedMissionTier(campaign).tier + adjustment));
};
export const eligibilityIssue = function (campaign: Campaign, contract: Contract): string | undefined {
	if (campaign.signed?.contract.id === contract.id) return campaign.signed.withdrawn ? 'Employer withdrew this assignment.' : undefined;
	if (contract.expiresDay !== undefined && campaign.day >= contract.expiresDay) return 'Posting expired.';
	if (isCivilRelief(contract)) return;
	if (contract.reconciliation) return campaign.reputation[contract.employer] < -59 ? undefined : 'Standing restored.';
	if (isAuthoredContract(contract) || isCharter(contract)) {
		return campaign.reputation[contract.employer] < contract.requiredReputation ? 'Employer standing too low.' : undefined;
	}
	const tier = employerTier(campaign, contract.employer);
	if (!tier) return 'Hostile employer · seek reconciliation.';
	if (contract.tier > tier) return `Tier ${contract.tier} locked · rank and ${factionStanding(campaign.reputation[contract.employer]).label.toLowerCase()} standing allow Tier ${tier}.`;
	return;
};
export const meetsContractTerms = function (campaign: Campaign, contract: Contract): boolean {
	return !eligibilityIssue(campaign, contract);
};

const stillRelevant = function (contract: Contract, intel: ReturnType<typeof getSystemIntel>): boolean {
	if (!contract.postedUnder) return true;
	if (contract.postedUnder !== intel.owner) return false;
	return contract.nonState ? !intel.conflict : intel.conflict && intel.participants.includes(contract.employer) && intel.participants.includes(contract.opponent);
};
const rollPosting = function (campaign: Campaign, planetId: PlanetId, intel: ReturnType<typeof getSystemIntel>, index: number, taken: Set<MissionKind>, since: number): Contract {
	const planet = getPlanet(planetId);
	// Each slot publishes on its own cadence. An unvisited port can answer a
	// map query in constant time even a century into a campaign. A refill or
	// political replacement on a stored board starts a fresh, full term today.
	const board = boardSeedFor(campaign.seed, planetId);
	const publicationSeed = function (day: number) { return mixSeed(mixSeed(board, day), index + 1); };
	const cadence = mixSeed(publicationSeed(1), 4);
	const term = intel.conflict ? 5 + cadence % 6 : 15 + cadence % 16;
	const posted = campaign.day - (campaign.day - since) % term;
	const seed = publicationSeed(posted);
	const pick = function <T>(values: readonly T[], salt: number) { return values[mixSeed(seed, salt) % values.length]; };
	const rival = intel.participants[1];
	const employer = rival && (index === 1 || index > 1 && seed % 2 === 0) ? rival : intel.owner;
	const opponent = employer === intel.owner ? rival ?? employer : intel.owner;
	const opening = posted === 1 && planetId === 'meridian';
	const tier = opening ? 1 : index === 0 ? intel.tiers[0] ?? 1 : pick(intel.tiers, 1) ?? 1;
	const nonState = rival ? undefined : intel.intensity < 10 ? NON_STATE_FORCES[seed % 2]
		: intel.intensity < 20 ? NON_STATE_FORCES[2 + seed % 3] : NON_STATE_FORCES[3 + seed % 3];
	const economyKind: MissionKind = planet.economy === 'trade' ? 'escort' : planet.economy === 'resource' ? 'clearance'
		: planet.economy === 'industry' ? 'demolition' : planet.economy === 'relay' ? 'acquisition' : 'defend';
	const pool: readonly MissionKind[] = intel.resistance ? ['raid', 'assassination', 'demolition', 'clearance']
		: [...MISSION_KINDS, ...DOCTRINES[employer].missions, economyKind, economyKind];
	const duel = opening && campaign.mode === 'career' && index === 1 && !taken.has('clearance');
	const kind = duel ? 'clearance' : pick(pool.filter(function (kind) { return !taken.has(kind); }), 3) ?? 'recovery';
	taken.add(kind);
	const fieldLayout = newFieldLayout(kind);
	const copy = contractCopy(kind, tier, { fieldLayout });
	const standingPayPercent = factionStanding(campaign.reputation[employer]).payPercent;
	const base = priceAtPercent(copy.reward * getMissionTier(tier).reward, standingPayPercent);
	const scores = getSystemScores(campaign, planetId);
	const risk = quoteContractRisk(nonState ? 10 : scores[employer] - scores[opponent], base);
	const posting: Contract = {
		id: stockedId(campaign.seed, planetId, posted, index), rosterVersion: 2, seed, planetId, kind, tier, employer, opponent, fieldLayout,
		expiresDay: posted + term, postedUnder: intel.owner, standingPayPercent, requiredReputation: -59, risk,
		...(planet.biome === 'forest' ? { forestApproach: true } : {}), ...(nonState ? { nonState } : {}),
		title: copy.title, briefing: copy.briefing, reward: base + risk.hazardPay, favor: 8, hostility: nonState ? 0 : 6,
	};
	const increase = Math.round(missionTierPressure(posting) * 2);
	const variant = quoteBoardVariant(posting, duel);
	const context = nonState ? `${nonState} threaten the ${planet.economy} district at ${planet.name}.`
		: intel.resistance ? employer === intel.resistance ? 'The resistance needs help breaking the occupation.' : 'The garrison is suppressing a local uprising.'
		: `${getFaction(employer).name} is fighting ${getFaction(opponent).name} at ${planet.name}.`;
	return { ...variant, favor: posting.favor + increase, hostility: nonState ? 0 : 6 + increase,
		...(nonState ? {} : { strategy: strategicTerms(posting) }), briefing: `${context} ${variant.briefing}` };
};

const refreshSystemBoard = function (campaign: Campaign, planetId: PlanetId, previous: SystemContractBoard | undefined): SystemContractBoard {
	const intel = getSystemIntel(campaign, planetId);
	const slots = previous ? [...previous.slots] : Array.from({ length: boardCapacity(campaign.seed, planetId) }, function () { return { readyDay: campaign.day }; });
	if (intel.resistance && slots.length < 2) slots.push({ readyDay: campaign.day });
	const committed = function (id: string) {
		return campaign.signed?.contract.id === id && !campaign.signed.withdrawn || campaign.active?.id === id || campaign.committedCrew?.some(function (sortie) { return sortie.contract.id === id; });
	};
	const retained = slots.map(function (slot) {
		if ('readyDay' in slot) return slot.readyDay > campaign.day ? slot : undefined;
		if (committed(slot.id)) return slot;
		return (slot.expiresDay ?? 0) > campaign.day && stillRelevant(slot, intel) ? slot : undefined;
	});
	const taken = new Set(retained.flatMap(function (slot) { return slot && 'kind' in slot ? [slot.kind] : []; }));
	const since = previous ? campaign.day : campaign.universe.war?.territories.find(function (base) { return base.planetId === planetId; })?.since ?? 1;
	return { planetId, slots: retained.map(function (slot, index) { return slot ?? rollPosting(campaign, planetId, intel, index, taken, since); }) };
};

const systemBoard = function (campaign: Campaign, planetId: PlanetId): SystemContractBoard {
	return refreshSystemBoard(campaign, planetId, campaign.contractBoards.find(function (board) { return board.planetId === planetId; }));
};
export const ensureContractBoard = function (campaign: Campaign, planetId: PlanetId): Campaign {
	if (campaign.contractBoards.some(function (board) { return board.planetId === planetId; })) return campaign;
	const board = systemBoard(campaign, planetId);
	return { ...campaign, contractBoards: [...campaign.contractBoards, board] };
};

export const refreshContractBoards = function (state: Campaign): Campaign {
	const campaign = checkCommitment(state);
	const systems = new Set([campaign.planetId, ...(campaign.carriers ?? []).map(function (ship) { return ship.planetId; }), ...campaign.contractBoards.map(function (board) { return board.planetId; })]);
	const contractBoards = [...systems].map(function (planetId) { return systemBoard(campaign, planetId); });
	return reserveReplacement({ ...campaign, contractBoards });
};
export const enableContractBoards = function (campaign: Campaign): Campaign {
	const enabled = campaign.universe.war ? campaign : { ...campaign, universe: advanceFronts(campaign, campaign.day) };
	const stocked = ensureContractBoard(enabled, enabled.planetId);
	if (stocked.infestation) return stocked;
	const infestation = advanceInfestation(stocked, stocked.day);
	return infestation ? { ...stocked, infestation } : stocked;
};
export const nextContractPostingDay = function (campaign: Campaign, planetId: PlanetId = campaign.planetId): number | undefined {
	return systemBoard(campaign, planetId).slots.reduce<number | undefined>(function (next, slot) {
		return 'readyDay' in slot && slot.readyDay > campaign.day && (next === undefined || slot.readyDay < next) ? slot.readyDay : next;
	}, undefined);
};
const consumeContractSlots = function (campaign: Campaign, spent: readonly Contract[]): Campaign {
	if (!spent.length) return campaign;
	const ids = new Set(spent.map(function (contract) { return contract.id; }));
	const contractBoards = campaign.contractBoards.map(function (board) {
		if (!spent.some(function (contract) { return contract.planetId === board.planetId; })) return board;
		const occupied = new Set(board.slots.flatMap(function (slot) { return 'readyDay' in slot ? [slot.readyDay] : []; }));
		return { ...board, slots: board.slots.map(function (slot, index): ContractSlot {
			if ('readyDay' in slot || !ids.has(slot.id)) return slot;
			const window = MAX_REFILL_DAYS - MIN_REFILL_DAYS + 1;
			const offset = mixSeed(mixSeed(slot.seed, campaign.day), index + 1) % window;
			for (let i = 0; i < window; i++) {
				const readyDay = campaign.day + 1 + MIN_REFILL_DAYS + (offset + i) % window;
				if (!occupied.has(readyDay)) { occupied.add(readyDay); return { readyDay }; }
			}
			throw new Error('No free posting date for contract slot');
		}) };
	});
	return { ...campaign, contractBoards };
};
const patrolAvailable = function (campaign: Campaign) {
	return campaign.mode === 'career' && companyRank({ companyReputation: Math.max(campaign.companyReputation, campaign.peakReputation ?? 0) }) < 2;
};
// The cache changes daily, but an assigned crew can wait for repairs or depart after a policy change.
const heldPatrol = function (campaign: Campaign) {
	const job = [campaign.active, ...campaign.operations?.map(function (op) { return op.contract; }) ?? [],
		...campaign.committedCrew?.map(function (sortie) { return sortie.contract; }) ?? []].find(function (offer) {
		return offer && isMeridianPatrol(offer);
	});
	if (!job) return;
	const day = Number(job.id.split(':').at(-1));
	return isInteger(day, 1, campaign.day) ? meridianPatrol(campaign.seed, day) : undefined;
};

export const getContracts = function (campaign: Campaign, planetId: PlanetId = campaign.planetId): Contract[] {
	const hunt = containmentOffer(campaign, planetId);
	const jobs = systemBoard(campaign, planetId).slots.flatMap(function (slot) {
		return 'readyDay' in slot || campaign.signed?.replacementId === slot.id ? [] : [campaign.signed?.contract.id === slot.id ? campaign.signed.contract : slot.nonState ? slot : rateContract(slot, hasDisruptedReserve(campaign, slot))];
	});
	if (planetId === 'meridian' && patrolAvailable(campaign)) {
		const held = heldPatrol(campaign);
		if (held) jobs.push(held);
		else if (!jobs.some(function (job) { return job.tier === 1 && !postingBlocker(campaign, 'wayfarer', job); })) {
			jobs.push(meridianPatrol(campaign.seed, campaign.day));
		}
	}
	return hunt ? [hunt, ...jobs] : jobs;
};

export const boardPostings = function (campaign: Campaign, planetId: PlanetId, shipId: CarrierId): Contract[] {
	const jobs = getContracts(campaign, planetId);
	if (shipId !== 'wayfarer') return jobs;
	const relief = planetId === campaign.planetId && lifelineOffer(campaign);
	const amnesty = reconciliationOffer(campaign, planetId);
	return [...(relief ? [relief] : []), ...charterOffers(campaign, planetId), ...(amnesty ? [amnesty] : []), ...jobs];
};

export const reservedForWayfarer = function (campaign: Campaign, shipId: CarrierId, id: string): boolean {
	if (shipId === 'wayfarer') return false;
	const order = getFleetOrder(campaign, 'wayfarer');
	return order?.kind === 'travel' && order.reserve === true && order.postingId === id
		|| campaign.signed?.reservedUntil !== undefined && campaign.signed.contract.id === id;
};

// Eligibility follows the selected carrier's rules. Travel, orders and squad
// readiness are checked separately when staging a local posting.
export const postingBlocker = function (campaign: Campaign, shipId: CarrierId, contract: Contract) {
	if (reservedForWayfarer(campaign, shipId, contract.id)) return { reason: 'Reserved for the Wayfarer.', policy: false };
	const terms = eligibilityIssue(campaign, contract);
	if (terms) return { reason: terms, policy: false };
	const policy = contractPolicyIssue(campaign, shipId, contract);
	return policy ? { reason: policy, policy: true } : undefined;
};

// Only the Wayfarer receives campaign signals. They have their own pane in
// port, but count alongside the local board when looking for work elsewhere.
export const systemPostings = function (campaign: Campaign, planetId: PlanetId, shipId: CarrierId) {
	const jobs = boardPostings(campaign, planetId, shipId);
	if (shipId === 'wayfarer') {
		for (const { contract } of storyOffers(campaign)) {
			if (contract.planetId === planetId) jobs.push(contract);
		}
	}
	return jobs;
};

// Keep special access distinct from ordinary work at the same employer and tier.
export const boardAvailability = function (campaign: Campaign, planetId: PlanetId, shipId: CarrierId) {
	const groups = new Map<string, Map<MissionTier, boolean>>();
	let eligible = false;
	let ordinaryOpen = false;
	for (const contract of systemPostings(campaign, planetId, shipId)) {
		const employer = getFaction(contract.employer).shortName;
		const signal = isAuthoredContract(contract);
		const special = signal || contract.reconciliation || isCharter(contract) || isCivilRelief(contract);
		const label = isLocalDispatch(contract) ? 'Local dispatch' : signal ? `${employer} (campaign signal)`
			: special ? `${employer} (special)` : employer;
		const tiers = groups.get(label) ?? new Map<MissionTier, boolean>();
		const open = !postingBlocker(campaign, shipId, contract);
		tiers.set(contract.tier, open || tiers.get(contract.tier) === true);
		groups.set(label, tiers);
		eligible ||= open;
		ordinaryOpen ||= open && !special;
	}
	return { status: eligible ? 'eligible' : groups.size ? 'locked' : 'empty', specialOnly: eligible && !ordinaryOpen, groups } as const;
};

export const remoteIntel = function (campaign: Campaign, planetId: PlanetId, shipId: CarrierId = 'wayfarer'): string {
	const intel = getSystemIntel(campaign, planetId);
	const { groups } = boardAvailability(campaign, planetId, shipId);
	const availability = Array.from(groups, function ([employer, tiers]) {
		const work = [...tiers].sort(function ([a], [b]) { return a - b; });
		return `${employer} · ${work.map(function ([tier, open]) { return `T${tier} ${open ? 'open' : 'locked'}`; }).join(' / ')}`;
	});
	const live = availability.length ? `Live offers · ${availability.join(' · ')}` : 'No postings';
	return `${intel.danger} · ${intel.intensity}/100 · New work forecast T${intel.tiers[0]}–${intel.tiers.at(-1)} · ${live}`;
};

// Signing for later binds one local offer. Planning alone stays reversible,
// and all carriers see the same reserved slot until it is closed.
export const signForLater = function (campaign: Campaign, contract: Contract): Campaign {
	if (campaign.signed || campaign.operations?.length || !contract.postedUnder || !canAcceptContract(campaign, contract)) return campaign;
	return { ...ensureContractBoard(campaign, campaign.planetId), signed: { contract } };
};

const checkCommitment = function (campaign: Campaign): Campaign {
	if (campaign.deployed || campaign.signed?.withdrawn) return campaign;
	const booking = campaign.signed;
	if (booking?.reservedUntil && campaign.day > booking.reservedUntil && campaign.active?.id !== booking.contract.id) {
		return { ...removeOperation(campaign, booking.contract.id), signed: undefined };
	}
	const contract = booking?.contract ?? campaign.active;
	if (!contract?.postedUnder || stillRelevant(contract, getSystemIntel(campaign, contract.planetId))) return campaign;
	const signed = { ...booking, contract, withdrawn: true } as const;
	if (campaign.active?.id !== contract.id) return { ...removeOperation(campaign, contract.id), signed };

	// A squad can wait for engineering after accepting. Undo the provisional
	// standing charge and return any unused armor delay on withdrawal.
	const reserves = campaign.universe.disruptedReserves ?? [];
	const universe = contract.delayedTanks ? { ...campaign.universe, disruptedReserves: [
		...reserves, { planetId: contract.planetId, factionId: contract.opponent },
	] } : campaign.universe;
	return { ...campaign, universe, active: undefined, reputation: { ...campaign.boardReputation }, signed };
};

// A proposal is reserved across reloads and carrier orders. It stays off
// the public board until accepted, and claiming cash retires that slot.
const reservedOffer = function (campaign: Campaign) {
	const id = campaign.signed?.replacementId;
	if (!id) return;
	for (const board of campaign.contractBoards) {
		for (const slot of board.slots) {
			if ('id' in slot && slot.id === id) return slot.nonState ? slot : rateContract(slot, hasDisruptedReserve(campaign, slot));
		}
	}
	return undefined;
};
const paidOrigin = function (signed: NonNullable<Campaign['signed']>) {
	return signed.reservedFrom ?? signed.replacementFrom;
};
const comparableOffer = function (signed: NonNullable<Campaign['signed']>, offer: Contract): boolean {
	const { contract } = signed;
	if (paidOrigin(signed)) return offer.planetId === contract.planetId && Math.abs(offer.tier - contract.tier) <= 1;
	return offer.planetId === contract.planetId || offer.employer === contract.employer;
};
export const reserveReplacement = function (campaign: Campaign): Campaign {
	const signed = campaign.signed;
	if (!signed?.withdrawn) return campaign;
	const held = reservedOffer(campaign);
	if (held && !postingBlocker(campaign, 'wayfarer', held)) return campaign;
	const { contract } = signed;
	const paid = paidOrigin(signed);
	const replacement = !campaign.transit && !campaign.active && !campaign.deployed
		? getContracts(campaign).sort(function (a, b) {
			const gap = paid ? Math.abs(a.tier - contract.tier) - Math.abs(b.tier - contract.tier) : 0;
			return gap || Number(b.employer === contract.employer) - Number(a.employer === contract.employer);
		}).find(function (offer) {
			return offer.id !== contract.id && offer.postedUnder && comparableOffer(signed, offer)
				&& !getPlannedOperation(campaign, offer.id) && !postingBlocker(campaign, 'wayfarer', offer);
		}) : undefined;
	// A blocked proposal stays reserved until another can take its place.
	// Collecting cash still retires it if the policy is later reversed.
	if (!replacement && (held || !signed.replacementId)) return campaign;
	const { replacementId: _prior, ...commitment } = signed;
	return { ...campaign, signed: { ...commitment, ...(replacement ? { replacementId: replacement.id } : {}) } };
};

export const cancellationQuote = function (campaign: Campaign) {
	const signed = campaign.signed;
	if (!signed || campaign.active || campaign.deployed || campaign.events?.pending) return;
	const contract = signed.contract;
	if (signed.reservedUntil && campaign.day < signed.reservedUntil - RESERVATION_PREP_DAYS) return;
	// A predictable withdrawal may refund a paid journey but never turn it into income.
	const origin = paidOrigin(signed);
	const cap = origin ? getJumpRoute(origin, contract.planetId).fare : MAX_CREDITS;
	const gross = signed.withdrawn ? Math.min(cap, Math.round(contract.reward / 5)) : 0;
	const payment = contractPayment(gross, campaign.sponsorship, campaign.repairDebt);
	const loss = signed.withdrawn ? 0 : reputationChange(campaign, contract.tier, false, true);
	const offer = reservedOffer(campaign);
	const replacement = offer && !campaign.operations?.length && canAcceptContract({ ...campaign, signed: undefined }, offer) ? offer : undefined;
	return { ...payment, replacement, loss };
};
export const resolveCommitment = function (campaign: Campaign, id: string, replacement?: Contract): Campaign {
	const quote = cancellationQuote(campaign);
	if (!quote || !campaign.signed || campaign.signed.contract.id !== id) return campaign;
	const { signed, ...released } = removeOperation(campaign, id);
	if (!signed) return campaign;
	const next = consumeContractSlots(released, [signed.contract]);
	if (replacement) {
		if (!quote.replacement || !sameContract(quote.replacement, replacement)) return campaign;
		const accepted = signForLater(next, replacement);
		if (!accepted.signed) return campaign;
		const replacementFrom = paidOrigin(signed);
		return replacementFrom ? { ...accepted, signed: { ...accepted.signed, replacementFrom } } : accepted;
	}
	const declined = reservedOffer(campaign);
	return { ...consumeContractSlots(next, declined ? [declined] : []), credits: Math.min(MAX_CREDITS, next.credits + quote.net),
		...(quote.withheld ? { repairDebt: (next.repairDebt ?? 0) - quote.withheld } : {}),
		...(quote.share ? { sponsorship: undefined } : {}),
		peakReputation: Math.max(campaign.peakReputation ?? 0, campaign.companyReputation),
		companyReputation: campaign.companyReputation + quote.loss };
};

export const reconciliationOffer = function (campaign: Campaign, planetId: PlanetId): Contract | undefined {
	const owner = getSystemIntel(campaign, planetId).owner;
	if (campaign.reputation[owner] >= -59) return;
	return {
		id: `reconcile:${planetId}:${owner}`, planetId, employer: owner, opponent: owner, nonState: 'Smugglers', reconciliation: true,
		seed: mixSeed(boardSeedFor(campaign.seed, planetId), FACTION_IDS.indexOf(owner)),
		kind: 'recovery', tier: 1, title: 'Good faith delivery', reward: 600, favor: 25, hostility: 0, requiredReputation: -100,
		briefing: `${getFaction(owner).name} will reopen negotiations if you return stolen cargo. Recover the cache from smugglers and extract.`,
	};
};


export const getTransmission = function (campaign: Campaign) {
	const stories = storyProgress(campaign);
	return getChainStatus(stories.find(function (story) { return story.id === campaign.trackedLead; }) ?? stories[0]);
};

export const requiresCommander = function (contract: Contract) {
	return Boolean(contract.reconciliation) || isAuthoredContract(contract) || isCharter(contract) || isLifeline(contract);
};

// The fallback belongs to the stranded flagship, never a remote board or an
// autonomous carrier. Count only work that the Wayfarer can actually take.
export const localRecovery = function (campaign: Campaign) {
	if (campaign.transit || campaign.active || getFleetOrder(campaign, 'wayfarer')?.kind === 'travel') return;
	const { credits, planetId } = campaign;
	const story = storyOffers(campaign);
	const eligible = function (contract: Contract) {
		return meetsContractTerms(campaign, contract) && !contractPolicyIssue(campaign, 'wayfarer', contract);
	};
	const hasWork = function (id: PlanetId) {
		return charterOffers(campaign, id).some(eligible)
			|| story.some(function ({ contract }) { return contract.planetId === id && eligible(contract); })
			|| getContracts(campaign, id).some(eligible);
	};
	if (FACTION_IDS.every(function (id) { return employerTier(campaign, id) === 0; })) {
		return { kind: 'job', contract: lifelineContract(campaign.seed, planetId) } as const;
	}
	// Full support can launch an ordinary posting even with a wreck or
	// empty mounts. Unloading a rig must not manufacture an extra posting.
	if (hasWork(planetId)) return;
	// Cash parked on commissioned ships can be withdrawn instantly. Never
	// transfer it on the player's behalf or direct them to an empty board.
	const available = (campaign.carriers ?? []).reduce(function (sum, { account }) {
		return sum + (account ? Math.min(account.cash, Number.MAX_SAFE_INTEGER - account.current.withdrawals) : 0);
	}, credits);
	if (available >= JUMP_FARE_PER_LEG) {
		const routes = PLANETS.filter(function ({ id }) { return id !== planetId; }).map(function ({ id }) {
			return { id, fare: getJumpRoute(planetId, id).fare };
		}).sort(function (a, b) { return a.fare - b.fare; });
		const route = routes.find(function ({ id }) { return hasWork(id); });
		// A voluntary embargo on all factions must not unlock unlimited relief work.
		if (!route || route.fare <= credits) return;
		if (route.fare <= available) return { kind: 'withdraw', destination: route.id, amount: route.fare - credits } as const;
	}
	return { kind: 'job', contract: lifelineContract(campaign.seed, planetId) } as const;
};

export const lifelineOffer = function (campaign: Campaign): Contract | undefined {
	const recovery = localRecovery(campaign);
	return recovery?.kind === 'job' ? recovery.contract : undefined;
};

const findPosting = function (campaign: Campaign, id: string, planetId = campaign.planetId): Contract | undefined {
	if (id.startsWith('lifeline:') && planetId === campaign.planetId) {
		const job = lifelineOffer(campaign);
		return job?.id === id ? job : undefined;
	}
	if (id.startsWith('reconcile:')) {
		const offer = reconciliationOffer(campaign, planetId);
		return offer?.id === id ? offer : undefined;
	}
	if (id.startsWith('charter:')) return charterOffers(campaign, planetId).find(function (offer) { return offer.id === id; });
	const story = storyOffers(campaign).find(function (step) {
		return step.contract.id === id && step.contract.planetId === planetId;
	});
	return story ? { ...story.contract } : getContracts(campaign, planetId)
		.find(function (posted) { return posted.id === id; });
};

export const canAcceptContract = function (campaign: Campaign, contract: Contract, shipId: CarrierId = 'wayfarer'): boolean {
	const local = carrierCompany(campaign, shipId);
	const order = getFleetOrder(campaign, shipId);
	const current = local && findPosting(campaign, contract.id, local.planetId);
	return local !== undefined && !carrierInTransit(campaign, shipId) && (!order || order.kind === 'hold' && isLifeline(contract))
		&& !campaign.events?.pending && !campaign.active && !campaign.deployed && campaign.boardRevision < MAX_COUNT && campaign.day < MAX_DAY
		&& !postingBlocker(campaign, shipId, contract) && contract.planetId === local.planetId
		&& Boolean(current && sameContract(contract, current));
};

const commitBoard = function (campaign: Campaign, live: Contract | undefined): UniverseState {
	const { universe, day } = campaign;
	const reserves = universe.disruptedReserves;
	return { ...universe, boardDay: day, ...(live?.delayedTanks && reserves
		? { disruptedReserves: reserves.filter(function (reserve) { return !reserveMatches(reserve, live); }) } : {}) };
};

export const acceptContract = function (campaign: Campaign, contractId: string): Campaign {
	const contract = findPosting(campaign, contractId);
	if (campaign.operations?.length || !contract || !canAcceptContract(campaign, contract)) return campaign;
	return {
		...ensureContractBoard(isLifeline(contract) ? setFleetOrder(campaign, 'wayfarer', undefined) : campaign, campaign.planetId),
		universe: commitBoard(campaign, contract), active: contract,
		reputation: { ...campaign.reputation, [contract.opponent]: boundedReputation(campaign.reputation[contract.opponent] - contract.hostility) },
		...storyUpdate(campaign, contract, 'launch'),
	};
};

export const forecastArrival = function (campaign: Campaign, planetId: PlanetId): Campaign {
	if (campaign.transit || campaign.events?.pending || campaign.active || campaign.deployed || campaign.planetId === planetId || campaign.boardRevision >= MAX_COUNT || campaign.day >= MAX_DAY || !isPlanetId(planetId)) return campaign;
	const days = tripDays(campaign.planetId, planetId);
	if (campaign.day + days > MAX_DAY) return campaign;
	// The caller supplies the balance after funding passage. Upkeep uses the
	// destination and arrival day to protect the fare to the next open job.
	const { fare } = getJumpRoute(campaign.planetId, planetId);
	let projection: Campaign = { ...ensureContractBoard(campaign, planetId), operations: undefined };
	for (let remainingDays = days; remainingDays > 0; remainingDays--) {
		projection = forecastCalendar({ ...projection, transit: { destination: planetId, fare, remainingDays } }, 1);
	}
	const { transit: _leg, ...arrival } = projection;
	return reserveReplacement({ ...arrival, planetId, universe: { ...arrival.universe, boardDay: arrival.day },
		boardRevision: campaign.boardRevision + 1, boardReputation: { ...campaign.reputation } });
};

export const travelTo = function (campaign: Campaign, planetId: PlanetId): Campaign {
	if (!isPlanetId(planetId)) return campaign;
	const order = { kind: 'travel', destination: planetId } as const;
	if (fleetOrderIssue(campaign, 'wayfarer', order)) return campaign;
	const ordered = setFleetOrder(campaign, 'wayfarer', order);
	const advanced = advanceFleetDays(ordered);
	return advanced === ordered ? campaign : advanced;
};

const emptyLineup = function (): readonly PilotAssignment[] {
	return Array.from({ length: SQUAD_SIZE }, function () { return { pilotId: null, frameId: null }; });
};

export const getPlannedOperation = function (campaign: Campaign, id: string | undefined): PlannedOperation | undefined {
	return id === undefined ? undefined : campaign.operations?.find(function (operation) { return postingKey(operation.contract.id) === postingKey(id); });
};

// Even with a vacant seat, only one commander-required posting can be in the plan.
export const commanderConflict = function (campaign: Campaign, contract: Contract) {
	if (!requiresCommander(contract)) return;
	const others = campaign.operations?.filter(function (op) { return op.contract.id !== contract.id; });
	return others?.find(function (op) { return requiresCommander(op.contract); })
		?? others?.find(function (op) { return op.lineup.some(function (seat) { return seat.pilotId === 'player'; }); });
};

export const canStageOperation = function (campaign: Campaign, contract: Contract, shipId: CarrierId = 'wayfarer'): boolean {
	if (requiresCommander(contract) && shipId !== 'wayfarer') return false;
	const conflict = commanderConflict(campaign, contract);
	// A story job can still be staged empty alongside an ordinary player-led squad.
	if (conflict && (requiresCommander(conflict.contract) || !isAuthoredContract(contract))) return false;
	return !getPlannedOperation(campaign, contract.id) && canAcceptContract(campaign, contract, shipId);
};

const rigCount = function (lineup: readonly PilotAssignment[]): number {
	return lineup.filter(function (slot) { return slot.frameId !== null; }).length;
};

const availableTransports = function (campaign: Campaign, shipId: CarrierId, except?: PlannedOperation): readonly OwnedTransport[] {
	const reserved = new Set(campaign.operations?.flatMap(function (op) { return op === except ? [] : op.transportIds; }));
	return carrierCompany(campaign, shipId)?.transports.filter(function (craft) { return !reserved.has(craft.id); }) ?? [];
};

const suggestTransports = function (craft: readonly OwnedTransport[], lineup: readonly PilotAssignment[]): readonly TransportId[] {
	const count = rigCount(lineup);
	if (!count) return [];
	// Reserve the available seats even if the pilot must still buy another hull.
	const chosen = minimumTransportComplement(craft, count) ?? craft;
	return chosen.map(function (transport) { return transport.id; });
};

const isTransportSelection = function (ids: unknown): ids is readonly TransportId[] {
	return Array.isArray(ids) && ids.length <= SQUAD_SIZE && ids.every(isTransportId) && new Set(ids).size === ids.length;
};

export const assignOperationTransports = function (campaign: Campaign, id: string, transportIds: readonly TransportId[]): Campaign {
	const operation = getPlannedOperation(campaign, id);
	if (!operation || campaign.active || campaign.deployed || !isTransportSelection(transportIds)) return campaign;
	const available = availableTransports(campaign, operation.shipId, operation);
	if (transportIds.some(function (id) { return !available.some(function (craft) { return craft.id === id; }); })) return campaign;
	return { ...campaign, operations: campaign.operations?.map(function (entry) {
		return entry === operation ? { ...entry, transportIds: [...transportIds], manualTransportSelection: true } : entry;
	}) };
};

export const stageOperation = function (campaign: Campaign, id: string, shipId: CarrierId = 'wayfarer'): Campaign {
	const local = carrierCompany(campaign, shipId);
	if (!local) return campaign;
	const contract = findPosting(campaign, id, local.planetId);
	if (!contract || !canStageOperation(campaign, contract, shipId)) return campaign;
	const operations = campaign.operations ?? [];
	const lineup = operations.some(function (op) { return op.shipId === shipId; }) ? emptyLineup() : (local.preferredLineup ?? local.lineup).map(function (slot) {
		return slot.pilotId && !local.pilots.includes(slot.pilotId) ? { pilotId: null, frameId: null } : slot;
	});
	const prepared = isLifeline(contract) ? setFleetOrder(campaign, shipId, undefined) : campaign;
	return { ...ensureContractBoard(prepared, local.planetId),
		operations: [...operations, { shipId, contract, lineup, transportIds: suggestTransports(availableTransports(campaign, shipId), lineup) }] };
};

export const removeOperation = function (campaign: Campaign, id: string): Campaign {
	const operation = getPlannedOperation(campaign, id);
	return campaign.deployed || !operation ? campaign : {
		...campaign, operations: campaign.operations?.filter(function (entry) { return entry !== operation; }),
	};
};

export const assignOperationSlot = function (campaign: Campaign, id: string | undefined, index: number, assignment: PilotAssignment, shipId: CarrierId = 'wayfarer'): Campaign {
	const operation = getPlannedOperation(campaign, id);
	const local = carrierCompany(campaign, operation?.shipId ?? shipId);
	if (!local) return campaign;
	const lineup = operation?.lineup ?? (id === undefined && !campaign.active ? local.preferredLineup ?? local.lineup : undefined);
	const slot = lineup?.[index];
	if (campaign.deployed || !lineup || !slot || slot.pilotId === assignment.pilotId && slot.frameId === assignment.frameId
		|| assignment.pilotId && !local.pilots.includes(assignment.pilotId)
		|| assignment.frameId && (!assignment.pilotId || !local.fleet.some(function (rig) { return rig.frameId === assignment.frameId; }))
		|| lineup.some(function (other, seat) { return seat !== index && Boolean(assignment.pilotId && assignment.pilotId === other.pilotId || assignment.frameId && assignment.frameId === other.frameId); })) return campaign;
	const updated = lineup.map(function (seat, i) { return i === index ? { ...assignment } : seat; });
	if (!operation) return updateCarrier(campaign, shipId, function (company) { return { ...company, preferredLineup: updated }; });
	const leaderId = updated.some(function (seat) { return seat.pilotId === operation.leaderId && seat.frameId !== null; }) ? operation.leaderId : undefined;
	return { ...campaign, operations: campaign.operations?.map(function (entry) {
		return entry === operation ? { ...entry, lineup: updated, leaderId,
			transportIds: entry.manualTransportSelection ? entry.transportIds : suggestTransports(availableTransports(campaign, entry.shipId, entry), updated),
		} : entry;
	}) };
};

export const assignOperationLead = function (campaign: Campaign, contractId: string, pilotId: PilotId): Campaign {
	const operation = getPlannedOperation(campaign, contractId);
	if (campaign.deployed || campaign.active || !operation || pilotId === 'player' || operation.leaderId === pilotId
		|| operation.lineup.some(function (seat) { return seat.pilotId === 'player'; })
		|| !operation.lineup.some(function (seat) { return seat.pilotId === pilotId && seat.frameId !== null; })) return campaign;
	return { ...campaign, operations: campaign.operations?.map(function (entry) { return entry === operation ? { ...entry, leaderId: pilotId } : entry; }) };
};

export const reviewOperations = function (campaign: Campaign): { entries: readonly OperationReview[]; issues: readonly string[] } {
	const operations = campaign.operations ?? [];
	const postings = new Map<string, Contract>();
	if (operations.some(function (op) { return isLifeline(op.contract); })) {
		const job = lifelineOffer(campaign);
		if (job) postings.set(job.id, job);
	}
	for (const planetId of new Set(operations.map(function (op) { return op.contract.planetId; }))) {
		const board = [...charterOffers(campaign, planetId), ...getContracts(campaign, planetId)];
		const reconciliation = reconciliationOffer(campaign, planetId);
		if (reconciliation) board.push(reconciliation);
		for (const contract of board) postings.set(contract.id, contract);
	}
	const signals = storyOffers(campaign);
	const balances = new Map<CarrierId, number>();
	const entries = operations.map(function (operation): OperationReview {
		const { contract, lineup } = operation;
		const local = carrierCompany(campaign, operation.shipId);
		const live = lineup.some(function (seat) { return seat.pilotId === 'player'; });
		const issues: string[] = [];
		const seats = lineup.filter(function (seat) { return seat.pilotId !== null; });
		const leaderId = live ? 'player' : operation.leaderId ?? seats.find(function (seat) { return seat.frameId !== null; })?.pilotId ?? undefined;
		const current = isAuthoredContract(contract) ? signals.find(function (offer) { return offer.contract.id === contract.id; })?.contract : postings.get(contract.id);
		const postingAvailable = Boolean(current && local && contract.planetId === local.planetId && !carrierInTransit(campaign, operation.shipId) && sameContract(contract, current)
			&& !reservedForWayfarer(campaign, operation.shipId, contract.id) && meetsContractTerms(campaign, contract));
		const policy = contractPolicyIssue(campaign, operation.shipId, contract);
		if (policy) issues.push(policy);
		if (!postingAvailable) issues.push('This posting changed. Remove it and review the board.');
		if (getFleetOrder(campaign, operation.shipId)) issues.push('Clear the carrier’s standing order before dispatching a squad.');
		if (requiresCommander(contract) && !live) {
			const conflict = commanderConflict(campaign, contract);
			issues.push(conflict ? `Commander required. Assigned to “${conflict.contract.title}”.` : 'Commander required.');
		}
		if (local) {
			const fee = deploymentFee(local, lineup);
			const balance = (balances.get(operation.shipId) ?? local.credits) - fee;
			balances.set(operation.shipId, balance);
			if (balance < 0) issues.push(`Deployment requires ${fee} CR · short by ${-balance} CR. ${operation.shipId === 'wayfarer' ? 'Review financing or sponsorship.' : 'Grant funds in Fleet.'}`);
		}
		if (!seats.length) issues.push('Assign at least one pilot and rig.');
		const craft = availableTransports(campaign, operation.shipId, operation).filter(function (transport) { return operation.transportIds.includes(transport.id); });
		if (craft.length !== operation.transportIds.length) issues.push('A transport is unavailable.');
		if (transportSeats(craft) < rigCount(lineup)) issues.push('Assign enough transport seats for this squad.');
		if (craft.length > rigCount(lineup)) issues.push('Assign at least one rig per participating transport.');
		for (const { pilotId, frameId } of seats) {
			if (!pilotId) continue;
			const callsign = getPilot(pilotId).callsign;
			if (!local?.pilots.includes(pilotId)) issues.push(`${callsign} is no longer on the roster.`);
			const otherPilot = operations.find(function (other) { return other !== operation && other.lineup.some(function (seat) { return seat.pilotId === pilotId; }); });
			if (otherPilot) issues.push(`${callsign} is assigned to another sortie on “${otherPilot.contract.title}”.`);
			if (!frameId) { issues.push(`${callsign} needs a rig.`); continue; }
			const otherRig = operations.find(function (other) { return other !== operation && other.lineup.some(function (seat) { return seat.frameId === frameId; }); });
			if (otherRig) issues.push(`${rigName(frameId)} is assigned to another sortie on “${otherRig.contract.title}”.`);
			const problem = local ? deploymentIssue(local, frameId) : 'Carrier unavailable.';
			if (problem) issues.push(`${rigName(frameId)}: ${problem}`);
		}
		return { operation, postingAvailable, live, leaderId, issues, ...(!live && !issues.length && leaderId && local ? { forecast: forecastCrew(local, contract, lineup, leaderId) } : {}) };
	});
	const issues = [...new Set(entries.flatMap(function (entry) { return entry.issues; }))];
	if (campaign.events?.pending) issues.push('Resolve the shipboard decision first.');
	if (campaign.active || campaign.deployed) issues.push('Finish the active contract first.');
	if (campaign.day >= MAX_DAY || campaign.boardRevision >= MAX_COUNT || campaign.completed + campaign.failed + operations.length > MAX_COUNT) issues.push('The campaign calendar is full.');
	return { entries, issues };
};

const chargeHostility = function (reputation: Campaign['reputation'], contracts: readonly Contract[]): Campaign['reputation'] {
	const next = { ...reputation };
	for (const { opponent, hostility } of contracts) next[opponent] = boundedReputation(next[opponent] - hostility);
	return next;
};

export const standingConsequences = function (campaign: Campaign, contract: Contract, won: boolean) {
	const changes = diplomaticStanding(campaign.universe, contract, won);
	for (const id of FACTION_IDS) {
		const change = changes[id];
		if (change) changes[id] = boundedReputation(campaign.reputation[id] + change) - campaign.reputation[id];
	}
	return changes;
};

const deployedSquad = function (deployed: CompanyState['deployed']): readonly DeployedPilot[] | undefined {
	return deployed ? [{ pilotId: 'player', frameId: deployed.frameId, integrity: deployed.integrity, startingIntegrity: deployed.startingIntegrity }, ...deployed.wing] : undefined;
};

type SettlementDetails = Partial<Omit<CrewSortie, 'contract'>> & { claim?: WarzoneClaim | undefined; b17Destroyed?: boolean; salvagedBuild?: RigBuild | undefined };
const recordContract = function (campaign: Campaign, contract: Contract, won: boolean, aborted: boolean, details: SettlementDetails = {}): Campaign & { lastResult: CampaignResult } {
	const { resolution, transportIds = campaign.liveTransportIds, shipId = 'wayfarer', payShipAccount, claim } = details;
	const squad = resolution?.squad ?? deployedSquad(campaign.deployed);
	const crew = resolution ? { objective: resolution.objective, extraction: resolution.extraction } : undefined;
	const leaderId = resolution ? resolution.leaderId : campaign.deployed ? 'player' : undefined;
	const favor = won ? Math.min(contract.favor, 100 - campaign.reputation[contract.employer]) : 0;
	const account = payShipAccount ? shipAccount(campaign, shipId) : undefined;
	const availableRoom = account ? MAX_CREDITS - account.cash + account.arrears : MAX_CREDITS - campaign.credits;
	const terms = settleTerms(campaign, shipId, contract, resolution ? details.terms : campaign.liveTerms, won, squad, details.salvagedBuild);
	const delivered = won ? settleCharter(terms.campaign, contract) : terms.campaign;
	const paid = resolveContainment(settleMeridian(delivered, contract.id, won, details.b17Destroyed === true, details.salvagedBuild), contract, won);
	const basePay = won ? Math.min(terms.reward, availableRoom) : 0;
	const fee = won && leaderId ? fieldLeadFee(contract) : 0;
	const companyFee = leaderId === 'player' ? Math.min(fee, MAX_CREDITS - campaign.credits - basePay) : 0;
	const earned = won && contract.warzone && !resolution && claim?.contractId === contract.id && isWarzoneKills(claim.kills)
		? warzoneBonus(claim.kills) : 0;
	const bonus = earned > 0 && claim ? { kills: { ...claim.kills }, paid: Math.min(earned, availableRoom - basePay - companyFee) } : undefined;
	const gross = basePay + companyFee + (bonus?.paid ?? 0);
	const { share: sponsorDeduction, payout, withheld: repairRepayment } = contractPayment(gross, resolution ? undefined : campaign.sponsorship, account ? 0 : campaign.repairDebt);
	const fieldLead = leaderId ? { pilotId: leaderId, fee: leaderId === 'player' ? companyFee : fee } : undefined;
	const reputation = { ...campaign.reputation, [contract.employer]: boundedReputation(campaign.reputation[contract.employer] + favor) };
	const diplomaticChanges = standingConsequences(campaign, contract, won);
	for (const faction of FACTION_IDS) reputation[faction] += diplomaticChanges[faction] ?? 0;
	const companyReputation = reputationChange(campaign, contract.tier, won, aborted);
	const peakReputation = Math.max(campaign.peakReputation ?? 0, campaign.companyReputation, campaign.companyReputation + companyReputation);
	const day = campaign.day + 1;
	const { universe, territory } = contract.nonState || isCivilRelief(contract) ? { universe: campaign.universe, territory: undefined } : settleMissionTerritory(campaign.universe, contract, won);
	const reserves = universe.disruptedReserves ?? [];
	const disrupt = won && isArmoredReserveRaid(contract) && !reserves.some(function (reserve) { return reserveMatches(reserve, contract); });
	return {
		...(account ? withShipAccount(paid, shipId, recordShipRevenue(account, payout)) : paid), universe: disrupt ? { ...universe, disruptedReserves: [...reserves, { planetId: contract.planetId, factionId: contract.opponent }] } : universe, reputation,
		credits: campaign.credits + (account ? 0 : payout) - repairRepayment, peakReputation, companyReputation: campaign.companyReputation + companyReputation, completed: campaign.completed + Number(won), failed: campaign.failed + Number(!won),
		...(repairRepayment ? { repairDebt: (campaign.repairDebt ?? 0) - repairRepayment } : {}),
		lastResult: { ...(sponsorDeduction ? { sponsorDeduction } : {}), ...(Object.keys(diplomaticChanges).length ? { diplomaticChanges } : {}), ...(terms.receipt ? { termsReceipt: terms.receipt } : {}), shipId, contract, won, aborted, payout, favor, companyReputation, day, ...(territory ? { territory } : {}), ...(bonus ? { warzoneBonus: bonus } : {}), ...(transportIds ? { transportIds } : {}), ...(repairRepayment ? { repairRepayment } : {}), ...(fieldLead ? { fieldLead } : {}), ...(squad ? { squad } : {}), ...(crew ? { crew } : {}) },
		...(won && squad?.some(function (member) { return member.pilotId !== 'player'; }) ? { pilotWins: recordPilotWins(campaign, squad.map(function (member) { return member.pilotId; })) } : {}),
		...(won && resolution?.leaderId && resolution.leaderId !== 'player' ? { leadWins: { ...campaign.leadWins, [resolution.leaderId]: Math.min(MAX_PILOT_WINS, (campaign.leadWins?.[resolution.leaderId] ?? 0) + 1) } } : {}),
		...(won && storyUpdate(campaign, contract, 'win')),
	};
};

const endDay = function (departure: Campaign, campaign: Campaign, reports?: readonly CampaignResult[]): Campaign {
	const results = reports ?? (campaign.lastResult ? [campaign.lastResult] : []);
	// A due shipboard decision can cast pilots from any sortie that just
	// settled, before the full day's front changes are known.
	const cleared = results.some(function (report) { return report.contract.id === campaign.signed?.contract.id; })
		? { ...campaign, signed: undefined } : campaign;
	const returnedFleet = campaign.sponsorship && departure.active ? returnLoaner(cleared) : cleared;
	const returned = advanceCalendarDay({ ...consumeContractSlots(recordPilotService(returnedFleet, results), results.map(function (report) { return report.contract; })),
		lastResult: results[0], lastOperationDay: reports,
		universe: { ...campaign.universe, boardDay: campaign.day + 1, boardVersion: 2 },
		active: undefined, deployed: undefined, liveTransportIds: undefined, liveTerms: undefined, committedCrew: undefined, boardReputation: { ...campaign.reputation }, boardRevision: campaign.boardRevision + 1,
	});
	// Compare the full day's territorial outcome at each affected planet. Two
	// local victories or opposing results should produce only one front notice.
	const reported = new Set<PlanetId>();
	const settled = results.map(function (report) {
		const planet = report.contract.planetId;
		if (report.contract.nonState || isCivilRelief(report.contract) || reported.has(planet)) return report;
		reported.add(planet);
		const front = dayFrontChange(departure, returned, planet);
		return front ? { ...report, front } : report;
	});
	const updated = returned.trackedLead && !trackedLead(returned) ? { ...returned, trackedLead: undefined } : returned;
	const previousMissions = missionHistory(departure).slice(0, Math.max(0, MISSION_HISTORY_LIMIT - settled.length));
	return { ...awardDistinctions(updated, settled), previousMissions, lastResult: settled[0], lastOperationDay: reports ? settled : undefined };
};

const finishOperations = function (campaign: Campaign, won: boolean, aborted: boolean, claim?: WarzoneClaim, b17Destroyed = false, salvagedBuild?: RigBuild): Campaign {
	const crew = campaign.committedCrew;
	if (!crew) return campaign;
	const live = campaign.active;
	const reports: CampaignResult[] = [];
	const damage = new Map<RigId, number>();
	let next = campaign;
	if (live) {
		const recorded = recordContract(next, live, won, aborted, { claim, b17Destroyed, salvagedBuild });
		reports.push(recorded.lastResult);
		next = recorded;
	}
	for (const sortie of crew) {
		const { contract, resolution } = sortie;
		const { objective, extraction, squad } = resolution;
		for (const { frameId, integrity } of squad) damage.set(frameId, integrity);
		const recorded = recordContract(next, contract, objective.passed && extraction.passed, false, sortie);
		reports.push(recorded.lastResult);
		next = recorded;
	}
	const applyDamage = function (fleet: CompanyState['fleet']) {
		return fleet.map(function (rig) { const integrity = damage.get(rig.frameId); return integrity === undefined ? rig : { ...rig, integrity }; });
	};
	return endDay(campaign, { ...next,
		fleet: applyDamage(next.fleet),
		...(next.carriers ? { carriers: next.carriers.map(function (carrier) { return { ...carrier, fleet: applyDamage(carrier.fleet) }; }) } : {}),
	}, reports);
};

export const commitOperations = function (campaign: Campaign): Campaign {
	const review = reviewOperations(campaign);
	const first = review.entries[0];
	if (!first || review.issues.length) return campaign;
	const live = review.entries.find(function (entry) { return entry.live; })?.operation;
	let next: Campaign = { ...campaign, operations: undefined };
	const ships = new Set<CarrierId>();
	for (const { operation } of review.entries) {
		if (ships.has(operation.shipId)) continue;
		ships.add(operation.shipId);
		next = updateCarrier(next, operation.shipId, function (company) { return { ...company, preferredLineup: operation.lineup }; });
	}
	if (live) {
		const lineup = [...live.lineup].sort(function (left, right) { return Number(right.pilotId === 'player') - Number(left.pilotId === 'player'); });
		next = beginDeployment({ ...next, active: live.contract, liveTerms: live.terms, lineup, liveTransportIds: live.transportIds });
		if (!next.deployed) return campaign;
	}
	const crew: CrewSortie[] = [];
	for (const { live, leaderId, operation: { contract, lineup, transportIds, shipId, terms } } of review.entries) {
		if (live) continue;
		const local = carrierCompany(campaign, shipId);
		if (!leaderId || !local) return campaign;
		const fee = deploymentFee(local, lineup);
		const account = shipAccount(next, shipId);
		if (fee > (account?.cash ?? next.credits)) return campaign;
		next = account ? withShipAccount(next, shipId, recordShipExpense(account, 'deployment', fee)) : { ...next, credits: next.credits - fee };
		crew.push({ shipId, ...(terms ? { terms } : {}), ...(shipId !== 'wayfarer' ? { payShipAccount: true } : {}), contract, transportIds, resolution: resolveCrew(local, contract, lineup, leaderId) });
	}
	crew.sort(function (left, right) { return left.contract.id.localeCompare(right.contract.id); });
	next = { ...next, committedCrew: crew, reputation: chargeHostility(campaign.reputation, review.entries.map(function (entry) { return entry.operation.contract; })),
		universe: commitBoard(campaign, live?.contract),
		...(live && storyUpdate(campaign, live.contract, 'launch')),
	};
	return live ? next : finishOperations(next, false, false);
};

const finishContract = function (campaign: Campaign, won: boolean, aborted: boolean, claim?: WarzoneClaim, b17Destroyed = false, salvagedBuild?: RigBuild): Campaign {
	const contract = campaign.active;
	if (!contract || campaign.boardRevision >= MAX_COUNT || campaign.day >= MAX_DAY) return campaign;
	if (campaign.committedCrew) return finishOperations(campaign, won, aborted, claim, b17Destroyed, salvagedBuild);
	return endDay(campaign, recordContract(campaign, contract, won, aborted, { claim, b17Destroyed, salvagedBuild }));
};

export const settleContract = function (campaign: Campaign, won: boolean, claim?: WarzoneClaim, b17Destroyed = false, salvagedBuild?: RigBuild): Campaign {
	return finishContract(campaign, won, false, claim, b17Destroyed, salvagedBuild);
};
export const abandonContract = function (campaign: Campaign): Campaign { return finishContract(campaign, false, true); };

const isReputation = function (value: unknown): value is Record<FactionId, number> {
	return object(value) && FACTION_IDS.every(function (id) { return isInteger(value[id], -100, 100); });
};

const isContract = function (value: unknown): value is Contract {
	if (!object(value)) return false;
	return typeof value['id'] === 'string' && value['id'].length <= 100 && isInteger(value['seed'], 0, 0xffffffff)
		&& isPlanetId(value['planetId']) && isMissionKind(value['kind']) && isFactionId(value['employer']) && isFactionId(value['opponent'])
		&& (value['id'].startsWith('brood:') ? value['employer'] === value['opponent'] && value['kind'] === 'assassination' && value['hostility'] === 0
			: value['id'].startsWith('lifeline:') ? value['employer'] === value['opponent'] && value['kind'] === 'recovery' && value['hostility'] === 0 && value['favor'] === 0
			: value['nonState'] !== undefined ? NON_STATE_FORCES.some(function (force) { return force === value['nonState']; })
				&& value['employer'] === value['opponent'] && value['hostility'] === 0 && value['strategy'] === undefined
			: value['employer'] !== value['opponent'])
		&& (value['expiresDay'] === undefined || isInteger(value['expiresDay'], 1, MAX_DAY + 30))
		&& (value['rosterVersion'] === undefined || value['rosterVersion'] === 2 && value['id'].startsWith(stockedPrefix))
		&& (value['postedUnder'] === undefined || isFactionId(value['postedUnder']))
		&& (value['reconciliation'] === undefined || value['reconciliation'] === true && value['nonState'] !== undefined && value['id'].startsWith('reconcile:'))
		&& typeof value['title'] === 'string' && value['title'].length <= 100 && typeof value['briefing'] === 'string' && value['briefing'].length <= 500
		&& isInteger(value['reward'], 0, 100_000) && isInteger(value['favor'], 0, 100) && isInteger(value['hostility'], 0, 100)
		&& isMissionTier(value['tier']) && isInteger(value['requiredReputation'], -100, 100)
		&& (value['kind'] !== 'escort' || value['fieldLayout'] === 'spread-sites' && (value['id'] === MERIDIAN_FREIGHT || value['id'].startsWith(stockedPrefix)))
		&& (value['forestApproach'] === undefined || value['forestApproach'] === true && getPlanet(value['planetId']).biome === 'forest' && value['fieldLayout'] === newFieldLayout(value['kind']))
		&& (value['standingPayPercent'] === undefined || value['id'].startsWith(postingPrefix) && isStandingPayPercent(value['standingPayPercent']))
		&& (value['strategy'] === undefined || value['id'].startsWith(postingPrefix) && isStrategicTerms(value['strategy'], { tier: value['tier'], kind: value['kind'] }))
		&& (value['risk'] === undefined || (value['strategy'] !== undefined || value['nonState'] !== undefined) && isContractRisk(value['risk'], value['reward']))
		&& (value['delayedTanks'] === undefined || value['delayedTanks'] === true && value['kind'] === 'defend' && value['strategy'] !== undefined)
		&& (value['duel'] === undefined || value['warzone'] === undefined && value['tier'] <= 2 && object(value['risk']) && value['risk']['zone'] === 'friendly')
		&& MISSION_VARIANTS.every(function ({ kind, flag }) {
			return value[flag] === undefined || value[flag] === true && value['kind'] === kind
				&& value['fieldLayout'] === 'spread-sites' && typeof value['id'] === 'string' && value['id'].startsWith(stockedPrefix);
		})
		&& (value['fieldLayout'] === undefined || isSavedFieldLayout(value['kind'], value['fieldLayout']) && (value['id'] === MERIDIAN_FREIGHT || value['id'].startsWith(postingPrefix)));
};

const isTerritoryResult = function (value: unknown, contract: Contract, won: boolean): value is TerritoryResult {
	const change = missionInfluenceDelta(contract.strategy?.impact, won);
	return object(value) && isInteger(value['employerDelta'], Math.min(0, change), Math.max(0, change))
		&& isInteger(value['opponentDelta'], Math.min(0, -change), Math.max(0, -change));
};
const isFrontChange = function (value: unknown): value is FrontChange {
	return object(value) && (value['ownerBefore'] === null || isFactionId(value['ownerBefore']))
		&& (value['ownerAfter'] === null || isFactionId(value['ownerAfter'])) && typeof value['wentQuiet'] === 'boolean'
		&& (value['ownerBefore'] !== value['ownerAfter'] || value['wentQuiet']);
};

const isResultLead = function (value: unknown, squad: unknown, fee: number): value is FieldLeadPayment {
	return object(value) && isPilotId(value['pilotId']) && isInteger(value['fee'], 0, fee)
		&& (value['pilotId'] === 'player' || value['fee'] === fee)
		&& isSortieSquad(squad) && squad.some(function (member) { return member.pilotId === value['pilotId']; });
};

const isResult = function (value: unknown): value is CampaignResult {
	if (!object(value) || !isContract(value['contract']) || value['shipId'] !== undefined && !isCarrierId(value['shipId'])) return false;
	const contract = value['contract'];
	if (contract.nonState && (value['territory'] !== undefined || value['diplomaticChanges'] !== undefined)) return false;
	if (value['transportIds'] !== undefined && !isTransportSelection(value['transportIds'])) return false;
	const crew = value['crew'];
	const squad = value['squad'];
	const fieldLead = value['fieldLead'];
	const won = value['won'];
	if (typeof won !== 'boolean' || fieldLead !== undefined && !isResultLead(fieldLead, squad, won ? fieldLeadFee(contract) : 0)) return false;
	const companyFee = fieldLead?.pilotId === 'player' ? fieldLead.fee : 0;
	const bonus = value['warzoneBonus'];
	let bonusPaid = 0;
	if (bonus !== undefined) {
		if (!won || !contract.warzone || crew !== undefined || !object(bonus) || !isWarzoneKills(bonus['kills'])) return false;
		const earned = warzoneBonus(bonus['kills']);
		if (earned <= 0 || !isInteger(bonus['paid'], 0, Math.min(MAX_CREDITS, earned))) return false;
		bonusPaid = bonus['paid'];
	}
	if (!validTermsReceipt(value['termsReceipt'], contract, won, squad)) return false;
	const gross = termsReward(contract, value['termsReceipt']) + companyFee + bonusPaid;
	const deduction = value['sponsorDeduction'];
	if (deduction !== undefined && (!won || crew || !isInteger(deduction, 1, maximumSponsorDeduction(gross, contract)))) return false;
	const maximumPay = gross - (deduction ?? 0);
	const changes = value['diplomaticChanges'];
	if (changes !== undefined && (!object(changes) || Object.entries(changes).some(function ([id, delta]) {
		return !isFactionId(id) || id === contract.employer || id === contract.opponent || !isInteger(delta, -3, 3);
	}))) return false;
	return typeof value['aborted'] === 'boolean' && !(won && value['aborted'])
		&& (value['territory'] === undefined ? contract.strategy === undefined : isTerritoryResult(value['territory'], contract, won))
		&& (value['front'] === undefined || value['territory'] !== undefined && isFrontChange(value['front']))
		&& isInteger(value['payout'], companyFee || bonusPaid ? maximumPay : 0, maximumPay) && isInteger(value['favor'], 0, contract.favor)
		&& (value['repairRepayment'] === undefined || isInteger(value['repairRepayment'], 1, repairRepaymentLimit(value['payout'])))
		&& isInteger(value['companyReputation'], won ? 0 : -getContractTier(contract).reputation, won ? 2 * getContractTier(contract).reputation : 0)
		&& (fieldLead === undefined || (fieldLead.pilotId === 'player') === (crew === undefined))
		&& (crew === undefined ? squad === undefined || isDeployedSquad(squad) : !value['aborted'] && !requiresCommander(contract) && isCrewChecks(crew)
			&& won === (crew.objective.passed && crew.extraction.passed) && isCrewSquad(squad, crew.extraction.passed))
		&& (won || value['payout'] === 0 && value['favor'] === 0) && isInteger(value['day'], 2, MAX_DAY);
};

const isCrewCheck = function (value: unknown): value is CrewCheck {
	return object(value) && isInteger(value['chance'], 0, 100) && isInteger(value['roll'], 1, 100) && value['passed'] === (value['roll'] <= value['chance']);
};

const isCrewChecks = function (value: unknown): value is Pick<CrewResolution, 'objective' | 'extraction'> {
	return object(value) && isCrewCheck(value['objective']) && isCrewCheck(value['extraction']);
};

const isCrewSquad = function (squad: unknown, extracted: boolean): squad is readonly DeployedPilot[] {
	return isSortieSquad(squad) && squad.every(function (member) { return member.pilotId !== 'player'; })
		&& (!extracted || squad.some(function (member) { return member.integrity > 0; }));
};

const isMissionRecord = function (value: unknown, campaign: Campaign): value is MissionRecord {
	if (!object(value) || !isInteger(value['day'], 2, campaign.day) || !isCarrierId(value['shipId'])) return false;
	const contract = value['contract'];
	if (!object(contract) || !isPlanetId(contract['planetId']) || !isMissionKind(contract['kind']) || !isMissionTier(contract['tier'])
		|| typeof contract['id'] !== 'string' || contract['id'].length > 100 || typeof contract['title'] !== 'string' || contract['title'].length > 100) return false;
	const won = value['outcome'] === 'won';
	const rep = getMissionTier(contract['tier']).reputation;
	if (!won && value['outcome'] !== 'failed' && value['outcome'] !== 'aborted'
		|| !isInteger(value['netPay'], 0, won ? MAX_CREDITS : 0) || !isInteger(value['companyReputation'], won ? 0 : -rep, won ? 2 * rep : 0)) return false;
	const squad = value['squad'], crew = value['crew'], lead = value['lead'];
	if (crew === undefined) return lead === undefined && (squad === undefined || isDeployedSquad(squad));
	if (!isCrewChecks(crew) || !isCrewSquad(squad, crew.extraction.passed) || value['outcome'] === 'aborted'
		|| won !== (crew.objective.passed && crew.extraction.passed)) return false;
	return lead === undefined || object(lead) && isPilotId(lead['pilotId']) && lead['pilotId'] !== 'player'
		&& squad.some(function (member) { return member.pilotId === lead['pilotId']; })
		&& isInteger(lead['wins'], Number(won), campaign.leadWins?.[lead['pilotId']] ?? 0);
};

const isPreviousMissions = function (value: unknown, campaign: Campaign): value is readonly MissionRecord[] {
	const latest = missionHistory(campaign);
	if (!Array.isArray(value) || value.length + latest.length > MISSION_HISTORY_LIMIT) return false;
	// Work backwards from the roster. The first retained mission can start
	// above zero after an upgrade or when older entries roll off the log.
	const next = new Map<PilotId, { wins: number; won: boolean }>();
	const consistentLead = function ({ lead, outcome }: MissionRecord) {
		if (!lead) return true;
		const { pilotId, wins } = lead;
		const later = next.get(pilotId);
		next.set(pilotId, { wins, won: outcome === 'won' });
		return later ? Math.min(MAX_PILOT_WINS, wins + Number(later.won)) === later.wins : wins === (campaign.leadWins?.[pilotId] ?? 0);
	};
	if (!latest.every(consistentLead)) return false;
	const seen = new Set<string>();
	let day = (campaign.lastResult?.day ?? 1) - 1;
	for (const entry of value) {
		if (!isMissionRecord(entry, campaign) || entry.day > day || !consistentLead(entry)) return false;
		day = entry.day;
		const key = day + '/' + entry.contract.id;
		if (seen.has(key)) return false;
		seen.add(key);
	}
	return true;
};

const isCrewSortie = function (value: unknown): value is CrewSortie {
	if (!object(value) || value['shipId'] !== undefined && !isCarrierId(value['shipId']) || !isContract(value['contract']) || requiresCommander(value['contract']) || !isTransportSelection(value['transportIds'])) return false;
	if (!validContractTerms(value['terms'], value['contract'])) return false;
	if (value['payShipAccount'] !== undefined && (value['payShipAccount'] !== true || !value['shipId'] || value['shipId'] === 'wayfarer')) return false;
	const resolution = value['resolution'];
	if (!object(resolution)) return false;
	const squad = resolution['squad'];
	const leaderId = resolution['leaderId'];
	return isCrewChecks(resolution) && isCrewSquad(squad, resolution.extraction.passed)
		&& (leaderId === undefined || squad.some(function (member) { return member.pilotId === leaderId; }));
};

const isLineup = function (value: unknown): value is readonly PilotAssignment[] {
	if (!Array.isArray(value) || value.length !== SQUAD_SIZE || !value.every(isAssignment)) return false;
	const pilots = value.flatMap(function (seat) { return seat.pilotId ? [seat.pilotId] : []; });
	const rigs = value.flatMap(function (seat) { return seat.frameId ? [seat.frameId] : []; });
	return new Set(pilots).size === pilots.length && new Set(rigs).size === rigs.length;
};

const isPlannedOperation = function (value: unknown): value is PlannedOperation {
	if (!object(value) || !isCarrierId(value['shipId']) || !isContract(value['contract']) || !isLineup(value['lineup'])
		|| !isTransportSelection(value['transportIds']) || value['manualTransportSelection'] !== undefined && value['manualTransportSelection'] !== true) return false;
	if (!validContractTerms(value['terms'], value['contract'])) return false;
	const leaderId = value['leaderId'];
	return leaderId === undefined || leaderId !== 'player' && value['lineup'].some(function (seat) { return seat.pilotId === leaderId && seat.frameId !== null; });
};

const isPilotWins = function (value: unknown): value is Partial<Record<PilotId, number>> {
	return object(value) && Object.entries(value).every(function ([id, wins]) { return isPilotId(id) && id !== 'player' && isInteger(wins, 0, MAX_PILOT_WINS); });
};

// Standing orders and historical reports can legitimately name pilots who left.
// Their registrations still belong to the same company's seeded hiring boards.
const validCompanyPilots = function (campaign: Campaign): boolean {
	const belongs = function (id: unknown) { return isCompanyPilotId(id, campaign); };
	const lineup = function (seats: readonly PilotAssignment[]) { return seats.every(function ({ pilotId }) { return pilotId === null || belongs(pilotId); }); };
	const report = function (result: CampaignResult | MissionRecord) {
		return (!result.shipId || result.shipId === 'wayfarer' || (campaign.carriers ?? []).some(function (ship) { return ship.id === result.shipId; }))
			&& (result.squad?.every(function (member) { return belongs(member.pilotId); }) ?? true);
	};
	const retired = retiredPilots(campaign);
	return [...campaign.pilots, ...(campaign.carriers ?? []).flatMap(function (ship) { return ship.pilots; })]
		.every(function (id) { return belongs(id) && !retired.has(id); })
		&& (campaign.relationships ?? []).every(function ({ a, b }) { return belongs(a) && belongs(b); })
		&& Object.keys(campaign.pilotWins ?? {}).every(belongs)
		&& Object.entries(campaign.leadWins ?? {}).every(function ([id, wins]) { return belongs(id) && wins !== undefined && wins <= (campaign.pilotWins?.[id] ?? 0); })
		&& lineup(campaign.preferredLineup ?? []) && (campaign.operations ?? []).every(function (op) { return lineup(op.lineup); })
		&& (!campaign.lastResult || report(campaign.lastResult)) && (campaign.lastOperationDay ?? []).every(report)
		&& (campaign.previousMissions ?? []).every(report);
};

const sameContract = function (saved: Contract, generated: Contract): boolean {
	// Authored copy can be revised while a pilot still has the original terms.
	const sameCopy = isAuthoredContract(generated) || saved.title === generated.title && saved.briefing === generated.briefing;
	return saved.id === generated.id && saved.seed === generated.seed && saved.planetId === generated.planetId && saved.kind === generated.kind
		&& saved.nonState === generated.nonState && saved.postedUnder === generated.postedUnder && saved.expiresDay === generated.expiresDay
		&& saved.reconciliation === generated.reconciliation && saved.employer === generated.employer && saved.opponent === generated.opponent && sameCopy
		&& saved.reward === generated.reward && saved.favor === generated.favor && saved.hostility === generated.hostility
		&& saved.standingPayPercent === generated.standingPayPercent
		&& saved.risk?.zone === generated.risk?.zone && saved.risk?.hazardPay === generated.risk?.hazardPay
		&& saved.tier === generated.tier && saved.requiredReputation === generated.requiredReputation && saved.fieldLayout === generated.fieldLayout
		&& saved.forestApproach === generated.forestApproach && saved.rosterVersion === generated.rosterVersion
		&& MISSION_VARIANTS.every(function ({ flag }) { return saved[flag] === generated[flag]; })
		&& saved.strategy?.role === generated.strategy?.role && saved.strategy?.impact === generated.strategy?.impact && saved.delayedTanks === generated.delayedTanks;
};

const parseUniverse = function (value: unknown, day: number): UniverseState | undefined {
	if (!object(value) || !isInteger(value['boardDay'], 1, day) || value['boardVersion'] !== 2
		|| !Array.isArray(value['influence']) || value['influence'].length > PLANETS.length * FACTION_IDS.length) return undefined;
	const influence: UniverseState['influence'][number][] = [];
	for (const entry of value['influence']) {
		if (!object(entry) || !isPlanetId(entry['planetId']) || !isFactionId(entry['factionId']) || !isInteger(entry['value'], -18, 18)
			|| influence.some(function (prior) { return prior.planetId === entry['planetId'] && prior.factionId === entry['factionId']; })) return undefined;
		influence.push({ planetId: entry['planetId'], factionId: entry['factionId'], value: entry['value'] });
	}
	const war = value['war'];
	if (!isFrontWar(war, day)) return undefined;
	const universe = { ...(war ? { war } : {}), influence, boardDay: value['boardDay'], boardVersion: value['boardVersion'] } satisfies UniverseState;
	const reserves = value['disruptedReserves'];
	if (reserves === undefined) return universe;
	if (!Array.isArray(reserves) || reserves.length > PLANETS.length * FACTION_IDS.length) return undefined;
	const disruptedReserves: DisruptedReserve[] = [];
	for (const reserve of reserves) {
		if (!object(reserve) || !isPlanetId(reserve['planetId']) || !isFactionId(reserve['factionId'])
			|| disruptedReserves.some(function (entry) { return entry.planetId === reserve['planetId'] && entry.factionId === reserve['factionId']; })) return undefined;
		disruptedReserves.push({ planetId: reserve['planetId'], factionId: reserve['factionId'] });
	}
	return { ...universe, disruptedReserves };
};

// Contracts persist their display copy alongside the signed terms. Update every
// copy before comparing an active job with the board or a regenerated patrol.
const restoreContractNames = function (contract: Contract): Contract {
	const title = contract.title === 'Meridian patrol' ? 'Drywell patrol' : contract.title;
	const briefing = contract.briefing
		.replaceAll('Meridian Exchange', 'Drywell Exchange').replaceAll('Ashen Covenant', 'Reactor Covenant')
		.replaceAll('Ashfall ', 'Scoria ').replaceAll('Vesper ', 'Tufa ').replaceAll('Ember ', 'Grit ')
		.replaceAll('at Kestrel ', 'at Bauxite ').replaceAll(' Deep.', ' Basin.').replaceAll(' Sound.', ' Ridge.')
		.replaceAll('Meridian', 'Drywell').replaceAll('Borealis', 'Coldbar').replaceAll('Cinder', 'Slagrun')
		.replaceAll('KESTREL', 'JACKLEG').replaceAll('WARDEN', 'RIVET').replaceAll('ROOK', 'RATCHET')
		.replaceAll('Kestrel', 'Jackleg').replaceAll('Warden’s Blackstep', 'Lockjaw’s Blackstep');
	return { ...contract, title, briefing };
};
const restorePostingNames = function <T extends { contract: Contract }>(entry: T) {
	return { ...entry, contract: restoreContractNames(entry.contract) };
};

const parseContractBoards = function (value: unknown, seed: number, day: number): readonly SystemContractBoard[] | undefined {
	if (!Array.isArray(value) || value.length > PLANETS.length) return undefined;
	const boards: SystemContractBoard[] = [];
	for (const entry of value) {
		if (!object(entry) || !isPlanetId(entry['planetId'])) return undefined;
		const planetId = entry['planetId'];
		const raw = entry['slots'];
		if (boards.some(function (board) { return board.planetId === planetId; })
			|| !Array.isArray(raw) || raw.length < 1 || raw.length > MAX_SAVED_BOARD_SLOTS) return undefined;
		const slots: ContractSlot[] = [];
		for (const slot of raw) {
			if (object(slot) && isInteger(slot['readyDay'], 1, day + MAX_SAVED_REFILL_DAYS)) {
				slots.push({ readyDay: slot['readyDay'] });
				continue;
			}
			if (!isContract(slot) || slot.planetId !== planetId || (!slot.strategy && !slot.nonState) || !slot.postedUnder || !slot.expiresDay || slot.delayedTanks !== undefined) return undefined;
			const postedDay = Number(slot.id.split(':')[4]);
			const term = slot.expiresDay - postedDay;
			if (!isInteger(postedDay, 1, day) || (slot.nonState ? term < 15 || term > 30 : term < 5 || term > 10) || slot.id !== stockedId(seed, planetId, postedDay, slots.length)) return undefined;
			slots.push(restoreContractNames(slot));
		}
		boards.push({ planetId, slots });
	}
	return boards;
};

const validTransportAgreements = function (campaign: Campaign): boolean {
	const reserved = new Set<TransportId>();
	const reserve = function (shipId: CarrierId, ids: readonly TransportId[], required?: number): boolean {
		const local = carrierCompany(campaign, shipId);
		if (!local) return false;
		const craft = local.transports.filter(function (hull) { return ids.includes(hull.id); });
		if (craft.length !== ids.length || required !== undefined && (ids.length > required || transportSeats(craft) < required)) return false;
		for (const id of ids) {
			if (reserved.has(id)) return false;
			reserved.add(id);
		}
		return true;
	};
	if (campaign.deployed ? !campaign.liveTransportIds || !reserve('wayfarer', campaign.liveTransportIds, 1 + campaign.deployed.wing.length)
		: campaign.liveTransportIds !== undefined) return false;
	return (campaign.committedCrew ?? []).every(function (sortie) { return reserve(sortie.shipId ?? 'wayfarer', sortie.transportIds, sortie.resolution.squad.length); })
		&& (campaign.operations ?? []).every(function (op) { return reserve(op.shipId, op.transportIds); });
};

// Validate the saved transaction, including the already-paid acceptance penalty.
export const parseSavedCompany = function (value: unknown): Campaign | undefined {
	try {
		if (!object(value) || value['version'] !== CAMPAIGN_VERSION || typeof value['introComplete'] !== 'boolean' || !isInteger(value['seed'], 0, 0xffffffff) || !isPlanetId(value['planetId'])
			|| !isInteger(value['day'], 1, MAX_DAY) || !isInteger(value['boardRevision'], 0, MAX_COUNT) || value['day'] < value['boardRevision'] + 1
			|| !isInteger(value['companyReputation'], 0, MAX_COMPANY_REPUTATION)
			|| !isInteger(value['credits'], 0, MAX_CREDITS) || value['upkeepOwed'] !== undefined && !isInteger(value['upkeepOwed'], 0, MAX_CREDITS)
			|| value['repairDebt'] !== undefined && !isInteger(value['repairDebt'], 0, MAX_CREDITS)
			|| value['launchCredit'] !== undefined && !isInteger(value['launchCredit'], 0, MAX_CREDITS)
			|| !isInteger(value['completed'], 0, MAX_COUNT) || !isInteger(value['failed'], 0, MAX_COUNT)
			|| value['completed'] + value['failed'] > Math.min(MAX_COUNT, value['boardRevision'] * MAX_FLEET_OPERATIONS) || !isReputation(value['reputation']) || !isReputation(value['boardReputation'])
			|| value['active'] !== undefined && !isContract(value['active']) || value['lastResult'] !== undefined && !isResult(value['lastResult'])) return undefined;
		const universe = parseUniverse(value['universe'], value['day']);
		if (!universe) return undefined;
		const contractBoards = parseContractBoards(value['contractBoards'], value['seed'], value['day']);
		if (!contractBoards) return undefined;
		const company = parseCompany(value, value['day'], value['active'] !== undefined);
		if (!company) return undefined;
		const transit = value['transit'];
		if (transit !== undefined && (!isCarrierTransit(transit) || !isValidTransitRoute(value['planetId'], transit) || value['active'])) return undefined;
		const operations = value['operations']; const committedCrew = value['committedCrew']; const lastOperationDay = value['lastOperationDay'];
		const liveTransportIds = value['liveTransportIds'];
		if (liveTransportIds !== undefined && !isTransportSelection(liveTransportIds)) return undefined;
		const preferredLineup = value['preferredLineup']; const pilotWins = value['pilotWins']; const leadWins = value['leadWins'];
		if (leadWins !== undefined && !isPilotWins(leadWins)) return undefined;
		const events = value['events']; const relationships = value['relationships'];
		if (events !== undefined && !isCompanyEventState(events, value['day']) || relationships !== undefined && !isPilotRelationships(relationships)) return undefined;
		if (preferredLineup !== undefined && !isLineup(preferredLineup) || pilotWins !== undefined && !isPilotWins(pilotWins)) return undefined;
		if (operations !== undefined && (!Array.isArray(operations) || operations.length > MAX_FLEET_OPERATIONS || !operations.every(isPlannedOperation)
			|| new Set(operations.map(function (entry) { return postingKey(entry.contract.id); })).size !== operations.length
			|| operations.filter(function (entry) { return requiresCommander(entry.contract); }).length > 1
			|| operations.length > 0 && value['active'] !== undefined)) return undefined;
		if (committedCrew !== undefined && (!Array.isArray(committedCrew) || committedCrew.length >= MAX_FLEET_OPERATIONS || !committedCrew.every(isCrewSortie)
			|| !value['active'] || !company.deployed || value['completed'] + value['failed'] + committedCrew.length + 1 > MAX_COUNT)) return undefined;
		if (lastOperationDay !== undefined && (!Array.isArray(lastOperationDay) || !lastOperationDay.length || lastOperationDay.length > MAX_FLEET_OPERATIONS || !lastOperationDay.every(isResult)
			|| lastOperationDay.filter(function (result) { return !result.crew; }).length > 1
			|| new Set(lastOperationDay.map(function (result) { return result.contract.id; })).size !== lastOperationDay.length
			|| lastOperationDay.some(function (result) { return result.day !== lastOperationDay[0]?.day; })
			|| JSON.stringify(lastOperationDay[0]) !== JSON.stringify(value['lastResult']))) return undefined;
		const mode = value['mode'];
		if (mode !== undefined && mode !== 'campaign' && mode !== 'career') return undefined;
		const story = parseChainProgress(value['story']);
		if (mode === 'campaign') {
			if (!story || story.completed.length > value['completed'] || !value['introComplete'] && (story.completed.length > 0 || story.committed)) return undefined;
		} else if (value['story'] !== undefined) return undefined;
		const signals = parseSignals(value['signals'] === undefined ? [] : value['signals'], story);
		if (!signals || signals.length && (!mode || !value['introComplete'])) return undefined;
		const companyName = value['companyName'];
		if (companyName !== undefined && (typeof companyName !== 'string' || !companyName.length || companyName.length > 32
			|| companyName !== companyName.trim() || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(companyName))) return undefined;
		const meridian = story?.id === 'meridian' && value['introComplete'] ? parseMeridianRecord(value['meridian'], story) : undefined;
		if (!meridian && (value['meridian'] !== undefined || story?.id === 'meridian' && value['introComplete'])) return undefined;
		const campaign: Campaign = {
			...company, version: CAMPAIGN_VERSION, introComplete: value['introComplete'], universe, seed: value['seed'], planetId: value['planetId'], day: value['day'], boardRevision: value['boardRevision'],
			credits: value['credits'], companyReputation: value['companyReputation'], completed: value['completed'], failed: value['failed'], reputation: { ...value['reputation'] },
			...(value['upkeepOwed'] === undefined ? {} : { upkeepOwed: value['upkeepOwed'] }),
			...(value['repairDebt'] === undefined ? {} : { repairDebt: value['repairDebt'] }),
			...(value['launchCredit'] === undefined ? {} : { launchCredit: value['launchCredit'] }),
			boardReputation: { ...value['boardReputation'] }, active: value['active'] && restoreContractNames(value['active']),
			lastResult: value['lastResult'] && restorePostingNames(value['lastResult']),
			contractBoards, ...(transit ? { transit } : {}), ...(liveTransportIds ? { liveTransportIds } : {}),
			...(operations ? { operations: operations.map(restorePostingNames) } : {}),
			...(committedCrew ? { committedCrew: committedCrew.map(restorePostingNames) } : {}),
			...(lastOperationDay ? { lastOperationDay: lastOperationDay.map(restorePostingNames) } : {}),
			...(preferredLineup ? { preferredLineup } : {}), ...(pilotWins ? { pilotWins } : {}), ...(leadWins ? { leadWins } : {}),
			...(events ? { events } : {}), ...(relationships ? { relationships } : {}),
			...(mode ? { mode } : {}), ...(story ? { story } : {}), ...(signals.length ? { signals } : {}),
			...(meridian ? { meridian } : {}), ...(companyName ? { companyName } : {}),
		};
		const signed = value['signed'];
		if (signed !== undefined) {
			if (!object(signed) || !isContract(signed['contract']) || !signed['contract'].postedUnder
				|| signed['withdrawn'] !== undefined && signed['withdrawn'] !== true) return undefined;
			const contract = restoreContractNames(signed['contract']);
			const posted = Number(contract.id.split(':')[4]);
			if (!isInteger(posted, 1, campaign.day) || ![0, 1, 2].some(function (slot) { return stockedId(campaign.seed, contract.planetId, posted, slot) === contract.id; })) return undefined;
			const original = contractBoards.find(function (board) { return board.planetId === contract.planetId; })?.slots.find(function (slot) { return 'id' in slot && slot.id === contract.id; });
			if (!signed['withdrawn'] && (!original || !('id' in original) || !(original.nonState ? sameContract(contract, original)
				: sameContract(contract, rateContract(original, false)) || sameContract(contract, rateContract(original, true))))) return undefined;
			const replacementId = signed['replacementId'];
			if (replacementId !== undefined && (!signed['withdrawn'] || typeof replacementId !== 'string' || !replacementId || replacementId === contract.id)) return undefined;
			const reservedFrom = signed['reservedFrom'], reservedUntil = signed['reservedUntil'];
			campaign.signed = { contract, ...(signed['withdrawn'] ? { withdrawn: true } : {}), ...(replacementId ? { replacementId } : {}) };
			if (reservedFrom !== undefined || reservedUntil !== undefined) {
				if (!isPlanetId(reservedFrom) || reservedFrom === contract.planetId || !isInteger(reservedUntil, 1, MAX_DAY)) return undefined;
				const arrival = reservedUntil - RESERVATION_PREP_DAYS;
				const departed = arrival - tripDays(reservedFrom, contract.planetId);
				if (signed['withdrawn'] && original || departed < posted || departed > campaign.day || !contract.expiresDay || departed >= contract.expiresDay
					|| campaign.day > reservedUntil && !signed['withdrawn'] && campaign.active?.id !== contract.id
					|| campaign.day < arrival && (replacementId || campaign.planetId !== reservedFrom || campaign.transit?.destination !== contract.planetId
						|| campaign.transit.remainingDays !== arrival - campaign.day)) return undefined;
				campaign.signed = { ...campaign.signed, reservedFrom, reservedUntil };
			}
			const replacementFrom = signed['replacementFrom'];
			if (replacementFrom !== undefined) {
				if (reservedFrom !== undefined || !isPlanetId(replacementFrom) || replacementFrom === contract.planetId
					|| campaign.day <= tripDays(replacementFrom, contract.planetId) || signed['withdrawn'] && original) return undefined;
				campaign.signed = { ...campaign.signed, replacementFrom };
			}
			if (replacementId) {
				const proposal = reservedOffer(campaign);
				if (!proposal || !comparableOffer(campaign.signed, proposal)) return undefined;
			}
		}
		if (value['peakReputation'] !== undefined) {
			if (!isInteger(value['peakReputation'], campaign.companyReputation, MAX_COMPANY_REPUTATION)) return undefined;
			campaign.peakReputation = value['peakReputation'];
		}
		if (value['sponsorship'] !== undefined) {
			if (!validSponsorship(value['sponsorship'], campaign)) return undefined;
			campaign.sponsorship = value['sponsorship'];
		}
		if (value['infestation'] !== undefined) {
			if (mode !== 'career' || !isInfestation(value['infestation'], campaign.day)) return undefined;
			campaign.infestation = value['infestation'];
		}
		if (value['history'] !== undefined) {
			if (!isCompanyHistory(value['history'], campaign.day)) return undefined;
			campaign.history = value['history'];
		}
		if (value['previousMissions'] !== undefined) {
			if (!isPreviousMissions(value['previousMissions'], campaign)) return undefined;
			campaign.previousMissions = value['previousMissions'];
		}
		const charter = value['charter'], delivery = value['yardDelivery'];
		if (charter !== undefined || delivery !== undefined) {
			if (mode !== 'career' || (charter !== 'recovered' && charter !== 'freeholds' && charter !== 'accord')
				|| campaign.completed < (charter === 'recovered' ? 1 : 2) || !object(delivery) || typeof delivery['rig'] !== 'boolean' || typeof delivery['pod'] !== 'boolean') return undefined;
			campaign.charter = charter;
			campaign.yardDelivery = { rig: delivery['rig'], pod: delivery['pod'] };
		}
		const yardWins = charter === undefined ? 0 : charter === 'recovered' ? 1 : 2;
		if (signals.length && storyProgress(campaign).reduce(function (wins, chain) { return wins + chain.completed.length; }, yardWins) > campaign.completed) return undefined;
		const tracked = value['trackedLead'];
		if (typeof tracked === 'string' && trackedLead({ ...campaign, trackedLead: tracked })) campaign.trackedLead = tracked;
		const carriers = parseCarriers(value['carriers'], campaign, value['commandDecisions'] !== undefined || value['factionPolicy'] !== undefined);
		if (!carriers) return undefined;
		if (meridian?.b17 !== 'recovered' && [campaign, ...carriers].some(function (ship) {
			return ship.fleet.some(function (rig) { return rig.frameId === B17_RIG_ID; });
		})) return undefined;
		if (value['carriers'] !== undefined) campaign.carriers = carriers;
		if (value['directives'] !== undefined) {
			const orders = parseDirectives(value['directives'], campaign);
			if (!orders) return undefined;
			campaign.directives = orders;
		}
		if (value['factionPolicy'] !== undefined) {
			const policy = parseFleetPolicy(value['factionPolicy'], campaign);
			if (!policy) return undefined;
			campaign.factionPolicy = policy;
		}
		if (value['commandDecisions'] !== undefined) {
			const decisions = parseCommandDecisions(value['commandDecisions'], campaign);
			if (!decisions) return undefined;
			campaign.commandDecisions = decisions;
		}
		if (value['fleetOrders'] !== undefined) {
			const orders = parseFleetOrders(value['fleetOrders'], campaign);
			if (!orders) return undefined;
			campaign.fleetOrders = orders;
		}
		if (campaign.signed?.reservedUntil && campaign.day < campaign.signed.reservedUntil - RESERVATION_PREP_DAYS) {
			const order = getFleetOrder(campaign, 'wayfarer');
			if (order?.kind !== 'travel' || !order.reserve) return undefined;
		}
		if (value['lastFleetActivity'] !== undefined) {
			const log = parseFleetActivity(value['lastFleetActivity'], campaign);
			if (!log) return undefined;
			campaign.lastFleetActivity = log;
		}
		if ((campaign.operations ?? []).some(function (op) {
			const local = carrierCompany(campaign, op.shipId);
			if (isAuthoredContract(op.contract) && (op.shipId !== 'wayfarer' || !storyOffers(campaign).some(function (step) { return sameContract(op.contract, step.contract); }))) return true;
			if (isMeridianPatrol(op.contract)) {
				const patrol = heldPatrol(campaign);
				if (op.shipId !== 'wayfarer' || !patrolAvailable(campaign) || !patrol || !sameContract(op.contract, patrol)) return true;
			}
			if (isLifeline(op.contract) && (op.shipId !== 'wayfarer' || !sameContract(op.contract, lifelineContract(campaign.seed, campaign.planetId)))) return true;
			if (isCharter(op.contract) && (op.shipId !== 'wayfarer' || !charterOffers(campaign, op.contract.planetId).some(function (offer) { return sameContract(op.contract, offer); }))) return true;
			return !local || reservedForWayfarer(campaign, op.shipId, op.contract.id) || carrierInTransit(campaign, op.shipId) || getFleetOrder(campaign, op.shipId) !== undefined || local.planetId !== op.contract.planetId
				|| op.lineup.some(function (seat) { return seat.pilotId !== null && !local.pilots.includes(seat.pilotId)
					|| seat.frameId !== null && !local.fleet.some(function (rig) { return rig.frameId === seat.frameId; }); });
		})) return undefined;
		if (value['liveTerms'] !== undefined) {
			if (!campaign.active || !company.deployed || !committedCrew || !validContractTerms(value['liveTerms'], campaign.active)) return undefined;
			campaign.liveTerms = value['liveTerms'];
		}
		if (value['pilotService'] !== undefined) {
			const service = parsePilotService(value['pilotService'], campaign);
			if (!service) return undefined;
			campaign.pilotService = service;
		}
		if (campaign.events?.pending && (!campaign.introComplete || !isPendingCompanyEventValid(campaign))) return undefined;
		if (!validCompanyPilots(campaign) || !validTransportAgreements(campaign)) return undefined;
		const result = campaign.lastResult;
		if (result && result.day > campaign.day) return undefined;
		if (result && isContainment(result.contract) && !campaign.infestation) return undefined;
		for (const report of campaign.lastOperationDay ?? (result ? [result] : [])) {
			if (isLifeline(report.contract) && (report.shipId && report.shipId !== 'wayfarer'
				|| report.territory || report.front || !sameContract(report.contract, lifelineContract(campaign.seed, report.contract.planetId)))) return undefined;
		}
		if (result && isCharter(result.contract)) {
			const agreed = yardContract(result.contract.id);
			if (!agreed || !sameContract(result.contract, agreed) || mode !== 'career' || result.crew
				|| result.shipId && result.shipId !== 'wayfarer') return undefined;
			const expected = agreed.id === 'charter:recovery' ? (result.won ? 'recovered' : undefined)
				: result.won ? agreed.employer : 'recovered';
			if (campaign.charter !== expected) return undefined;
		}
		if (result && isAuthoredContract(result.contract)) {
			const story = storyFor(campaign, result.contract);
			if (!story) return undefined;
			const { progress, step } = story;
			const reported = result.won ? progress.completed.at(-1) : progress.committed;
			if (reported !== result.contract.id || !sameContract(result.contract, step.contract)) return undefined;
		}
		const active = campaign.active;
		const contracts = active ? [active, ...(committedCrew?.map(function (sortie) { return sortie.contract; }) ?? [])] : [];
		const expectedReputation = chargeHostility(campaign.boardReputation, contracts);
		if (!FACTION_IDS.every(function (id) { return campaign.reputation[id] === expectedReputation[id]; })) return undefined;
		if (active) {
			if (campaign.day >= MAX_DAY || campaign.boardRevision >= MAX_COUNT || getFleetOrder(campaign, 'wayfarer')) return undefined;
			if (isAuthoredContract(active) && storyFor(campaign, active)?.progress.committed !== active.id) return undefined;
			if (!requiresCommander(active) && !isContainment(active) && !contractBoards.some(function (board) { return board.planetId === campaign.planetId; })) return undefined;
			// A signed relief job stays valid if repairs, funds or the front change before launch.
			const generated = isLifeline(active) ? lifelineContract(campaign.seed, campaign.planetId)
				: isContainment(active) ? signedHunt(campaign, active) : findPosting(campaign, active.id);
			if (!generated || !sameContract(active, generated) || !meetsContractTerms({ ...campaign, day: campaign.universe.boardDay, reputation: campaign.boardReputation }, active)) return undefined;
			campaign.active = generated;
		}
		if (committedCrew) {
			const squad = [...(deployedSquad(company.deployed) ?? []), ...committedCrew.flatMap(function (sortie) { return sortie.resolution.squad; })];
			if (new Set(contracts.map(function (contract) { return contract.id; })).size !== contracts.length
				|| new Set(squad.map(function (member) { return member.pilotId; })).size !== squad.length || new Set(squad.map(function (member) { return member.frameId; })).size !== squad.length
				|| committedCrew.some(function ({ contract, resolution, shipId = 'wayfarer' }) {
					if (shipId !== 'wayfarer' && isLocalDispatch(contract) || reservedForWayfarer(campaign, shipId, contract.id)) return true;
					const local = carrierCompany(campaign, shipId);
					const posting = findPosting(campaign, contract.id, contract.planetId);
					return !local || local.planetId !== contract.planetId || carrierInTransit(campaign, shipId) || getFleetOrder(campaign, shipId) !== undefined
						|| !isContainment(contract) && !contractBoards.some(function (board) { return board.planetId === contract.planetId; }) || !posting || !sameContract(contract, posting) || !meetsContractTerms({ ...campaign, day: campaign.universe.boardDay, reputation: campaign.boardReputation }, contract)
						|| resolution.squad.some(function (member) {
							return !local.pilots.includes(member.pilotId) || deploymentIssue(local, member.frameId) !== undefined
								|| local.fleet.find(function (rig) { return rig.frameId === member.frameId; })?.integrity !== member.startingIntegrity;
						});
				})) return undefined;
		}
		return reserveReplacement(campaign);
	} catch { return undefined; }
};

export const parseCampaign = function (raw: string | null): Campaign {
	if (raw) {
		try { return parseSavedCompany(JSON.parse(raw)) ?? createCampaign(); } catch { /* Start fresh for invalid JSON. */ }
	}
	return createCampaign();
};

export { readCampaign, saveCampaign } from './company-saves';
