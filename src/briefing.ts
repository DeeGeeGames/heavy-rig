import { contractCopy, getFaction } from './campaign';
import type { Contract } from './campaign-types';
import { MERIDIAN_DEED, MERIDIAN_FREIGHT, MERIDIAN_RESCUE, MERIDIAN_TITLE } from './contract-chains';
import { MERIDIAN_UPLOAD_SECONDS, meridianOperation } from './meridian-field';
import { acquisitionSeconds } from './mission-layout-policy';
import { selectedVariant } from './mission-variants';
import { isContainment } from './infestation';
import { isLifeline, isMeridianPatrol } from './lifeline';
import { commandTargetName } from './missions';

interface Orders {
	steps: string[];
	optional?: string;
	requirement?: string;
	benefit?: string;
}

const primaryOrders = function (contract: Contract): Orders {
	const extract = 'Extract.';
	const spread = contract.fieldLayout === 'spread-sites';
	const wreck = 'Destroy Warden’s Blackstep B-17 to claim the wreck.';
	switch (contract.id) {
		case MERIDIAN_DEED: return {
			steps: ['Reach the uplink to start filing.', `Protect it for ${MERIDIAN_UPLOAD_SECONDS} seconds.`, extract],
			optional: wreck, benefit: '20% off Meridian repairs on success.',
		};
		case MERIDIAN_TITLE: return {
			steps: ['Destroy the registry.', extract], optional: wreck,
			benefit: 'Unlock Accord specialist energy stock on Meridian.',
		};
		case MERIDIAN_RESCUE: return {
			steps: ['Destroy the damaged Kestrel hunting Flint.', 'Hold at Flint’s beacon for 5 seconds.', 'Extract with Flint.'],
			requirement: 'Keep 1 rig berth and 1 pod bay free for salvage.',
		};
		case MERIDIAN_FREIGHT: return {
			steps: ['Reach dispatch to release 3 haulers.', 'Escort at least 2 to the landing yard.', extract],
			benefit: 'Negotiate salvage for a T1 Rattler that fits either escape rig.',
		};
	}
	switch (contract.kind) {
		case 'escort': return { steps: ['Reach dispatch to release 3 haulers.', 'Escort at least 2 to the landing yard. They follow the freight road independently.', extract] };
		case 'defend': return { steps: ['Keep the relay intact until the assault ends.', extract] };
		case 'demolition': return { steps: ['Destroy the marked installation.', extract], optional: 'You can bypass the garrison.' };
		case 'assassination': return { steps: [`Destroy the marked ${commandTargetName(contract)}.`, extract], optional: 'You can bypass supporting forces.' };
		case 'clearance': return { steps: [`Sweep all ${spread ? 5 : 3} sites. Eliminate every patrol and fixed gun.`, extract] };
		case 'raid': return { steps: [`Destroy all ${spread ? 4 : 3} marked installations in any order.`, extract], optional: 'You can bypass defenders.' };
		case 'recovery': return { steps: ['Hold the cache zone for 5 uninterrupted seconds.', 'Extract with the data.'], optional: 'You can bypass guards.' };
		case 'acquisition': return { steps: [`Activate ${spread ? 5 : 3} beacons within ${acquisitionSeconds(contract) / 60} minutes.`, 'Hold each zone for 3 uninterrupted seconds. Activated beacons stay active.', 'Extract once the deadline stops.'], optional: 'You can bypass defenders.' };
	}
};

// Posted jobs store context and instructions together. Only separate an exact
// known suffix so unfamiliar or historical rules always stay in field intel.
export const briefingContent = function (contract: Contract, story?: { contact: string; pitch: string; contract: Contract }) {
	const orders = primaryOrders(contract);
	const dispatch = function (contact: string, pitch: string, details: Orders, intel = '') {
		return { orders: details, transmission: { contact, pitch }, intel };
	};
	switch (contract.id) {
		case 'charter:recovery': return dispatch('Meridian Yard', 'A salvage crew left a flight recorder in the dry wash.', {
			steps: ['Hold the cache for 5 uninterrupted seconds.', 'Extract with the recorder.'],
			requirement: 'Keep 1 rig berth and 1 pod bay free.',
			benefit: 'Specter A at 65% integrity and its drop pod. Cash pays on extraction even without salvage space.',
		});
		case 'charter:freeholds': return dispatch('Meridian Yard', 'The recorder proves the yard still belongs to its crews. An Accord scout rig is hunting the witnesses.', {
			steps: ['Destroy the Accord scout rig.', 'Extract.'], benefit: 'The yard will vouch for you with the Freeholds.',
		});
		case 'charter:accord': return dispatch('Meridian Yard', 'The Accord wants the yard for a relay station.', {
			steps: ['Destroy the registry before the crews file their claim.', 'Extract.'],
		}, 'Expect a Freeholds scout rig on patrol.');
	}
	if (isContainment(contract)) return dispatch('Colony dispatch', 'A burrowing swarm has cut the evacuation route.', {
		steps: ['Kill the marked matriarch.', 'Extract.'],
	}, 'Drones will rush your squad. Leave a clear path back to pickup.');
	if (isLifeline(contract)) return dispatch('Local dispatch', 'A relief convoy lost its route data.', {
		...orders, optional: 'Take out the helicopters or sprint for pickup once the data is secure.',
	});
	if (isMeridianPatrol(contract)) return dispatch('Local dispatch', 'Smugglers stole a freight manifest.', orders, 'Independent security work available until rank 2.');
	if (contract.reconciliation) return dispatch(getFaction(contract.employer).name, 'Return the stolen cargo and we’ll reopen negotiations.', {
		...orders, steps: ['Hold the smugglers’ cache for 5 uninterrupted seconds.', 'Extract with the stolen cargo.'],
	});
	if (story) return dispatch(story.contact, story.pitch, meridianOperation(contract) ? orders : { steps: story.contract.briefing.split(/(?<=\.) /) });
	const variant = selectedVariant(contract);
	const instructions = variant?.briefing(contract.tier, contract) ?? contractCopy(contract.kind, contract.tier, contract).briefing;
	const context = contract.briefing.endsWith(instructions) ? contract.briefing.slice(0, -instructions.length).trim() : '';
	const transmission = context ? { contact: contract.nonState ? 'Local dispatch' : getFaction(contract.employer).name, pitch: context } : undefined;
	const known = Boolean(context) || contract.briefing === instructions;
	// Variant copy is authored as complete instructions, including timing,
	// alternate extraction routes and bounty terms. Keep every sentence up front.
	if (variant) return { orders: { steps: instructions.split(/(?<=\.) /) }, transmission, intel: known ? '' : contract.briefing };
	const sites = contract.kind === 'raid' && contract.fieldLayout === 'spread-sites'
		? 'Targets include the tank farm, pump yard, freight depot and transfer station.' : '';
	return { orders, transmission, intel: known ? sites : contract.briefing };
};
