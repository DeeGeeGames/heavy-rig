import { acceptContract, canAcceptContract, fieldLeadFee, type Campaign } from './campaign';
import type { Contract, PlanetId } from './campaign-types';
import { beginDeployment, createCompany, nextRigId, validShipLineup, type CompanyState, type OwnedMech } from './company';
import { deploymentFee } from './deployment-fees';
import { fleetOrderIssue, setFleetOrder } from './fleet-orders';
import { stockPackage } from './hardpoints';
import { isLifeline } from './lifeline';
import { isRigId, rigFrameId, starterBuild, type RigId } from './rigs';
import { getJumpRoute, isPlanetId, tripDays } from './universe';
import type { TransportId } from './transports';

const sortieShare = function (kind: 'loaner' | 'full', contract: Contract) {
	return kind === 'loaner' ? 40 : isLifeline(contract) ? 50 : 65;
};

export type Sponsorship = { kind: 'travel' } | {
	kind: 'loaner' | 'full';
	sharePercent?: ReturnType<typeof sortieShare>;
	rig: RigId;
	pod?: TransportId;
	previous: Pick<CompanyState, 'selectedFrame' | 'lineup'>;
};

export const sponsorTravel = function (campaign: Campaign, destination: PlanetId): Campaign {
	if (!isPlanetId(destination) || campaign.sponsorship || campaign.active || campaign.transit) return campaign;
	const { fare } = getJumpRoute(campaign.planetId, destination);
	if (campaign.credits >= fare) return campaign;
	// The sponsor purchases passage directly. No advance ever enters company cash.
	const order = { kind: 'travel', destination } as const;
	const funded = { ...campaign, credits: fare };
	if (fleetOrderIssue(funded, 'wayfarer', order)) return campaign;
	return { ...setFleetOrder(funded, 'wayfarer', order), credits: campaign.credits, sponsorship: { kind: 'travel' },
		transit: { destination, fare, remainingDays: tripDays(campaign.planetId, destination) } };
};

export const sponsorShare = function (deal: Sponsorship | undefined) {
	if (!deal) return 0;
	if (deal.kind === 'travel') return 15;
	// In-flight sorties saved before rates were recorded keep their signed terms.
	return deal.sharePercent ?? (deal.kind === 'loaner' ? 35 : 50);
};

export const maximumSponsorDeduction = function (gross: number, contract: Contract) {
	return Math.round(gross * sortieShare('full', contract) / 100);
};

export const repairRepaymentLimit = function (payout: number) { return Math.floor(payout / 5); };

// Briefings, compensation and mission settlement deduct in the same order.
export const contractPayment = function (gross: number, sponsorship: Sponsorship | undefined, debt = 0) {
	const share = Math.round(gross * sponsorShare(sponsorship) / 100);
	const payout = gross - share;
	const withheld = Math.min(debt, repairRepaymentLimit(payout));
	return { gross, share, payout, withheld, net: payout - withheld };
};

const makeLoaner = function (rig: RigId): OwnedMech {
	return { frameId: rig, integrity: 100, ...stockPackage('kestrel'),
		build: { ...starterBuild(), equipment: [{ kind: 'boost', quality: 'Standard', condition: 'functional' }] } };
};
const freePod = function (campaign: Campaign): TransportId {
	const occupied = new Set([...campaign.transports, ...(campaign.carriers ?? []).flatMap(function (ship) { return ship.transports; })].map(function (craft) { return craft.id; }));
	let serial = 1;
	while (occupied.has(`transport-${serial}`)) serial++;
	return `transport-${serial}`;
};

// A loaner is issued and deployed in a single transaction. There is never an
// editable or tradeable company state between issue and return.
export const sponsoredLaunch = function (campaign: Campaign, contract: Contract, kind: 'loaner' | 'full') {
	if (campaign.operations?.length || !canAcceptContract(campaign, contract) || campaign.sponsorship && kind !== 'full') return;
	const loaner = makeLoaner(nextRigId(campaign, 'kestrel'));
	const pod = campaign.transports.length ? undefined : freePod(campaign);
	const previous = { selectedFrame: campaign.selectedFrame, lineup: campaign.lineup };
	const accepted = acceptContract(campaign, contract.id);
	if (!accepted.active) return;
	const sharePercent = sortieShare(kind, accepted.active);
	const sponsorship: Sponsorship = { kind, sharePercent, rig: loaner.frameId, previous, ...(pod ? { pod } : {}) };
	const issued: Campaign = { ...accepted, sponsorship, selectedFrame: loaner.frameId,
		fleet: [...campaign.fleet, loaner], transports: pod ? [{ id: pod, kind: 'pod' }] : campaign.transports,
		lineup: createCompany().lineup.map(function (seat) { return seat.pilotId === 'player' ? { ...seat, frameId: loaner.frameId } : seat; }) };
	const fee = deploymentFee(issued, issued.lineup);
	const launched = beginDeployment(issued);
	if (!launched.deployed) return;
	const gross = accepted.active.reward + fieldLeadFee(accepted.active);
	return { launched, fee, sharePercent, ...contractPayment(gross, sponsorship, campaign.repairDebt) };
};

export const returnLoaner = function (campaign: Campaign): Campaign {
	const { sponsorship, ...rest } = campaign;
	if (!sponsorship || sponsorship.kind === 'travel') return rest;
	const fleet = rest.fleet.filter(function (rig) { return rig.frameId !== sponsorship.rig; });
	const { selectedFrame, lineup } = sponsorship.previous;
	return { ...rest, fleet, selectedFrame: fleet.some(function (rig) { return rig.frameId === selectedFrame; }) ? selectedFrame : fleet[0]?.frameId ?? selectedFrame,
		lineup, transports: rest.transports.filter(function (craft) { return craft.id !== sponsorship.pod; }) };
};

export const validSponsorship = function (value: unknown, company: Campaign): value is Sponsorship {
	if (typeof value !== 'object' || !value || !('kind' in value)) return false;
	if (value.kind === 'travel') return !('rig' in value) && !('pod' in value);
	if (value.kind !== 'loaner' && value.kind !== 'full' || !('rig' in value) || !isRigId(value.rig) || rigFrameId(value.rig) !== 'kestrel'
		|| company.deployed?.frameId !== value.rig || company.deployed.wing.length || !company.active || company.committedCrew || company.liveTerms) return false;
	if ('sharePercent' in value && value.sharePercent !== sortieShare(value.kind, company.active)) return false;
	if (!('previous' in value) || !value.previous || typeof value.previous !== 'object') return false;
	const previous = value.previous;
	const fleet = company.fleet.filter(function (rig) { return rig.frameId !== value.rig; });
	if (!('selectedFrame' in previous) || !isRigId(previous.selectedFrame)
		|| fleet.length && !fleet.some(function (rig) { return rig.frameId === previous.selectedFrame; })
		|| !('lineup' in previous) || !validShipLineup(previous.lineup, { ...company, fleet }) || previous.lineup[0]?.pilotId !== 'player') return false;
	const rig = company.fleet.find(function (owned) { return owned.frameId === value.rig; });
	if (!rig || rig.loadout.some(function (weapon, slot) { return weapon !== stockPackage('kestrel').loadout[slot]; })) return false;
	return !('pod' in value) || company.transports.length === 1 && company.transports[0]?.kind === 'pod' && company.transports[0].id === value.pod;
};
