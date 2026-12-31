import { contractCopy } from './campaign';
import type { Contract } from './campaign-types';
import { missionTransmission } from './mission-transmissions';
import { type AuthoredStep, MERIDIAN_DEED, MERIDIAN_FREIGHT, MERIDIAN_RESCUE, MERIDIAN_TITLE } from './contract-chains';
import { MERIDIAN_UPLOAD_SECONDS, meridianOperation } from './meridian-field';
import { acquisitionSeconds } from './mission-layout-policy';
import { selectedVariant } from './mission-variants';
import { isContainment } from './infestation';
import { isLifeline, isMeridianPatrol } from './lifeline';
import { commandTargetName } from './missions';
import { isSupplyRaid, RAID_BREACH_FRACTION } from './raid';

interface Orders {
	steps: string[];
	optional?: string;
	requirement?: string;
	benefit?: string;
}

const primaryOrders = function (contract: Contract): Orders {
	const extract = 'Extract.';
	const spread = contract.fieldLayout === 'spread-sites';
	const wreck = 'Destroy Lockjaw’s Blackstep B-17 to claim the wreck.';
	switch (contract.id) {
		case MERIDIAN_DEED: return {
			steps: ['Reach the uplink to start filing.', `Protect it for ${MERIDIAN_UPLOAD_SECONDS} seconds.`, extract],
			optional: wreck, benefit: '20% off Drywell repairs on success.',
		};
		case MERIDIAN_TITLE: return {
			steps: ['Destroy the registry.', extract], optional: wreck,
			benefit: 'Unlock Accord specialist energy stock on Drywell.',
		};
		case MERIDIAN_RESCUE: return {
			steps: ['Destroy the damaged Jackleg hunting Flint.', 'Hold at Flint’s beacon for 5 seconds.', 'Extract with Flint.'],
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
		case 'clearance': return spread ? {
			steps: ['Eliminate all five garrisons, including their fixed guns.', extract],
			optional: 'You can bypass roadside defenses and patrol trucks.',
		} : { steps: ['Sweep all 3 sites. Eliminate every patrol and fixed gun.', extract] };
		case 'raid': return {
			steps: [`Destroy all ${spread ? 4 : 3} marked installations in any order.`, extract],
			optional: isSupplyRaid(contract) ? `Bypass defenders or fight through. Shoot red-striped equipment to blast away ${Math.round(RAID_BREACH_FRACTION * 100)}% of a site's integrity.` : 'You can bypass defenders.',
		};
		case 'recovery': return { steps: ['Hold the cache zone for 5 uninterrupted seconds.', 'Extract with the data.'], optional: 'You can bypass guards.' };
		case 'acquisition': return { steps: [`Activate ${spread ? 5 : 3} beacons within ${acquisitionSeconds(contract) / 60} minutes.`, 'Hold each zone for 3 uninterrupted seconds. Activated beacons stay active.', 'Extract once the deadline stops.'], optional: 'You can bypass defenders.' };
	}
};

// Posted jobs store context and instructions together. Only separate an exact
// known suffix so unfamiliar or historical rules always stay in field intel.
export const briefingContent = function (contract: Contract, story?: AuthoredStep) {
	const orders = primaryOrders(contract);
	const transmission = missionTransmission(contract, story);
	const dispatch = function (details: Orders, intel = '') {
		return { orders: details, transmission, intel };
	};
	switch (contract.id) {
		case 'charter:recovery': return dispatch({
			steps: ['Hold the cache for 5 uninterrupted seconds.', 'Extract with the recorder.'],
			requirement: 'Keep 1 rig berth and 1 pod bay free.',
			benefit: 'Specter A at 65% integrity and its drop pod. Cash pays on extraction even without salvage space.',
		});
		case 'charter:freeholds': return dispatch({
			steps: ['Destroy the Accord scout rig.', 'Extract.'], benefit: 'The yard will vouch for you with the Freeholds.',
		});
		case 'charter:accord': return dispatch({
			steps: ['Destroy the registry before the crews file their claim.', 'Extract.'],
		}, 'Expect a Freeholds scout rig on patrol.');
	}
	if (isContainment(contract)) return dispatch({
		steps: ['Kill the marked matriarch.', 'Extract.'],
	}, 'Drones will rush your squad. Leave a clear path back to pickup.');
	if (isLifeline(contract)) return dispatch({
		...orders, optional: 'Take out the helicopters or sprint for pickup once the data is secure.',
	});
	if (isMeridianPatrol(contract)) return dispatch(orders, 'Independent security work available until rank 2.');
	if (contract.reconciliation) return dispatch({
		...orders, steps: ['Hold the smugglers’ cache for 5 uninterrupted seconds.', 'Extract with the stolen cargo.'],
	});
	if (story) return dispatch(meridianOperation(contract) ? orders : { steps: story.contract.briefing.split(/(?<=\.) /) });
	const variant = selectedVariant(contract);
	const instructions = variant?.briefing(contract.tier, contract) ?? contractCopy(contract.kind, contract.tier, contract).briefing;
	const known = contract.briefing.endsWith(instructions);
	const intel = known ? contract.briefing.slice(0, -instructions.length).trim() : contract.briefing;
	// Variant copy is authored as complete instructions, including timing,
	// alternate extraction routes and bounty terms. Keep every sentence up front.
	if (variant) return dispatch({ steps: instructions.split(/(?<=\.) /) }, intel);
	const sites = known && contract.kind === 'raid' && contract.fieldLayout === 'spread-sites'
		? 'Targets include the tank farm, pump yard, freight depot and transfer station.' : '';
	return dispatch(orders, [intel, sites].filter(Boolean).join(' '));
};
