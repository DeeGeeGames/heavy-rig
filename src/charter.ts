import type { Campaign, CampaignResult } from './campaign';
import type { Contract, PlanetId } from './campaign-types';
import { addTransport } from './company';
import { addRecoveredRig } from './contract-terms';
import { CARRIER_TRANSPORT_SEATS, transportSeats } from './transports';

export type Charter = 'recovered' | 'freeholds' | 'accord';
export const isCharter = function (contract: Contract) { return contract.id.startsWith('charter:'); };

// The yard's two bids remain open until a crew actually extracts. Neither
// bid consumes one of Meridian's ordinary, replenishing contract slots.
const common = { planetId: 'meridian', tier: 1, requiredReputation: -100 } as const;
const opening: Contract = {
	...common, id: 'charter:recovery', seed: 47324, kind: 'recovery', title: 'Second Seat',
	employer: 'freeholds', opponent: 'combine', reward: 1200, favor: 6, hostility: 3,
	briefing: 'A salvage crew left a flight recorder in the dry wash. Bring it home and the yard signs over a Specter A at 65% integrity and its drop pod. Keep a berth and a pod bay free. The yard pays cash for the job either way on extraction.',
};
const bids: readonly Contract[] = [
	{
		...common, id: 'charter:freeholds', seed: 142885, kind: 'assassination', title: 'Hold the Deed',
		employer: 'freeholds', opponent: 'accord', reward: 1650, favor: 14, hostility: 8,
		briefing: 'The recorder proves the yard still belongs to its crews. An Accord scout rig is hunting the witnesses. Take it down and the yard will vouch for you with the Freeholds.',
	},
	{
		...common, id: 'charter:accord', seed: 773142, kind: 'demolition', title: 'Clear the Title',
		employer: 'accord', opponent: 'freeholds', reward: 2700, favor: 8, hostility: 12,
		briefing: 'The Accord wants the yard for a relay station. Destroy the registry before the crews can file their claim. Expect a Freeholds scout rig on patrol.',
	},
];

export const yardContract = function (id: string) {
	return id === opening.id ? opening : bids.find(function (bid) { return bid.id === id; });
};

export const charterOffers = function (campaign: Campaign, planetId: PlanetId): readonly Contract[] {
	if (planetId !== 'meridian' || campaign.mode !== 'career' || !campaign.contractBoards) return [];
	return !campaign.charter ? [opening] : campaign.charter === 'recovered' ? bids : [];
};

export const settleCharter = function (campaign: Campaign, contract: Contract): Campaign {
	if (!isCharter(contract)) return campaign;
	if (contract.id !== opening.id) return { ...campaign, charter: contract.employer === 'freeholds' ? 'freeholds' : 'accord' };
	const withRig = addRecoveredRig(campaign, 'wayfarer', 'specter', 65);
	const hasBay = transportSeats(campaign.transports) < CARRIER_TRANSPORT_SEATS;
	return { ...(hasBay ? addTransport(withRig, 'pod') : withRig), charter: 'recovered',
		yardDelivery: { rig: withRig !== campaign, pod: hasBay } };
};

export const charterReport = function (campaign: Campaign, result: CampaignResult): string {
	if (!isCharter(result.contract)) return '';
	if (!result.won) return 'The yard is still taking bids. Return to Meridian to try again.';
	if (result.contract.id !== opening.id) return result.contract.employer === 'accord'
		? 'The Accord has taken the yard lease. The Freeholds have withdrawn their offer.'
		: 'The yard crews filed the deed. The Accord has withdrawn its offer.';
	const rig = campaign.yardDelivery?.rig ? 'Specter A recovered at 65% integrity.' : 'No room for the Specter or its equipment.';
	const pod = campaign.yardDelivery?.pod ? 'Drop pod delivered.' : 'No spare pod bay.';
	return rig + ' ' + pod + ' Hire a pilot to fly together or dispatch a separate team. Two rival bids await on Meridian.';
};
