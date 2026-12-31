import { rarityLabel } from './rarity-ui';
import { html } from 'lit-html';
import { boardAvailability, getTransmission, localRecovery, type Campaign } from './campaign';
import type { BridgeActions, ShipView } from './campaign-ui';
import type { ShipScreen } from './company-ui';
import { CARRIER_PRICE, COMMAND_LEAD_WINS, carrierName, type CarrierId } from './carriers';
import { deploymentIssue, getOwnedMech, monthlyUpkeep, nextUpkeepDay, UPKEEP_MONTH_DAYS } from './company';
import { secondSeat } from './charter';
import { distinctions } from './company-records';
import { deploymentFee, deploymentSummary } from './deployment-fees';
import { offensives } from './fronts';
import { infestationSites, invasionBulletin } from './infestation';
import { getContact } from './mission-contacts';
import { getRecruitOffers } from './pilots';
import { companyRank, reputationProgress } from './reputation';
import { rigName, spentPoints, type RigId } from './rigs';
import { getPlanet } from './universe';
import { textItems, type WorkspacePane } from './workspace';

interface Objective {
	contractId?: string;
	title: string;
	action: string;
	detail: string;
	screen: ShipScreen;
	view: ShipView;
}
export const serviceYear = function (day: number) { return Math.floor((day - 1) / (12 * UPKEEP_MONTH_DAYS)) + 1; };
export const nextObjective = function (ship: Campaign, id: CarrierId): Objective {
	const board = { screen: 'bridge', view: 'board', action: 'Contract board' } as const;
	const fleet = { screen: 'bridge', view: 'fleet', action: 'Fleet' } as const;
	const report = { screen: 'starmap', view: 'fronts', action: 'War reports' } as const;
	const yard = !ship.active && id === 'wayfarer' && ship.mode === 'career' && ship.planetId === 'meridian';
	const orders = ship.operations?.length;
	if (ship.active) return { ...board, title: ship.active.title, detail: 'Review the signed contract before deployment.' };
	if (orders) return { title: orders === 1 ? 'One sortie staged' : orders + ' sorties staged', detail: 'Review teams and orders before advancing the fleet clock.', screen: 'bridge', view: 'operations', action: 'Operations' };
	if (ship.transit) return { title: 'Inbound to ' + getPlanet(ship.transit.destination).name, detail: 'Other ships continue to travel, work and fight while you cross the system.', screen: 'calendar', view: 'calendar', action: 'Calendar' };
	const order = ship.workOrders[0];
	if (id === 'wayfarer' && ship.fleet.length === 1 && order) return {
		screen: 'calendar', view: 'calendar', action: 'Calendar', title: `${rigName(order.frameId)} · Ready day ${order.readyDay}`,
		detail: 'Your only rig is in Engineering. Advance Calendar to the completion date or open Contracts for a sponsored sortie.',
	};
	if (id === 'wayfarer' && ship.signed?.withdrawn) return { ...board, title: 'Employer withdrawal',
		detail: `“${ship.signed.contract.title}” closed when the front changed. Check Contracts for a replacement or claim compensation.` };
	const recovery = id === 'wayfarer' ? localRecovery(ship) : undefined;
	if (recovery?.kind === 'withdraw') return { ...fleet, title: 'Fund the next jump',
		detail: `Work is available at ${getPlanet(recovery.destination).name}. Select a carrier in Fleet and open its finances. Withdraw ${recovery.amount.toLocaleString()} CR to cover the fare.` };
	if (recovery?.kind === 'job') return { ...board, title: 'Lifeline · Local recovery', action: 'Review local job',
		detail: `Lead the convoy recovery for ${recovery.contract.reward.toLocaleString()} CR plus your lead fee before deductions. No faction standing required.` };
	if (infestationSites(ship).length) return { screen: 'starmap', view: 'brood', title: infestationSites(ship).length === 1 ? 'Brood alert · One system' : 'Brood alert · ' + infestationSites(ship).length + ' systems', detail: invasionBulletin(ship), action: 'Containment' };
	if (id !== 'wayfarer') return { ...fleet, title: 'Direct ' + carrierName(id), detail: 'Review orders, assign a standing priority or transfer equipment at a rendezvous.' };
	const signal = ship.meridian && getTransmission(ship);
	if (signal && (signal.offers.length || ship.meridian?.b17 === 'pending')) {
		const next = signal.offers[0];
		const title = signal.offers.length > 1 ? signal.title : next?.contract.title ?? 'Blackstep B-17 salvage';
		return { title, detail: next ? `${getPlanet(next.contract.planetId).name} · ${getContact(next.contact).name} · “${next.pitch}”` : 'Decide what to do with the wreck.', screen: 'bridge', view: 'transmission', action: 'Campaign' };
	}
	if (yard && !ship.charter) return {
		...board, contractId: secondSeat.id, action: 'Review contract',
		title: ship.fleet.length === 1 ? 'Build your first squad' : 'Recover the Drywell recorder',
		detail: `${secondSeat.title} · Recover the recorder for ${secondSeat.reward.toLocaleString()} CR, a damaged Specter A and a drop pod.`,
	};
	if (ship.fleet.length > 1 && ship.pilots.length === 1 && getRecruitOffers(ship).some(function (offer) { return offer.price <= ship.credits; })) {
		return { title: 'A pilot for the second rig', action: 'Recruitment', detail: 'Hire a pilot, then fill a second seat in your squad or give them their own contract.', screen: 'pilots', view: 'recruitment' };
	}
	if (yard && ship.charter === 'recovered') return { ...board, title: 'Two bids for the yard', detail: 'The Freeholds want a witness protected. The Accord will pay to silence the claim. The first successful bid closes the other.' };
	const localJobs = boardAvailability(ship, ship.planetId, id).status === 'eligible';
	if (!localJobs) return { screen: 'starmap', view: 'route', title: getPlanet(ship.planetId).name + ' · No local work',
		detail: 'Turn on Difficulty in the Starmap. Look for Eligible in a secure interior for Tier 1–2 work. Check Contracts after arrival.',
		action: 'Find work' };
	if (ship.pilots.length > 1 && !ship.carriers?.length) {
		const leads = Math.max(...ship.pilots.map(function (pilot) { return ship.leadWins?.[pilot] ?? 0; }));
		if (leads < COMMAND_LEAD_WINS) return { ...board, title: 'Train a field lead · ' + leads + '/' + COMMAND_LEAD_WINS, detail: 'Stage a job without yourself and select a field lead. Three successful commands qualify a pilot to captain a carrier.' };
		if (ship.credits >= CARRIER_PRICE) return { ...fleet, title: 'Commission a second ship', detail: 'Set aside a rig, pod and operating funds for the new commander. Transfer them before the ships part ways.' };
	}
	const next = offensives(ship)[0];
	if (next) return { ...report, title: getPlanet(next.planetId).name + ' · Assault day ' + next.deadline, detail: 'Back a side at the target or threaten the source of the attack. The factions will act even if you stay out.' };
	return { ...board, title: 'Find work', detail: 'Take a contract yourself, bring a wing or dispatch a crew.' };
};

const departureAdvice = function (ship: Campaign) {
	if (ship.transit || ship.active || ship.operations?.length) return [];
	const solo = function (frameId: RigId) { return [{ pilotId: 'player', frameId }] as const; };
	if (!ship.transports.length || !ship.fleet.some(function (mech) { return !deploymentIssue(ship, mech.frameId) && deploymentFee(ship, solo(mech.frameId)) <= ship.credits; })) {
		return textItems('Short on funds or out of rigs? Open an eligible briefing in Contracts. Full support covers the rig and launch for 65% of pay, or 50% on Lifeline.');
	}
	const rig = getOwnedMech(ship);
	if (ship.completed || ship.failed || !rig || deploymentIssue(ship, rig.frameId)) return [];
	const { build, frameId } = rig;
	const unspent = build.points - spentPoints(build.tuning);
	const boostInStores = ship.enhancements?.some(function (item) { return item.kind === 'boost'; });
	return [
		html`<h3>First deployment</h3>`,
		...textItems(`Start with a Tier 1 job. ${rigName(frameId)} solo · ${deploymentSummary(ship, solo(frameId))}. Includes weapons and ammo.`),
		...textItems({ prefix: html`${rarityLabel(build.rarity)} · `, text: `${unspent} unspent point${unspent === 1 ? '' : 's'} · ${build.equipment.length}/${build.slots} slots filled. Tuning costs credits and time in Rig Bay → Workshop.` }),
		...(!build.equipment.length ? textItems(boostInStores
			? 'Your Boost module is in stores. Fit it in Rig Bay → Workshop and advance Calendar to unlock Dash.'
			: 'Sprint works with an empty slot. For Dash, buy a Boost module in Market → Gear and fit it in Rig Bay → Workshop.') : []),
	];
};

export const companyLog = function (company: Campaign, ship: Campaign, actions: BridgeActions): WorkspacePane {
	const goal = nextObjective(ship, actions.shipId);
	const jump = function () {
		if (goal.contractId) actions.reviewContract(goal.contractId);
		else if (goal.view === 'board') actions.openBoard();
		else actions.navigate(goal.screen, goal.view);
	};
	const history = company.history ?? [];
	const lead = Math.max(0, ...company.pilots.map(function (pilot) { return company.leadWins?.[pilot] ?? 0; }));
	const yard = company.charter === 'accord' ? 'The Accord holds the lease.' : company.charter === 'freeholds' ? 'The yard belongs to its crews.'
		: company.charter === 'recovered' ? 'The recorder is safe. Choose a side on Drywell.' : 'Optional recovery on Drywell. Bring the Wayfarer.';
	return { id: 'journal', label: 'Company log', items: [
		html`<div class="log-heading"><span class="eyebrow">Year ${serviceYear(company.day)} · Day ${company.day} · Rank ${companyRank(company)}</span><h3>${goal.title}</h3></div>`,
		...textItems(goal.detail),
		html`<button class="primary" data-log-action @click=${jump}>${goal.action.toUpperCase()} →</button>`,
		...(actions.shipId === 'wayfarer' && goal.screen !== 'calendar' ? departureAdvice(ship) : []),
		html`<h3>${company.companyName ?? 'Company record'}</h3>`,
		...(company.meridian?.verdict ? textItems(company.meridian.verdict === 'freeholds'
			? 'Drywell yard · Worker-owned. Repairs here cost 20% less.'
			: 'Drywell yard · Accord lease. Specialist energy weapons available one tier early.') : []),
		...textItems(invasionBulletin(company)),
		...textItems(`${company.completed} completed · ${company.failed} lost · ${company.carriers?.length ? (company.carriers.length + 1) + ' ships' : '1 ship'}. ${reputationProgress(company)}.`),
		...(company.mode === 'career' ? textItems('Drywell yard · ' + yard) : []),
		...textItems(`${carrierName(actions.shipId)} upkeep · ${monthlyUpkeep(ship).toLocaleString()} CR due day ${nextUpkeepDay(ship.day)}.`),
		...(!company.carriers?.length ? textItems(`First carrier · ${company.credits.toLocaleString()} / ${CARRIER_PRICE.toLocaleString()} CR. Best field lead · ${lead} / ${COMMAND_LEAD_WINS} wins.`) : []),
		html`<h3>Service distinctions</h3>`,
		...Object.entries(distinctions).map(function ([kind, title]) {
			const earned = history.find(function (entry) { return entry.kind === kind; });
			return html`<div class="company-distinction" data-earned=${Boolean(earned)}><span>${earned ? '◆' : '◇'}</span><b>${title}</b><small>${earned ? 'Day ' + earned.day + ' · ' + getPlanet(earned.planetId).name : 'Open'}</small></div>`;
		}),
	] };
};
