import { LOCAL_SHIP_FUNDS, shipAccount, recordShipRevenue, withShipAccount, type LocalShipFunds } from './ship-finances';
import { companyRank, FIRST_RIG_TIER, getContractTier, getPostingTiers, isMissionTier, MAX_COMPANY_REPUTATION, missionTierPressure, usesLegacyMissionTiers } from './reputation';
import { defenseFieldsTanks } from './missions';
import { ACQUISITION_SECONDS, acquisitionSeconds, isSavedFieldLayout, newFieldLayout } from './mission-layout-policy';
import type { Contract, FactionId, MissionKind, PlanetId } from './campaign-types';
import type { MissionTier } from './reputation';
import { createMeridianProgress, createOpeningProgress, getAuthoredStep, getChainStatus, isAuthoredContract, MERIDIAN_FREIGHT, parseChainProgress, type ChainProgress } from './contract-chains';
import { parseMeridianRecord, settleMeridian, type MeridianRecord } from './meridian-company';
export { recordMeridianEscape, resolveBlackstepSalvage } from './meridian-company';
import { createUniverse, dayFrontChange, FACTION_IDS, getJumpRoute, JUMP_FARE_PER_LEG, tripDays, getPlanet, getSystemIntel, getSystemScores, isPlanetId, missionInfluenceDelta, mixSeed, PLANETS, settleMissionTerritory, systemIntelFromScores, type DisruptedReserve, type FrontChange, type TerritoryResult, type UniverseState } from './universe';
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
import { getPilot, isCompanyPilotId, isPilotId, MAX_PILOT_WINS, recordPilotWins, rememberSavedRecruits, SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { carrierCompany, carrierInTransit, isCarrierId, isCarrierTransit, isValidTransitRoute, parseCarriers, updateCarrier, type Carrier, type CarrierId, type CarrierTransit } from './carriers';
import { advanceFleetDays, parseCommandDecisions } from './fleet-day';
import type { CommandDecision } from './autonomous-command';
import { contractPolicyIssue, parseFleetPolicy, type FleetPolicy } from './fleet-policy';
import { fleetOrderIssue, getFleetOrder, parseFleetActivity, parseFleetOrders, setFleetOrder, type FleetActivity, type FleetOrder } from './fleet-orders';
import { isTransportId, minimumTransportComplement, transportSeats, type OwnedTransport, type TransportId } from './transports';
import { B17_RIG_ID, rigName, type RigId } from './rigs';

import { advanceInfestation, containmentOffer, isContainment, isInfestation, resolveContainment, signedHunt, type Infestation } from './infestation';
import { parseDirectives, type Directives } from './command-priority';
import { awardDistinctions, isCompanyHistory, type CompanyFirst } from './company-records';
import { charterOffers, isCharter, settleCharter, yardContract, type Charter } from './charter';
import { isCivilRelief, isLifeline, lifelineContract } from './lifeline';
import { advanceFronts, isFrontWar, offensives } from './fronts';
import { parsePilotService, recordPilotService, type PilotService } from './pilot-service';
import { settleTerms, termsReward, validContractTerms, validTermsReceipt, type ContractTerms, type TermsReceipt } from './contract-terms';

export interface FactionDefinition {
	id: FactionId;
	name: string;
	shortName: string;
	description: string;
	color: string;
}

const factionDefinitions: Readonly<Record<FactionId, FactionDefinition>> = {
	freeholds: { id: 'freeholds', name: 'Frontier Freeholds', shortName: 'FREEHOLDS', description: 'Independent settlements defending water, farmland, and the right to govern themselves.', color: '#92ceb4' },
	combine: { id: 'combine', name: 'Ferric Combine', shortName: 'COMBINE', description: 'An industrial consortium that treats every mine, transit lane, and garrison as an investment.', color: '#e4ae74' },
	accord: { id: 'accord', name: 'Signal Accord', shortName: 'ACCORD', description: 'A network of orbital stations protecting communication routes and its own expanding influence.', color: '#a8bce8' },
};

export const FACTIONS: readonly FactionDefinition[] = Object.values(factionDefinitions);
export const getFaction = function (id: FactionId): FactionDefinition { return factionDefinitions[id]; };

interface FieldLeadPayment {
	pilotId: PilotId;
	fee: number;
}

export interface CampaignResult {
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
	infestation?: Infestation;
	directives?: Directives;
	history?: readonly CompanyFirst[];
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
	version: 8;
	introComplete: boolean;
	mode?: 'campaign' | 'career';
	story?: ChainProgress;
	meridian?: MeridianRecord;
	companyName?: string;
	universe: UniverseState;
	seed: number;
	planetId: PlanetId;
	day: number;
	boardRevision: number;
	/** Absent on legacy companies until their outstanding agreements are resolved. */
	contractBoards?: readonly SystemContractBoard[];
	credits: number;
	upkeepOwed?: number;
	repairDebt?: number;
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

const CAMPAIGN_VERSION = 8;
export const CAMPAIGN_STORAGE_KEY = `heavy-rig:campaign:v${CAMPAIGN_VERSION}`;
const postingPrefix = 'mission:';
const stockedPrefix = `${postingPrefix}stock:`;
const MIN_REFILL_DAYS = 4;
const MAX_REFILL_DAYS = 6;
// Save format bounds are independent of balance tuning for new postings.
const MAX_SAVED_BOARD_SLOTS = 3;
const MAX_SAVED_REFILL_DAYS = 365;
const postingKey = function (id: string): string { return id.startsWith(postingPrefix) ? id.slice(postingPrefix.length) : id; };
const LEGACY_MISSION_KINDS = ['defend', 'demolition', 'assassination', 'clearance', 'raid', 'recovery', 'acquisition'] as const;
export const MISSION_KINDS: readonly MissionKind[] = [...LEGACY_MISSION_KINDS, 'escort'];
const MAX_COUNT = 1_000_000;
const LEGACY_LOCAL_OPERATIONS = LEGACY_MISSION_KINDS.length + 1;
// Count distinct posting identities across the chart, including the unstocked
// boards still used by companies finishing pre-migration agreements.
const MAX_FLEET_OPERATIONS = PLANETS.length * MISSION_KINDS.length * getPostingTiers(false).length + 1;
export const MAX_CREDITS = 1_000_000_000_000;
export const STARTING_CREDITS = 750;
export const fieldLeadFee = function (contract: Contract): number { return Math.round(contract.reward / 4); };
const repairRepaymentLimit = function (payout: number): number { return Math.floor(payout / 4); };
const isInteger = function (value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
};
const object = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
const isFactionId = function (value: unknown): value is FactionId { return value === 'freeholds' || value === 'combine' || value === 'accord'; };
const isMissionKind = function (value: unknown): value is MissionKind { return value === 'defend' || value === 'demolition' || value === 'assassination' || value === 'clearance' || value === 'raid' || value === 'recovery' || value === 'acquisition' || value === 'escort'; };
export const boundedReputation = function (value: number) { return Math.max(-100, Math.min(100, value)); };
const zeroReputation = function (): Record<FactionId, number> { return { freeholds: 0, combine: 0, accord: 0 }; };
const freshSeed = function () {
	try { return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1; } catch { return Date.now() >>> 0; }
};

export const createCampaign = function (seed?: number, mode?: Campaign['mode']): Campaign {
	return {
		...createCompany(), version: CAMPAIGN_VERSION, introComplete: false, universe: createUniverse(), seed: isInteger(seed, 0, 0xffffffff) ? seed : freshSeed(), planetId: 'meridian', day: 1, boardRevision: 0,
		credits: STARTING_CREDITS, companyReputation: 0, completed: 0, failed: 0, reputation: zeroReputation(), boardReputation: zeroReputation(), active: undefined, lastResult: undefined,
		...(mode ? { mode, introComplete: mode === 'career' } : {}),
		...(mode === 'campaign' ? { story: createOpeningProgress() } : {}),
	};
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
export const contractCopy = function (kind: MissionKind, tier: MissionTier, legacy = false,
	layout: Pick<Contract, 'fieldLayout'> = { fieldLayout: newFieldLayout(kind) }): Readonly<{ title: string; briefing: string; reward: number }> {
	const copy = CONTRACT_COPY[kind];
	const briefing = !legacy && layout.fieldLayout === 'spread-sites' && kind !== 'defend' ? spreadBriefings[kind] : copy.briefing;
	return { ...copy, briefing: kind === 'assassination' && !legacy
		? briefing.replace('command frame', tier < FIRST_RIG_TIER ? 'command vehicle' : 'command rig') : briefing };
};

const contractPay = function (kind: MissionKind, tierMultiplier: number, employerStanding: number, legacy: boolean) {
	const base = CONTRACT_COPY[kind].reward * tierMultiplier;
	// Reproduce old agreements exactly when validating an in-progress save.
	if (legacy) return { reward: Math.round(base * (1 + employerStanding * .0025)) };
	const standingPayPercent = factionStanding(employerStanding).payPercent;
	return { reward: priceAtPercent(base, standingPayPercent), standingPayPercent };
};

// A board is a pure function of its campaign seed and revision. Acceptance keeps
// its reputation snapshot, so posting terms cannot move after the pilot agrees.
const getContractTemplates = function (campaign: Campaign, planetId: PlanetId, legacy: boolean, agreed: readonly (Contract | undefined)[]): Contract[] {
	const planetIndex = ['meridian', 'cinder', 'borealis'].indexOf(planetId);
	const wooded = !legacy && getPlanet(planetId).biome === 'forest';
	const boardSeed = mixSeed(mixSeed(campaign.seed, campaign.boardRevision + 1), planetIndex + 1);
	return getPostingTiers(legacy).flatMap(function (level) {
		const kinds = legacy || !campaign.contractBoards ? LEGACY_MISSION_KINDS : MISSION_KINDS;
		return kinds.map(function (kind, index) {
			const seed = mixSeed(mixSeed(boardSeed, level.tier), index + 1);
			const employerIndex = (boardSeed + index) % FACTION_IDS.length;
			const employer = FACTION_IDS[employerIndex] ?? 'freeholds';
			const opponent = FACTION_IDS[(employerIndex + 1 + seed % 2) % FACTION_IDS.length] ?? 'combine';
			const tier = level.tier;
			const id = `${legacy ? '' : postingPrefix}${campaign.seed}-${campaign.boardRevision}-${planetId}-${kind}-${tier}`;
			const saved = agreed.find(function (entry) { return entry?.id === id; });
			// An absent layout is part of an old agreement, including its four-minute beacon deadline.
			const fieldLayout = legacy ? undefined : saved ? saved.fieldLayout : newFieldLayout(kind);
			const forestApproach = saved ? saved.forestApproach : wooded;
			const contract = { id, seed, planetId, kind, employer, opponent, tier, ...(fieldLayout ? { fieldLayout } : {}),
				...(forestApproach ? { forestApproach: true as const } : {}) };
			const copy = contractCopy(kind, tier, legacy, contract);
			const pay = contractPay(kind, level.reward, campaign.boardReputation[employer], legacy || Boolean(saved && saved.standingPayPercent === undefined));
			const standingChange = Math.round(missionTierPressure(contract) * 2);
			return {
				...contract, ...pay, title: copy.title, briefing: copy.briefing, favor: 8 + standingChange, hostility: 6 + standingChange,
				requiredReputation: level.standing,
			};
		});
	});
};

// Accepted postings retain their front snapshot. Unaccepted work follows the
// live front, including after Engineering advances the calendar.
const getFrontContracts = function (campaign: Campaign, planetId: PlanetId, legacy: boolean, agreed: readonly (Contract | undefined)[]): Contract[] {
	if (campaign.universe.boardVersion === 1) return getContractTemplates(campaign, planetId, legacy, agreed);
	const scores = getSystemScores({ ...campaign, day: campaign.active ? campaign.universe.boardDay : campaign.day }, planetId);
	const intel = systemIntelFromScores(scores);
	const [holder, challenger] = intel.participants;
	if (!intel.conflict || !holder || !challenger) return [];
	return getContractTemplates(campaign, planetId, legacy, agreed).map(function (contract) {
		// Keep the original four kinds on their historical faction parity at every tier.
		const index = (contract.tier - 1) * 4 + MISSION_KINDS.indexOf(contract.kind);
		const employer = contract.kind === 'defend' || index % 2 === 1 ? holder : challenger;
		const opponent = employer === holder ? challenger : holder;
		const employerLead = intel.owner ? scores[employer] - scores[opponent] : 0;
		// Agreed contracts from before territorial risk keep their original payout and garrison.
		const saved = agreed.find(function (entry) { return entry?.id === contract.id; });
		const pay = contractPay(contract.kind, getContractTier(contract).reward, campaign.boardReputation[employer], contract.standingPayPercent === undefined);
		const risk = legacy || (saved && !saved.risk) ? undefined : quoteContractRisk(employerLead, pay.reward);
		const faction = getFaction(employer); const rival = getFaction(opponent);
		const asset = employer === 'freeholds' ? 'settlement water routes' : employer === 'combine' ? 'ore processing network' : 'orbital relay network';
		const context = contract.kind === 'defend' ? `${faction.name} needs its ${asset} protected from a ${rival.name} assault.`
			: contract.kind === 'demolition' ? `${faction.name} is disrupting ${rival.name} supply operations on this front.`
			: contract.kind === 'assassination' ? `${faction.name} has identified a ${rival.name} commander coordinating the local offensive.`
			: contract.kind === 'escort' ? `${faction.name} has a freight column crossing roads threatened by ${rival.name}.`
			: contract.kind === 'raid' ? `${faction.name} is targeting three ${rival.name} supply sites.`
			: contract.kind === 'recovery' ? `${faction.name} needs data recovered from territory guarded by ${rival.name}.`
			: contract.kind === 'acquisition' ? `${faction.name} needs targeting beacons established for a strike on ${rival.name}.`
			: `${faction.name} needs ${rival.name} patrols cleared from the contested approaches.`;
		return { ...contract, ...pay, employer, opponent,
			seed: mixSeed(contract.seed, PLANETS.findIndex(function (world) { return world.id === planetId; }) + 1),
			reward: pay.reward + (risk?.hazardPay ?? 0), ...(risk ? { risk } : {}),
			briefing: `${context} ${contract.briefing}`,
		};
	});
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
const getBoardContracts = function (campaign: Campaign, planetId: PlanetId, legacy: boolean): Contract[] {
	const agreed = [campaign.active, ...(campaign.operations ?? []).map(function (op) { return op.contract; }),
		...(campaign.committedCrew ?? []).map(function (sortie) { return sortie.contract; })];
	const postings = getFrontContracts(campaign, planetId, legacy, agreed);
	if (legacy) return postings;
	return postings.map(function (contract): Contract {
		const saved = agreed.find(function (entry) { return entry?.id === contract.id; });
		if (saved && !saved.strategy && sameContract(saved, contract)) return contract;
		return rateContract(contract, hasDisruptedReserve(campaign, contract));
	});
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
export const meetsContractTerms = function (campaign: Campaign, contract: Contract): boolean {
	return (isContainment(contract) || companyRank(campaign) >= getContractTier(contract).rank) && campaign.reputation[contract.employer] >= contract.requiredReputation;
};
const refreshSystemBoard = function (campaign: Campaign, planetId: PlanetId, previous: SystemContractBoard | undefined): SystemContractBoard | undefined {
	// Keeping an accepted posting's board snapshot also keeps its settlement and reload atomic.
	if (previous && campaign.active && (campaign.active.planetId === planetId || campaign.committedCrew?.some(function (sortie) { return sortie.contract.planetId === planetId; }))) return previous;
	const intel = getSystemIntel(campaign, planetId);
	if (!intel.conflict && !previous) return undefined;
	const capacity = previous?.slots.length ?? boardCapacity(campaign.seed, planetId);
	const slots = (previous?.slots ?? Array.from({ length: capacity }, function () { return { readyDay: campaign.day }; }))
		.map(function (slot): ContractSlot {
			if ('readyDay' in slot) return slot;
			return intel.conflict && intel.participants.includes(slot.employer) && intel.participants.includes(slot.opponent)
				&& meetsContractTerms(campaign, slot) ? slot : { readyDay: campaign.day };
		});
	if (!intel.conflict || !slots.some(function (slot) { return 'readyDay' in slot && slot.readyDay <= campaign.day; })) return { planetId, slots };

	// Use the existing mission and territorial quote generation, but give each slot
	// its own identity. Travel and market revisions never change an open offer.
	const context = { ...campaign, active: undefined, boardRevision: campaign.day, boardReputation: campaign.reputation,
		universe: { ...campaign.universe, boardVersion: 2 } } satisfies Campaign;
	const eligible = getFrontContracts(context, planetId, false, []).filter(function (contract) { return meetsContractTerms(campaign, contract); });
	const takenKinds = new Set(slots.flatMap(function (slot) { return 'kind' in slot ? [slot.kind] : []; }));
	const systemSeed = boardSeedFor(campaign.seed, planetId);
	const offensive = offensives(campaign).find(function (order) { return order.planetId === planetId; });
	const represented = new Set(slots.flatMap(function (slot) { return 'employer' in slot ? [slot.employer] : []; }));
	return { planetId, slots: slots.map(function (slot, index): ContractSlot {
		if (!('readyDay' in slot) || slot.readyDay > campaign.day) return slot;
		const pool = eligible.filter(function (contract) { return !takenKinds.has(contract.kind); });
		const choices = pool.length ? pool : eligible;
		const highest = choices.reduce(function (tier, contract) { return Math.max(tier, contract.tier); }, 1);
		const band = choices.filter(function (contract) {
			return index === 0 && capacity > 1 && highest > 1 ? contract.tier < highest
				: index < 2 ? contract.tier === highest : true;
		});
		const roll = mixSeed(mixSeed(systemSeed, campaign.day), index + 1);
		const priority = offensive && offensive.deadline - campaign.day <= 12 && represented.size > 0 && [offensive.attacker, offensive.defender].find(function (side) { return !represented.has(side); });
		const bids = priority ? band.filter(function (offer) { return offer.employer === priority; }) : [];
		const rolled = bids.length ? bids[roll % bids.length] : band[roll % band.length];
		// An opening Career board offers a light opponent. Keep an existing
		// sweep or Warzone roll, and never replace a stocked or accepted offer.
		const duel = !previous && campaign.mode === 'career' && campaign.day === 1 && planetId === 'meridian'
			&& index === 1 && rolled?.kind !== 'clearance' && !takenKinds.has('clearance')
			? band.find(function (offer) { return offer.kind === 'clearance' && offer.tier === 1 && offer.risk?.zone === 'friendly'; }) : undefined;
		const selected = duel ?? rolled;
		if (!selected) return slot;
		represented.add(selected.employer);
		takenKinds.add(selected.kind);
		const posting = { ...selected, id: stockedId(campaign.seed, planetId, campaign.day, index), strategy: strategicTerms(selected) };
		return quoteBoardVariant(posting, Boolean(duel));
	}) };
};
const systemBoard = function (campaign: Campaign, planetId: PlanetId): SystemContractBoard | undefined {
	return refreshSystemBoard(campaign, planetId, campaign.contractBoards?.find(function (board) { return board.planetId === planetId; }));
};
export const ensureContractBoard = function (campaign: Campaign, planetId: PlanetId): Campaign {
	if (!campaign.contractBoards || campaign.contractBoards.some(function (board) { return board.planetId === planetId; })) return campaign;
	const board = systemBoard(campaign, planetId);
	return board ? { ...campaign, contractBoards: [...campaign.contractBoards, board] } : campaign;
};

export const refreshContractBoards = function (campaign: Campaign): Campaign {
	if (!campaign.contractBoards) return campaign;
	const systems = new Set([campaign.planetId, ...(campaign.carriers ?? []).map(function (ship) { return ship.planetId; }), ...campaign.contractBoards.map(function (board) { return board.planetId; })]);
	const contractBoards = [...systems].flatMap(function (planetId) {
		const board = systemBoard(campaign, planetId);
		return board ? [board] : [];
	});
	return { ...campaign, contractBoards };
};
export const enableContractBoards = function (campaign: Campaign): Campaign {
	if (!campaign.contractBoards && (campaign.active || campaign.deployed || campaign.operations?.length || campaign.committedCrew?.length)) return campaign;
	const universe = campaign.universe.war ? campaign.universe : advanceFronts(campaign, campaign.day);
	const enabled = campaign.contractBoards ? (universe === campaign.universe ? campaign : { ...campaign, universe })
		: refreshContractBoards({ ...campaign, contractBoards: [], universe: { ...universe, boardVersion: 2, boardDay: campaign.day } });
	if (enabled.infestation) return enabled;
	const infestation = advanceInfestation(enabled, enabled.day);
	return infestation ? { ...enabled, infestation } : enabled;
};
export const nextContractPostingDay = function (campaign: Campaign, planetId: PlanetId = campaign.planetId): number | undefined {
	if (!campaign.contractBoards || !getSystemIntel(campaign, planetId).conflict) return undefined;
	return systemBoard(campaign, planetId)?.slots.reduce<number | undefined>(function (next, slot) {
		return 'readyDay' in slot && slot.readyDay > campaign.day && (next === undefined || slot.readyDay < next) ? slot.readyDay : next;
	}, undefined);
};
const consumeContractSlots = function (campaign: Campaign, spent: readonly Contract[]): Campaign {
	if (!campaign.contractBoards || !spent.length) return campaign;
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
export const getContracts = function (campaign: Campaign, planetId: PlanetId = campaign.planetId): Contract[] {
	if (campaign.contractBoards) {
		const hunt = containmentOffer(campaign, planetId);
		const jobs = systemBoard(campaign, planetId)?.slots.flatMap(function (slot) {
			return 'readyDay' in slot ? [] : [rateContract(slot, hasDisruptedReserve(campaign, slot))];
		}) ?? [];
		return hunt ? [hunt, ...jobs] : jobs;
	}
	return getBoardContracts(campaign, planetId, false);
};

export const getTransmission = function (campaign: Campaign) {
	return getChainStatus(campaign.mode === 'campaign' && campaign.introComplete ? campaign.story : undefined);
};

export const requiresCommander = function (contract: Contract) {
	return isAuthoredContract(contract) || isCharter(contract) || isLifeline(contract);
};

// The fallback belongs to the stranded flagship, never a remote board or an
// autonomous carrier. Count only work that the Wayfarer can actually take.
export const localRecovery = function (campaign: Campaign) {
	if (!campaign.contractBoards || campaign.transit || campaign.active || getFleetOrder(campaign, 'wayfarer')?.kind === 'travel') return;
	const { credits, planetId } = campaign;
	const story = getTransmission(campaign)?.offers ?? [];
	const eligible = function (contract: Contract) {
		return meetsContractTerms(campaign, contract) && !contractPolicyIssue(campaign, 'wayfarer', contract);
	};
	const hasWork = function (id: PlanetId) {
		return charterOffers(campaign, id).some(eligible)
			|| story.some(function ({ contract }) { return contract.planetId === id && eligible(contract); })
			|| getContracts(campaign, id).some(eligible);
	};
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

const findPosting = function (campaign: Campaign, id: string, legacy = false, planetId = campaign.planetId): Contract | undefined {
	if (id.startsWith('lifeline:') && planetId === campaign.planetId) {
		const job = lifelineOffer(campaign);
		return job?.id === id ? job : undefined;
	}
	if (id.startsWith('charter:')) return charterOffers(campaign, planetId).find(function (offer) { return offer.id === id; });
	const story = getTransmission(campaign)?.offers.find(function (step) {
		return step.contract.id === id && step.contract.planetId === planetId;
	});
	return story ? { ...story.contract } : (legacy && !campaign.contractBoards ? getBoardContracts(campaign, planetId, true) : getContracts(campaign, planetId))
		.find(function (posted) { return posted.id === id; });
};

export const canAcceptContract = function (campaign: Campaign, contract: Contract, shipId: CarrierId = 'wayfarer'): boolean {
	const local = carrierCompany(campaign, shipId);
	const order = getFleetOrder(campaign, shipId);
	return local !== undefined && !carrierInTransit(campaign, shipId) && (!order || order.kind === 'hold' && isLifeline(contract))
		&& !campaign.events?.pending && !campaign.active && !campaign.deployed && campaign.boardRevision < MAX_COUNT && campaign.day < MAX_DAY
		&& !contractPolicyIssue(campaign, shipId, contract) && meetsContractTerms(campaign, contract) && contract.planetId === local.planetId
		&& Boolean(findPosting(campaign, contract.id, false, local.planetId));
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
		...(isLifeline(contract) ? setFleetOrder(campaign, 'wayfarer', undefined) : campaign),
		universe: commitBoard(campaign, contract), active: contract,
		reputation: { ...campaign.reputation, [contract.opponent]: boundedReputation(campaign.reputation[contract.opponent] - contract.hostility) },
		...(campaign.story && isAuthoredContract(contract) ? { story: { ...campaign.story, committed: contract.id } } : {}),
	};
};

export const forecastArrival = function (campaign: Campaign, planetId: PlanetId): Campaign {
	if (campaign.transit || campaign.events?.pending || campaign.active || campaign.deployed || campaign.planetId === planetId || campaign.boardRevision >= MAX_COUNT || campaign.day >= MAX_DAY || !isPlanetId(planetId)) return campaign;
	const days = tripDays(campaign.planetId, planetId);
	if (campaign.day + days > MAX_DAY) return campaign;
	return forecastCalendar({
		...campaign, planetId, operations: undefined, universe: { ...campaign.universe, boardDay: campaign.day + days, boardVersion: 2 },
		boardRevision: campaign.boardRevision + 1, boardReputation: { ...campaign.reputation },
	}, days);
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
	const contract = findPosting(campaign, id, false, local.planetId);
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
		if (!campaign.contractBoards && operations.some(function ({ contract }) { return contract.planetId === planetId && usesLegacyMissionTiers(contract); })) {
			board.push(...getBoardContracts(campaign, planetId, true));
		}
		for (const contract of board) postings.set(contract.id, contract);
	}
	const storyOffers = getTransmission(campaign)?.offers ?? [];
	const entries = operations.map(function (operation): OperationReview {
		const { contract, lineup } = operation;
		const local = carrierCompany(campaign, operation.shipId);
		const live = lineup.some(function (seat) { return seat.pilotId === 'player'; });
		const issues: string[] = [];
		const seats = lineup.filter(function (seat) { return seat.pilotId !== null; });
		const leaderId = live ? 'player' : operation.leaderId ?? seats.find(function (seat) { return seat.frameId !== null; })?.pilotId ?? undefined;
		const current = isAuthoredContract(contract) ? storyOffers.find(function (offer) { return offer.contract.id === contract.id; })?.contract : postings.get(contract.id);
		const postingAvailable = Boolean(current && local && contract.planetId === local.planetId && !carrierInTransit(campaign, operation.shipId) && sameContract(contract, current)
			&& meetsContractTerms(campaign, contract));
		const policy = contractPolicyIssue(campaign, operation.shipId, contract);
		if (policy) issues.push(policy);
		if (!postingAvailable) issues.push('This posting changed. Remove it and review the board.');
		if (getFleetOrder(campaign, operation.shipId)) issues.push('Clear the carrier’s standing order before dispatching a squad.');
		if (requiresCommander(contract) && !live) {
			const conflict = commanderConflict(campaign, contract);
			issues.push(conflict ? `Commander required. Assigned to “${conflict.contract.title}”.` : 'Commander required.');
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

const deployedSquad = function (deployed: CompanyState['deployed']): readonly DeployedPilot[] | undefined {
	return deployed ? [{ pilotId: 'player', frameId: deployed.frameId, integrity: deployed.integrity, startingIntegrity: deployed.startingIntegrity }, ...deployed.wing] : undefined;
};

type SettlementDetails = Partial<Omit<CrewSortie, 'contract'>> & { claim?: WarzoneClaim | undefined; b17Destroyed?: boolean };
const recordContract = function (campaign: Campaign, contract: Contract, won: boolean, aborted: boolean, details: SettlementDetails = {}): Campaign & { lastResult: CampaignResult } {
	const { resolution, transportIds = campaign.liveTransportIds, shipId = 'wayfarer', payShipAccount, claim } = details;
	const squad = resolution?.squad ?? deployedSquad(campaign.deployed);
	const crew = resolution ? { objective: resolution.objective, extraction: resolution.extraction } : undefined;
	const leaderId = resolution ? resolution.leaderId : campaign.deployed ? 'player' : undefined;
	const favor = won ? Math.min(contract.favor, 100 - campaign.reputation[contract.employer]) : 0;
	const account = payShipAccount ? shipAccount(campaign, shipId) : undefined;
	const availableRoom = account ? MAX_CREDITS - account.cash + account.arrears : MAX_CREDITS - campaign.credits;
	const terms = settleTerms(campaign, shipId, contract, resolution ? details.terms : campaign.liveTerms, won, squad);
	const delivered = won ? settleCharter(terms.campaign, contract) : terms.campaign;
	const paid = resolveContainment(settleMeridian(delivered, contract.id, won, details.b17Destroyed === true), contract, won);
	const basePay = won ? Math.min(terms.reward, availableRoom) : 0;
	const fee = won && leaderId ? fieldLeadFee(contract) : 0;
	const companyFee = leaderId === 'player' ? Math.min(fee, MAX_CREDITS - campaign.credits - basePay) : 0;
	const earned = won && contract.warzone && !resolution && claim?.contractId === contract.id && isWarzoneKills(claim.kills)
		? warzoneBonus(claim.kills) : 0;
	const bonus = earned > 0 && claim ? { kills: { ...claim.kills }, paid: Math.min(earned, availableRoom - basePay - companyFee) } : undefined;
	const payout = basePay + companyFee + (bonus?.paid ?? 0);
	const repairRepayment = account ? 0 : Math.min(campaign.repairDebt ?? 0, repairRepaymentLimit(payout));
	const fieldLead = leaderId ? { pilotId: leaderId, fee: leaderId === 'player' ? companyFee : fee } : undefined;
	const reputation = { ...campaign.reputation, [contract.employer]: boundedReputation(campaign.reputation[contract.employer] + favor) };
	const companyReputation = won ? Math.min(getContractTier(contract).reputation, MAX_COMPANY_REPUTATION - campaign.companyReputation) : 0;
	const day = campaign.day + 1;
	const story = campaign.story;
	const { universe, territory } = isCivilRelief(contract) ? { universe: campaign.universe, territory: undefined } : settleMissionTerritory(campaign.universe, contract, won);
	const reserves = universe.disruptedReserves ?? [];
	const disrupt = won && isArmoredReserveRaid(contract) && !reserves.some(function (reserve) { return reserveMatches(reserve, contract); });
	return {
		...(account ? withShipAccount(paid, shipId, recordShipRevenue(account, payout)) : paid), universe: disrupt ? { ...universe, disruptedReserves: [...reserves, { planetId: contract.planetId, factionId: contract.opponent }] } : universe, reputation,
		credits: campaign.credits + (account ? 0 : payout) - repairRepayment, companyReputation: campaign.companyReputation + companyReputation, completed: campaign.completed + Number(won), failed: campaign.failed + Number(!won),
		...(repairRepayment ? { repairDebt: (campaign.repairDebt ?? 0) - repairRepayment } : {}),
		lastResult: { ...(terms.receipt ? { termsReceipt: terms.receipt } : {}), shipId, contract, won, aborted, payout, favor, companyReputation, day, ...(territory ? { territory } : {}), ...(bonus ? { warzoneBonus: bonus } : {}), ...(transportIds ? { transportIds } : {}), ...(repairRepayment ? { repairRepayment } : {}), ...(fieldLead ? { fieldLead } : {}), ...(squad ? { squad } : {}), ...(crew ? { crew } : {}) },
		...(won && squad?.some(function (member) { return member.pilotId !== 'player'; }) ? { pilotWins: recordPilotWins(campaign, squad.map(function (member) { return member.pilotId; })) } : {}),
		...(won && resolution?.leaderId && resolution.leaderId !== 'player' ? { leadWins: { ...campaign.leadWins, [resolution.leaderId]: Math.min(MAX_PILOT_WINS, (campaign.leadWins?.[resolution.leaderId] ?? 0) + 1) } } : {}),
		...(won && story?.committed === contract.id ? { story: { id: story.id, completed: [...story.completed, contract.id] } } : {}),
	};
};

const endDay = function (departure: Campaign, campaign: Campaign, reports?: readonly CampaignResult[]): Campaign {
	const results = reports ?? (campaign.lastResult ? [campaign.lastResult] : []);
	// A due shipboard decision can cast pilots from any sortie that just
	// settled, before the full day's front changes are known.
	const returned = advanceCalendarDay({ ...consumeContractSlots(recordPilotService(campaign, results), results.map(function (report) { return report.contract; })),
		lastResult: results[0], lastOperationDay: reports,
		universe: { ...campaign.universe, boardDay: campaign.day + 1, boardVersion: 2 },
		active: undefined, deployed: undefined, liveTransportIds: undefined, liveTerms: undefined, committedCrew: undefined, boardReputation: { ...campaign.reputation }, boardRevision: campaign.boardRevision + 1,
	});
	// Compare the full day's territorial outcome at each affected planet. Two
	// local victories or opposing results should produce only one front notice.
	const reported = new Set<PlanetId>();
	const settled = results.map(function (report) {
		const planet = report.contract.planetId;
		if (isCivilRelief(report.contract) || reported.has(planet)) return report;
		reported.add(planet);
		const front = dayFrontChange(departure, returned, planet);
		return front ? { ...report, front } : report;
	});
	return { ...awardDistinctions(returned, settled), lastResult: settled[0], lastOperationDay: reports ? settled : undefined };
};

const finishOperations = function (campaign: Campaign, won: boolean, aborted: boolean, claim?: WarzoneClaim, b17Destroyed = false): Campaign {
	const crew = campaign.committedCrew;
	if (!crew) return campaign;
	const live = campaign.active;
	const reports: CampaignResult[] = [];
	const damage = new Map<RigId, number>();
	let next = campaign;
	if (live) {
		const recorded = recordContract(next, live, won, aborted, { claim, b17Destroyed });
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
		crew.push({ shipId, ...(terms ? { terms } : {}), ...(shipId !== 'wayfarer' ? { payShipAccount: true } : {}), contract, transportIds, resolution: resolveCrew(local, contract, lineup, leaderId) });
	}
	crew.sort(function (left, right) { return left.contract.id.localeCompare(right.contract.id); });
	next = { ...next, committedCrew: crew, reputation: chargeHostility(campaign.reputation, review.entries.map(function (entry) { return entry.operation.contract; })),
		universe: commitBoard(campaign, live?.contract),
		...(campaign.story && live && isAuthoredContract(live.contract) ? { story: { ...campaign.story, committed: live.contract.id } } : {}),
	};
	return live ? next : finishOperations(next, false, false);
};

const finishContract = function (campaign: Campaign, won: boolean, aborted: boolean, claim?: WarzoneClaim, b17Destroyed = false): Campaign {
	const contract = campaign.active;
	if (!contract || campaign.boardRevision >= MAX_COUNT || campaign.day >= MAX_DAY) return campaign;
	if (campaign.committedCrew) return finishOperations(campaign, won, aborted, claim, b17Destroyed);
	return endDay(campaign, recordContract(campaign, contract, won, aborted, { claim, b17Destroyed }));
};

export const settleContract = function (campaign: Campaign, won: boolean, claim?: WarzoneClaim, b17Destroyed = false): Campaign {
	return finishContract(campaign, won, false, claim, b17Destroyed);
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
			: value['employer'] !== value['opponent'])
		&& typeof value['title'] === 'string' && value['title'].length <= 100 && typeof value['briefing'] === 'string' && value['briefing'].length <= 500
		&& isInteger(value['reward'], 0, 100_000) && isInteger(value['favor'], 0, 100) && isInteger(value['hostility'], 0, 100)
		&& isMissionTier(value['tier']) && isInteger(value['requiredReputation'], -100, 100)
		&& (value['kind'] !== 'escort' || value['fieldLayout'] === 'spread-sites' && (value['id'] === MERIDIAN_FREIGHT || value['id'].startsWith(stockedPrefix)))
		&& (value['forestApproach'] === undefined || value['forestApproach'] === true && getPlanet(value['planetId']).biome === 'forest' && value['fieldLayout'] === newFieldLayout(value['kind']))
		&& (value['standingPayPercent'] === undefined || value['id'].startsWith(postingPrefix) && isStandingPayPercent(value['standingPayPercent']))
		&& (value['strategy'] === undefined || value['id'].startsWith(postingPrefix) && isStrategicTerms(value['strategy'], { tier: value['tier'], kind: value['kind'] }))
		&& (value['risk'] === undefined || value['strategy'] !== undefined && isContractRisk(value['risk'], value['reward']))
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
	const maximumPay = termsReward(contract, value['termsReceipt']) + companyFee + bonusPaid;
	return typeof value['aborted'] === 'boolean' && !(won && value['aborted'])
		&& (value['territory'] === undefined ? contract.strategy === undefined : isTerritoryResult(value['territory'], contract, won))
		&& (value['front'] === undefined || value['territory'] !== undefined && isFrontChange(value['front']))
		&& isInteger(value['payout'], companyFee || bonusPaid ? maximumPay : 0, maximumPay) && isInteger(value['favor'], 0, contract.favor)
		&& (value['repairRepayment'] === undefined || isInteger(value['repairRepayment'], 1, repairRepaymentLimit(value['payout'])))
		&& isInteger(value['companyReputation'], 0, getContractTier(contract).reputation)
		&& (won || value['companyReputation'] === 0)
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
	const report = function (result: CampaignResult) {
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
		&& (!campaign.lastResult || report(campaign.lastResult)) && (campaign.lastOperationDay ?? []).every(report);
};

const sameContract = function (saved: Contract, generated: Contract): boolean {
	// Authored copy can be revised while a pilot still has the original terms.
	const sameCopy = isAuthoredContract(generated) || saved.title === generated.title && saved.briefing === generated.briefing;
	return saved.id === generated.id && saved.seed === generated.seed && saved.planetId === generated.planetId && saved.kind === generated.kind
		&& saved.employer === generated.employer && saved.opponent === generated.opponent && sameCopy
		&& saved.reward === generated.reward && saved.favor === generated.favor && saved.hostility === generated.hostility
		&& saved.standingPayPercent === generated.standingPayPercent
		&& saved.risk?.zone === generated.risk?.zone && saved.risk?.hazardPay === generated.risk?.hazardPay
		&& saved.tier === generated.tier && saved.requiredReputation === generated.requiredReputation && saved.fieldLayout === generated.fieldLayout
		&& saved.forestApproach === generated.forestApproach
		&& MISSION_VARIANTS.every(function ({ flag }) { return saved[flag] === generated[flag]; })
		&& saved.strategy?.role === generated.strategy?.role && saved.strategy?.impact === generated.strategy?.impact && saved.delayedTanks === generated.delayedTanks;
};

const parseUniverse = function (value: unknown, day: number): UniverseState | undefined {
	if (!object(value) || !isInteger(value['boardDay'], 1, day) || (value['boardVersion'] !== 1 && value['boardVersion'] !== 2)
		|| !Array.isArray(value['influence']) || value['influence'].length > PLANETS.length * FACTION_IDS.length) return undefined;
	const influence: UniverseState['influence'][number][] = [];
	for (const entry of value['influence']) {
		if (!object(entry) || !isPlanetId(entry['planetId']) || !isFactionId(entry['factionId']) || !isInteger(entry['value'], -18, 18)
			|| influence.some(function (prior) { return prior.planetId === entry['planetId'] && prior.factionId === entry['factionId']; })) return undefined;
		influence.push({ planetId: entry['planetId'], factionId: entry['factionId'], value: entry['value'] });
	}
	const war = value['war'];
	if (war !== undefined && !isFrontWar(war, day)) return undefined;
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
			if (!isContract(slot) || slot.planetId !== planetId || !slot.strategy || slot.delayedTanks !== undefined) return undefined;
			const postedDay = Number(slot.id.split(':')[4]);
			if (!isInteger(postedDay, 1, day) || slot.id !== stockedId(seed, planetId, postedDay, slots.length)) return undefined;
			slots.push(slot);
		}
		boards.push({ planetId, slots });
	}
	return boards;
};

// Older companies could agree to several jobs without owning transports. Give
// each occupied seat on those agreements a pod, preserving contracts and rolls.
const migrateTransportAgreements = function (value: Record<string, unknown>): Record<string, unknown> | undefined {
	if (value['transports'] !== undefined) return value;
	if (value['carriers'] !== undefined || value['transit'] !== undefined || value['leadWins'] !== undefined || value['fleetOrders'] !== undefined || value['lastFleetActivity'] !== undefined || value['commandDecisions'] !== undefined || value['factionPolicy'] !== undefined) return undefined;
	const transports: OwnedTransport[] = [];
	const allocate = function (count: number): readonly TransportId[] {
		return Array.from({ length: count }, function (): TransportId {
			const id: TransportId = `transport-${transports.length + 1}`;
			transports.push({ id, kind: 'pod' });
			return id;
		});
	};
	const operations = value['operations'], crew = value['committedCrew'], deployed = value['deployed'];
	const hasTransportIds = function (record: unknown) { return object(record) && 'transportIds' in record; };
	if (value['liveTransportIds'] !== undefined || [operations, crew, value['lastOperationDay']].some(function (list) {
		return Array.isArray(list) && list.some(hasTransportIds);
	}) || hasTransportIds(value['lastResult'])) return undefined;
	const liveTransportIds = value['active'] && object(deployed) && Array.isArray(deployed['wing']) && deployed['wing'].length < SQUAD_SIZE
		? allocate(1 + deployed['wing'].length) : undefined;
	// A legacy accepted contract may still be editing its lineup before launch.
	if (value['active'] && !deployed && isLineup(value['lineup'])) allocate(Math.max(1, rigCount(value['lineup'])));
	const staged = Array.isArray(operations) && operations.length <= LEGACY_LOCAL_OPERATIONS ? operations.map(function (op: unknown) {
		return object(op) && isLineup(op['lineup']) ? { ...op, transportIds: allocate(rigCount(op['lineup'])) } : op;
	}) : operations;
	const sorties = Array.isArray(crew) && crew.length < LEGACY_LOCAL_OPERATIONS ? crew.map(function (sortie: unknown) {
		const resolution = object(sortie) ? sortie['resolution'] : undefined;
		return object(sortie) && object(resolution) && isSortieSquad(resolution['squad'])
			? { ...sortie, transportIds: allocate(resolution['squad'].length) } : sortie;
	}) : crew;
	if (!transports.length) allocate(1);
	return { ...value, transports, operations: staged, committedCrew: sorties, liveTransportIds };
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
export const parseSavedCompany = function (raw: unknown): Campaign | undefined {
	try {
		if (!object(raw)) return undefined;
		const value = migrateTransportAgreements(raw);
		if (!value || value['version'] !== CAMPAIGN_VERSION || typeof value['introComplete'] !== 'boolean' || !isInteger(value['seed'], 0, 0xffffffff) || !isPlanetId(value['planetId'])
			|| !isInteger(value['day'], 1, MAX_DAY) || !isInteger(value['boardRevision'], 0, MAX_COUNT) || value['day'] < value['boardRevision'] + 1
			|| !isInteger(value['companyReputation'], 0, MAX_COMPANY_REPUTATION)
			|| !isInteger(value['credits'], 0, MAX_CREDITS) || value['upkeepOwed'] !== undefined && !isInteger(value['upkeepOwed'], 0, MAX_CREDITS)
			|| value['repairDebt'] !== undefined && !isInteger(value['repairDebt'], 0, MAX_CREDITS)
			|| !isInteger(value['completed'], 0, MAX_COUNT) || !isInteger(value['failed'], 0, MAX_COUNT)
			|| value['completed'] + value['failed'] > Math.min(MAX_COUNT, value['boardRevision'] * MAX_FLEET_OPERATIONS) || !isReputation(value['reputation']) || !isReputation(value['boardReputation'])
			|| value['active'] !== undefined && !isContract(value['active']) || value['lastResult'] !== undefined && !isResult(value['lastResult'])) return undefined;
		const universe = parseUniverse(value['universe'], value['day']);
		if (!universe) return undefined;
		const contractBoards = parseContractBoards(value['contractBoards'], value['seed'], value['day']);
		if (value['contractBoards'] !== undefined && !contractBoards) return undefined;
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
			boardReputation: { ...value['boardReputation'] }, active: value['active'], lastResult: value['lastResult'],
			...(contractBoards ? { contractBoards } : {}), ...(transit ? { transit } : {}), ...(liveTransportIds ? { liveTransportIds } : {}),
			...(operations ? { operations } : {}), ...(committedCrew ? { committedCrew } : {}), ...(lastOperationDay ? { lastOperationDay } : {}),
			...(preferredLineup ? { preferredLineup } : {}), ...(pilotWins ? { pilotWins } : {}), ...(leadWins ? { leadWins } : {}),
			...(events ? { events } : {}), ...(relationships ? { relationships } : {}),
			...(mode ? { mode } : {}), ...(story ? { story } : {}),
			...(meridian ? { meridian } : {}), ...(companyName ? { companyName } : {}),
		};
		if (value['infestation'] !== undefined) {
			if (!contractBoards || mode !== 'career' || !isInfestation(value['infestation'], campaign.day)) return undefined;
			campaign.infestation = value['infestation'];
		}
		if (value['history'] !== undefined) {
			if (!isCompanyHistory(value['history'], campaign.day)) return undefined;
			campaign.history = value['history'];
		}
		const charter = value['charter'], delivery = value['yardDelivery'];
		if (charter !== undefined || delivery !== undefined) {
			if (mode !== 'career' || !contractBoards || (charter !== 'recovered' && charter !== 'freeholds' && charter !== 'accord')
				|| campaign.completed < (charter === 'recovered' ? 1 : 2) || !object(delivery) || typeof delivery['rig'] !== 'boolean' || typeof delivery['pod'] !== 'boolean') return undefined;
			campaign.charter = charter;
			campaign.yardDelivery = { rig: delivery['rig'], pod: delivery['pod'] };
		}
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
		if (value['lastFleetActivity'] !== undefined) {
			const log = parseFleetActivity(value['lastFleetActivity'], campaign);
			if (!log) return undefined;
			campaign.lastFleetActivity = log;
		}
		if ((campaign.operations ?? []).some(function (op) {
			const local = carrierCompany(campaign, op.shipId);
			if (isAuthoredContract(op.contract) && (op.shipId !== 'wayfarer' || !getTransmission(campaign)?.offers.some(function (step) { return sameContract(op.contract, step.contract); }))) return true;
			if (isLifeline(op.contract) && (!contractBoards || op.shipId !== 'wayfarer' || !sameContract(op.contract, lifelineContract(campaign.seed, campaign.planetId)))) return true;
			if (isCharter(op.contract) && (op.shipId !== 'wayfarer' || !charterOffers(campaign, op.contract.planetId).some(function (offer) { return sameContract(op.contract, offer); }))) return true;
			return !local || carrierInTransit(campaign, op.shipId) || getFleetOrder(campaign, op.shipId) !== undefined || local.planetId !== op.contract.planetId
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
			if (isLifeline(report.contract) && (!contractBoards || report.shipId && report.shipId !== 'wayfarer'
				|| report.territory || report.front || !sameContract(report.contract, lifelineContract(campaign.seed, report.contract.planetId)))) return undefined;
		}
		if (result && isCharter(result.contract)) {
			const agreed = yardContract(result.contract.id);
			if (!agreed || !sameContract(result.contract, agreed) || mode !== 'career' || !contractBoards || result.crew
				|| result.shipId && result.shipId !== 'wayfarer') return undefined;
			const expected = agreed.id === 'charter:recovery' ? (result.won ? 'recovered' : undefined)
				: result.won ? agreed.employer : 'recovered';
			if (campaign.charter !== expected) return undefined;
		}
		if (result && isAuthoredContract(result.contract)) {
			const step = getAuthoredStep(story, result.contract);
			const reported = result.won ? story?.completed.at(-1) : story?.committed;
			if (!step || reported !== result.contract.id || !sameContract(result.contract, step.contract)) return undefined;
		}
		const active = campaign.active;
		const contracts = active ? [active, ...(committedCrew?.map(function (sortie) { return sortie.contract; }) ?? [])] : [];
		const expectedReputation = chargeHostility(campaign.boardReputation, contracts);
		if (!FACTION_IDS.every(function (id) { return campaign.reputation[id] === expectedReputation[id]; })) return undefined;
		if (active) {
			if (campaign.day >= MAX_DAY || campaign.boardRevision >= MAX_COUNT || getFleetOrder(campaign, 'wayfarer')) return undefined;
			if (isAuthoredContract(active) && story?.committed !== active.id) return undefined;
			if (contractBoards && !requiresCommander(active) && !isContainment(active) && !contractBoards.some(function (board) { return board.planetId === campaign.planetId; })) return undefined;
			// A signed relief job stays valid if repairs, funds or the front change before launch.
			const generated = isLifeline(active) ? contractBoards && lifelineContract(campaign.seed, campaign.planetId)
				: isContainment(active) ? signedHunt(campaign, active) : findPosting(campaign, active.id, usesLegacyMissionTiers(active));
			if (!generated || !sameContract(active, generated) || !isContainment(active) && companyRank(campaign) < getContractTier(active).rank || campaign.boardReputation[active.employer] < active.requiredReputation) return undefined;
			campaign.active = generated;
		}
		if (committedCrew) {
			const squad = [...(deployedSquad(company.deployed) ?? []), ...committedCrew.flatMap(function (sortie) { return sortie.resolution.squad; })];
			if (new Set(contracts.map(function (contract) { return contract.id; })).size !== contracts.length
				|| new Set(squad.map(function (member) { return member.pilotId; })).size !== squad.length || new Set(squad.map(function (member) { return member.frameId; })).size !== squad.length
				|| committedCrew.some(function ({ contract, resolution, shipId = 'wayfarer' }) {
					const local = carrierCompany(campaign, shipId);
					const posting = findPosting(campaign, contract.id, usesLegacyMissionTiers(contract), contract.planetId);
					return !local || local.planetId !== contract.planetId || carrierInTransit(campaign, shipId) || getFleetOrder(campaign, shipId) !== undefined
						|| contractBoards && !isContainment(contract) && !contractBoards.some(function (board) { return board.planetId === contract.planetId; }) || !posting || !sameContract(contract, posting) || !isContainment(contract) && companyRank(campaign) < getContractTier(contract).rank || campaign.boardReputation[contract.employer] < contract.requiredReputation
						|| resolution.squad.some(function (member) {
							return !local.pilots.includes(member.pilotId) || deploymentIssue(local, member.frameId) !== undefined
								|| local.fleet.find(function (rig) { return rig.frameId === member.frameId; })?.integrity !== member.startingIntegrity;
						});
				})) return undefined;
		}
		return rememberSavedRecruits(campaign);
	} catch { return undefined; }
};

export const parseCampaign = function (raw: string | null): Campaign {
	if (raw) {
		try { return parseSavedCompany(JSON.parse(raw)) ?? createCampaign(); } catch { /* Start fresh for invalid JSON. */ }
	}
	return createCampaign();
};

export { readCampaign, saveCampaign } from './company-saves';
