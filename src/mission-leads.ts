import type { Campaign } from './campaign';
import type { Contract } from './campaign-types';
import { charterOffers, isCharter } from './charter';
import { getChainStatus, storyFor, storyProgress } from './contract-chains';
import type { MissionContact } from './mission-contacts';
import { missionTransmission } from './mission-transmissions';

export interface LeadOffer {
	readonly contract: Contract;
	readonly contact: MissionContact;
	readonly pitch: string;
}
export interface MissionLead {
	readonly id: string;
	readonly title: string;
	readonly previous: string;
	readonly progress: string;
	readonly offers: readonly LeadOffer[];
	readonly retry: boolean;
}

// The charter is received when Career starts. Deriving the message from the
// saved sequence also restores calls deferred before tracking was available.
export const yardCall = 'Flying solo, Commander? My crew left a flight recorder in the dry wash. Bring it back and I’ll throw in a battered Specter and a drop pod. Hire a pilot and you’ll have someone watching your back.';

export const missionLeads = function (company: Campaign): MissionLead[] {
	const leads: MissionLead[] = [];
	const yard = charterOffers(company, 'meridian');
	if (yard.length) leads.push({
		id: 'charter', title: 'Drywell yard', retry: false,
		previous: company.charter ? 'The recovered recorder proves the yard belongs to its crews.' : '',
		progress: company.charter ? 'Second Seat complete' : 'Transmission saved',
		offers: yard.map(function (contract) { return { contract, ...missionTransmission(contract) }; }),
	});
	for (const progress of storyProgress(company)) {
		const status = getChainStatus(progress);
		if (!status?.offers.length) continue;
		const retry = Boolean(status.committed && !company.active);
		leads.push({
			id: progress.id, title: status.title, retry,
			previous: status.last?.success ?? '',
			progress: [status.last ? progress.completed.length + ' complete' : 'Signal received', retry ? 'Retry' : ''].filter(Boolean).join(' · '),
			offers: status.offers.map(function (step) { return { contract: step.contract, ...missionTransmission(step.contract, step) }; }),
		});
	}
	return leads;
};

export const trackedLead = function (company: Campaign) {
	if (!company.trackedLead) return undefined;
	return missionLeads(company).find(function (lead) { return lead.id === company.trackedLead; });
};

export const trackLead = function (company: Campaign, id: string | undefined): Campaign {
	if (id && !missionLeads(company).some(function (lead) { return lead.id === id; })) return company;
	return { ...company, trackedLead: id };
};

export const leadDestination = function ({ offers }: MissionLead) {
	const planet = offers[0]?.contract.planetId;
	return offers.every(function ({ contract }) { return contract.planetId === planet; }) ? planet : undefined;
};

export const leadStep = function (lead: MissionLead) {
	if (lead.offers.length > 1) return lead.id === 'charter' ? 'Two bids for the yard' : 'Choose an offer';
	return (lead.retry ? 'Retry · ' : '') + (lead.offers[0]?.contract.title ?? lead.title);
};

export const choiceWarning = 'Launching either job closes the other offer.';

export const offerWarning = function (company: Campaign, contract: Contract) {
	const yard = isCharter(contract);
	const offers = yard ? charterOffers(company, contract.planetId)
		: getChainStatus(storyFor(company, contract)?.progress)?.offers.map(function (step) { return step.contract; });
	if (!offers?.some(function (offer) { return offer.id === contract.id; })) return '';
	const rivals = offers.filter(function (offer) { return offer.id !== contract.id; });
	if (!rivals.length) return '';
	const titles = rivals.map(function (offer) { return `“${offer.title}”`; }).join(', ');
	return yard ? `Drywell Yard · Completing this mission closes ${titles}.` : `Launching this mission closes ${titles}.`;
};

export const leadInstruction = function (lead: MissionLead) {
	if (lead.offers.length > 1) return lead.id === 'charter'
		? 'The first successful bid closes the other offer.'
		: choiceWarning;
	const offer = lead.offers[0];
	if (!offer) return '';
	if (offer.contract.id === 'charter:recovery') return 'Recover the flight recorder in the dry wash, then extract.';
	return offer.contract.briefing.match(/^[^.]+\./u)?.[0] ?? offer.contract.briefing;
};
