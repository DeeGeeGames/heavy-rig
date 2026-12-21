import { getFaction, MAX_CREDITS, type Campaign, type CampaignResult } from './campaign';
import type { FactionId, PlanetId } from './campaign-types';
import { carrierName, type CarrierId } from './carriers';
import { isLifeline } from './lifeline';
import type { EventScript } from './company-event-catalog';
import { MAX_DAY, type OwnedMech } from './company';
import { isAuthoredContract } from './contract-chains';
import { getRelationship } from './pilot-relationships';
import { getPilot, isPilotId, type PilotId } from './pilots';
import { isRigId, rigName, type RigId } from './rigs';
import { FACTION_IDS, getPlanet, getSystemIntel, isPlanetId, mixSeed, randomSource } from './universe';

export type EventPair = readonly [PilotId, PilotId];
export const orderedPair = function (a: PilotId, b: PilotId): EventPair { return a < b ? [a, b] : [b, a]; };
export const isEventPair = function (value: unknown): value is EventPair {
	if (!Array.isArray(value) || value.length !== 2) return false;
	const [a, b] = value;
	return isPilotId(a) && isPilotId(b) && a < b;
};

const armorOffer = { sale: 145, maxPatch: 7 };
const taggedOffer = { payout: 190, goodwill: 2, penalty: 2 };
const driftProfiles = {
	'short-window': { odds: 70, payout: 205, loss: 50, warning: 'Its orbit will take it below the tracking horizon before the next pass.' },
	'debris-belt': { odds: 55, payout: 260, loss: 65, warning: 'A belt of wreckage has drifted across the recovery approach.' },
} as const;
const manifestFee = 75;

const debriefScenes = {
	'failed-sortie': { payout: 95, trust: 1, opening: 'The contract went down as a failure.' },
	'damaged-return': { payout: 120, trust: 1, opening: 'The job paid, but the squad left a lot of armor on the field.' },
} as const;
const debriefDays = 7;
const debriefDamage = 15;

type DriftHazard = keyof typeof driftProfiles;
type DebriefScene = keyof typeof debriefScenes;
const isDriftHazard = function (value: unknown): value is DriftHazard { return typeof value === 'string' && Object.hasOwn(driftProfiles, value); };
const isDebriefScene = function (value: unknown): value is DebriefScene { return typeof value === 'string' && Object.hasOwn(debriefScenes, value); };
type Claim = { readonly kind: 'salvage-plates'; readonly pair?: never } & (
	| { readonly variant: 'loose-plates'; readonly rig: RigId; readonly sale: number; readonly hull: number }
	| { readonly variant: 'sealed-crate'; readonly hazard: DriftHazard; readonly sale: number; readonly odds: number; readonly payout: number; readonly loss: number }
	| { readonly variant: 'tagged-pallet'; readonly faction: FactionId; readonly payout: number; readonly goodwill: number; readonly penalty: number }
);
type Debrief = {
	readonly kind: 'debrief-tape';
	readonly variant: DebriefScene;
	readonly pair: EventPair;
	readonly sortieDay: number;
	readonly planetId: PlanetId;
	readonly employer: FactionId;
	readonly payout: number;
	readonly trust: number;
};
export type ConfiguredEvent = Claim | Debrief;

const integer = function (value: unknown, min: number, max: number): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
};
const credits = function (value: unknown): value is number { return integer(value, 1, MAX_CREDITS); };
const factionId = function (value: unknown): value is FactionId { return FACTION_IDS.some(function (id) { return id === value; }); };
export const isConfiguredEvent = function (value: Record<string, unknown>): value is ConfiguredEvent {
	const { kind, variant } = value;
	if (kind === 'debrief-tape') {
		const { sortieDay, planetId, employer, payout, trust, pair } = value;
		return isDebriefScene(variant) && isEventPair(pair)
			&& integer(sortieDay, 1, MAX_DAY) && isPlanetId(planetId) && factionId(employer) && credits(payout) && integer(trust, 1, 4);
	}
	if (kind !== 'salvage-plates' || 'pair' in value) return false;
	switch (variant) {
	case 'loose-plates': return isRigId(value['rig']) && credits(value['sale']) && integer(value['hull'], 1, 99);
	case 'sealed-crate': {
		const { hazard, sale, odds, payout, loss } = value;
		return isDriftHazard(hazard) && credits(sale) && credits(payout) && payout > sale
			&& integer(odds, 1, 99) && credits(loss);
	}
	case 'tagged-pallet': return factionId(value['faction']) && credits(value['payout'])
		&& integer(value['goodwill'], 1, 200) && integer(value['penalty'], 1, 200);
	default: return false;
	}
};

const draw = function <T>(items: readonly T[], random: () => number): T | undefined { return items[Math.floor(random() * items.length)]; };
const patchCapacity = function (rig: OwnedMech) { return Math.floor(100 - rig.integrity); };
const canPatch = function (campaign: Campaign, rig: OwnedMech) {
	return rig.integrity > 0 && patchCapacity(rig) > 0 && !campaign.workOrders.some(function (order) { return order.frameId === rig.frameId; });
};
const canSettleFactionClaim = function (campaign: Campaign, faction: FactionId) {
	// Older boards regenerate their quotes. Don't offer a standing change
	// that could reprice one of this employer's already staged contracts.
	return campaign.contractBoards !== undefined || !campaign.operations?.some(function ({ contract }) {
		return contract.employer === faction && !isAuthoredContract(contract);
	});
};
const hazards = Object.keys(driftProfiles).filter(isDriftHazard);
export const drawSalvageClaim = function (campaign: Campaign, seed: number): Claim | undefined {
	const random = randomSource(mixSeed(seed, 0x53414c56));
	const candidates: Claim[] = [];
	const rig = draw(campaign.fleet.filter(function (rig) { return canPatch(campaign, rig); }), random);
	if (rig) candidates.push({
		kind: 'salvage-plates', variant: 'loose-plates', rig: rig.frameId, sale: armorOffer.sale, hull: Math.min(patchCapacity(rig), armorOffer.maxPatch),
	});
	const hazard = draw(hazards, random);
	if (hazard) {
		const { odds, payout, loss } = driftProfiles[hazard];
		candidates.push({ kind: 'salvage-plates', variant: 'sealed-crate', hazard, sale: manifestFee, odds, payout, loss });
	}
	const faction = getSystemIntel(campaign, campaign.planetId).owner;
	if (faction && canSettleFactionClaim(campaign, faction)) {
		candidates.push({ kind: 'salvage-plates', variant: 'tagged-pallet', faction, ...taggedOffer });
	}
	return draw(candidates, random);
};

const operationReports = function (campaign: Campaign): readonly CampaignResult[] {
	return campaign.lastOperationDay ?? (campaign.lastResult ? [campaign.lastResult] : []);
};
const localReport = function (report: CampaignResult, ship: CarrierId) { return (report.shipId ?? 'wayfarer') === ship; };
const debriefScene = function (report: CampaignResult): DebriefScene | undefined {
	if (!report.won) return 'failed-sortie';
	if (report.squad?.some(function (member) { return member.startingIntegrity - member.integrity >= debriefDamage; })) return 'damaged-return';
	return undefined;
};
export const drawDebrief = function (campaign: Campaign, ship: CarrierId, seed: number): Debrief | undefined {
	const candidates: Debrief[] = [];
	for (const report of operationReports(campaign)) {
		if (isLifeline(report.contract) || !localReport(report, ship) || report.day > campaign.day || campaign.day - report.day > debriefDays || !report.squad) continue;
		const variant = debriefScene(report);
		if (!variant) continue;
		const { planetId, employer } = report.contract;
		const pilots = report.squad.map(function (pilot) { return pilot.pilotId; }).filter(function (id) { return campaign.pilots.includes(id); });
		for (const [index, a] of pilots.entries()) {
			for (const b of pilots.slice(index + 1)) {
				if (a === b || getRelationship(campaign, a, b).affinity >= 2) continue;
				candidates.push({ kind: 'debrief-tape', variant, pair: orderedPair(a, b), sortieDay: report.day, planetId, employer,
					payout: debriefScenes[variant].payout, trust: debriefScenes[variant].trust });
			}
		}
	}
	return draw(candidates, randomSource(mixSeed(seed, 0x54415045)));
};

export const canResolveConfiguredEvent = function (campaign: Campaign, spec: ConfiguredEvent, ship: CarrierId): boolean {
	if (spec.kind === 'salvage-plates') {
		if (spec.variant === 'tagged-pallet') return canSettleFactionClaim(campaign, spec.faction);
		return spec.variant === 'sealed-crate' || campaign.fleet.some(function (rig) {
			return rig.frameId === spec.rig && canPatch(campaign, rig) && spec.hull <= patchCapacity(rig);
		});
	}
	const [a, b] = spec.pair;
	return campaign.pilots.includes(a) && campaign.pilots.includes(b) && spec.sortieDay <= campaign.day
		&& operationReports(campaign).some(function (report) {
			return localReport(report, ship) && report.day === spec.sortieDay && report.contract.planetId === spec.planetId
				&& report.contract.employer === spec.employer && report.squad?.some(function (member) { return member.pilotId === a; })
				&& report.squad.some(function (member) { return member.pilotId === b; });
		});
};

export const configuredEventScript = function (campaign: Campaign, spec: ConfiguredEvent): EventScript {
	if (spec.kind === 'debrief-tape') {
		const [a, b] = spec.pair;
		const pilots = a === 'player' ? `You and ${getPilot(b).callsign}` : b === 'player' ? `You and ${getPilot(a).callsign}` : `${getPilot(a).callsign} and ${getPilot(b).callsign}`;
		const employer = getFaction(spec.employer).name;
		return {
			category: 'Crew', title: 'The debrief tape',
			body: `${debriefScenes[spec.variant].opening} ${pilots} have two cockpit recordings from ${getPlanet(spec.planetId).name} and a chance to compare them off the record. The ${employer} will pay for the raw recordings instead.`,
			choices: [
				{ id: 'debrief', label: 'Keep the debrief private', result: { trust: spec.trust, story: 'The room clears. Both pilots mark the same missed call and agree who will make it next time.' } },
				{ id: 'license', label: 'License the recordings', result: { credits: spec.payout, story: 'The employer signs for both recordings and wires the fee to the ship.' } },
			],
		};
	}
	const planet = getPlanet(campaign.planetId).name;
	const vessel = carrierName(campaign.events?.shipId ?? 'wayfarer');
	switch (spec.variant) {
	case 'loose-plates': {
		const rig = rigName(spec.rig);
		return {
			category: 'Environment', title: 'A match in the drift',
			body: `Unmarked ceramic tiles drift past the ${vessel} over ${planet}. The salvage desk wants the lot, but Engineering has marked enough tiles to patch ${rig}.`,
			choices: [
				{ id: 'sell', label: 'Sell the recovered tiles', result: { credits: spec.sale, story: 'The salvage launch collects the pallet and transfers the fee.' } },
				{ id: 'patch', label: 'Send the tiles to Engineering', result: { hull: spec.hull, story: `The weld crew seals a fresh section of armor on ${rig}.` } },
			],
		};
	}
	case 'sealed-crate': return {
		category: 'Environment', title: 'One more pass',
		body: `A sealed crate is still broadcasting a locator code over ${planet}. ${driftProfiles[spec.hazard].warning} A salvage desk wants the fix, or the ${vessel} can hire a launch and try to catch the crate first.`,
		choices: [
			{ id: 'relay', label: 'Sell the locator fix', result: { credits: spec.sale, story: 'The desk pays for the coordinates and puts its own launch on the track.' } },
			{ id: 'recover', label: 'Attempt another pass',
				result: { credits: spec.payout, story: 'The launch brings the sealed crate back. Its contents cover the hire and leave a profit.' },
				risk: { percent: spec.odds, miss: { credits: -spec.loss, story: 'The launch turns back empty. The hire still comes due.' } } },
		],
	};
	case 'tagged-pallet': {
		const faction = getFaction(spec.faction).name;
		return {
			category: 'Environment', title: 'A name on the crate',
			body: `A cargo pallet drifts above ${planet} with a live registry tag from the ${faction}. Its dock office wants it returned. An independent broker will pay cash, but the tag will record who handed it over.`,
			choices: [
				{ id: 'return', label: 'Return the tagged pallet', result: { standing: { faction: spec.faction, delta: spec.goodwill }, story: `The ${faction} dock office signs for the pallet and logs the return as a favor.` } },
				{ id: 'broker', label: 'Sell it to the broker', result: { credits: spec.payout, standing: { faction: spec.faction, delta: -spec.penalty }, story: 'The broker pays at the lock. The dock office files a claim against the company.' } },
			],
		};
	}
	}
};
