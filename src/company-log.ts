import { rarityLabel } from './rarity-ui';
import { html, nothing } from 'lit-html';
import { boardAvailability, cancellationQuote, getTransmission, localRecovery, type Campaign } from './campaign';
import type { BridgeActions, ShipView } from './campaign-ui';
import type { ShipScreen } from './company-ui';
import { CARRIER_PRICE, COMMAND_LEAD_WINS, carrierName, type CarrierId } from './carriers';
import { deploymentIssue, getOwnedMech, monthlyUpkeep, nextUpkeepDay, UPKEEP_MONTH_DAYS } from './company';
import { leadDestination, leadInstruction, leadStep, missionLeads, trackedLead, yardCall, type MissionLead } from './mission-leads';
import { leadProgress, missionHistory, rollText, type MissionRecord } from './mission-history';
import { contactMessage, contactPortrait } from './mission-contact-ui';
import { getChainStatus, storyProgress } from './contract-chains';
import { MISSION_NAMES, type PlanetId } from './campaign-types';
import { createOrbitDisc } from './orbit-plate';
import { ref } from 'lit-html/directives/ref.js';
import { secondSeat } from './charter';
import { distinctions } from './company-records';
import { deploymentFee, deploymentSummary } from './deployment-fees';
import { offensives } from './fronts';
import { infestationSites, invasionBulletin } from './infestation';
import { getContact } from './mission-contacts';
import { getPilot, getRecruitOffers } from './pilots';
import { companyRank, reputationProgress } from './reputation';
import { rigName, spentPoints, type RigId } from './rigs';
import { getPlanet, tripDays } from './universe';
import { inspectWorkspacePane, selectWorkspacePane, textItems, type WorkspacePane } from './workspace';

export interface Objective {
	planet?: PlanetId;
	contractId?: string;
	title: string;
	action: string;
	detail: string;
	screen: ShipScreen;
	view: ShipView;
}
export const serviceYear = function (day: number) { return Math.floor((day - 1) / (12 * UPKEEP_MONTH_DAYS)) + 1; };
const board = { screen: 'bridge', view: 'board', action: 'Contract board' } as const;
const fleet = { screen: 'bridge', view: 'fleet', action: 'Fleet' } as const;
const signedObjective = function (ship: Campaign, id: CarrierId): Objective | undefined {
	if (id !== 'wayfarer' || !ship.signed || ship.active) return undefined;
	const title = ship.signed.withdrawn ? 'Employer withdrawal' : 'Signed job';
	const job = ship.signed.contract.title;
	if (ship.transit && !cancellationQuote(ship)) return {
		screen: 'calendar', view: 'calendar', action: 'Calendar',
		title: title + ' · ' + getPlanet(ship.transit.destination).name + ' in ' + ship.transit.remainingDays + 'd',
		detail: job + ' · Review in Contracts after arrival.',
	};
	return { ...board, title, detail: ship.signed.withdrawn
		? `“${job}” closed when the front changed. Check Contracts for a replacement or claim compensation.` : job };
};
const operationalObjective = function (ship: Campaign, id: CarrierId, signed: Objective | undefined): Objective | undefined {
	const orders = ship.operations?.length;
	if (ship.active) return { ...board, title: ship.active.title, detail: 'Review the signed contract before deployment.' };
	if (orders) return { title: orders === 1 ? 'One sortie staged' : orders + ' sorties staged', detail: 'Review teams and orders before advancing the fleet clock.', screen: 'bridge', view: 'operations', action: 'Operations' };
	if (ship.transit) return signed?.view === 'calendar' ? signed : { title: 'Inbound to ' + getPlanet(ship.transit.destination).name, detail: 'Other ships continue to travel, work and fight while you cross the system.', screen: 'calendar', view: 'calendar', action: 'Calendar' };
	const order = ship.workOrders[0];
	if (id === 'wayfarer' && ship.fleet.length === 1 && order) return {
		screen: 'calendar', view: 'calendar', action: 'Calendar', title: `${rigName(order.frameId)} · Ready day ${order.readyDay}`,
		detail: 'Your only rig is in Engineering. Advance Calendar to the completion date or open Contracts for a sponsored sortie.',
	};
	if (signed && ship.signed?.withdrawn) return signed;
	const recovery = id === 'wayfarer' ? localRecovery(ship) : undefined;
	if (recovery?.kind === 'withdraw') return { ...fleet, title: 'Fund the next jump',
		detail: `Work is available at ${getPlanet(recovery.destination).name}. Select a carrier in Fleet and open its finances. Withdraw ${recovery.amount.toLocaleString()} CR to cover the fare.` };
	if (recovery?.kind === 'job') return { ...board, title: 'Lifeline · Local recovery', action: 'Review local job',
		detail: `Lead the convoy recovery for ${recovery.contract.reward.toLocaleString()} CR plus your lead fee before deductions. No faction standing required.` };
	if (infestationSites(ship).length) return { screen: 'starmap', view: 'brood', title: infestationSites(ship).length === 1 ? 'Brood alert · One system' : 'Brood alert · ' + infestationSites(ship).length + ' systems', detail: invasionBulletin(ship), action: 'Containment' };
	return undefined;
};

const bestFieldLead = function (company: Campaign) {
	let wins = 0, name = '';
	for (const id of company.pilots) {
		const total = company.leadWins?.[id] ?? 0;
		if (id === 'player' || total <= wins) continue;
		wins = total;
		name = getPilot(id).callsign;
	}
	return { wins, name };
};

const automaticObjective = function (ship: Campaign, id: CarrierId): Objective {
	const report = { screen: 'starmap', view: 'fronts', action: 'War reports' } as const;
	const yard = !ship.active && id === 'wayfarer' && ship.mode === 'career' && ship.planetId === 'meridian';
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
		const { name, wins } = bestFieldLead(ship);
		if (wins < COMMAND_LEAD_WINS) return { ...board, title: 'Train a field lead · ' + wins + '/' + COMMAND_LEAD_WINS,
			detail: (name ? 'Best lead · ' + name + '. ' : '') + 'Send a squad without yourself. The same field lead must win three missions to captain a carrier.' };
		if (ship.credits >= CARRIER_PRICE) return { ...fleet, title: 'Commission a second ship', detail: 'Set aside a rig, pod and operating funds for the new commander. Transfer them before the ships part ways.' };
	}
	const next = offensives(ship)[0];
	if (next) return { ...report, title: getPlanet(next.planetId).name + ' · Assault day ' + next.deadline, detail: 'Back a side at the target or threaten the source of the attack. The factions will act even if you stay out.' };
	return { ...board, title: 'Find work', detail: 'Take a contract yourself, bring a wing or dispatch a crew.' };
};

const departureAdvice = function (ship: Campaign) {
	if (ship.transit || ship.active || ship.operations?.length || ship.fleet.length === 1 && ship.workOrders.length) return [];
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

const missionEntry = function (mission: MissionRecord) {
	const { day, contract, outcome, shipId, crew, squad, lead, netPay, companyReputation } = mission;
	const command = crew ? lead ? 'Field lead · ' + getPilot(lead.pilotId).callsign : 'Crew-led · Lead unavailable'
		: !squad ? 'Player-led' : squad.length === 1 ? 'Player solo' : 'Player with wing';
	return html`<article class="mission-entry" data-outcome=${outcome}>
		<div class="mission-day">Day ${day}<strong>${outcome}</strong></div>
		<div><b>${contract.title}</b>
			<span>${getPlanet(contract.planetId).name} · T${contract.tier} ${MISSION_NAMES[contract.kind]} · ${carrierName(shipId)}</span>
			<span>${squad?.map(function (member) { return getPilot(member.pilotId).callsign + ' / ' + rigName(member.frameId) + ' ' + member.integrity + '%'; }).join(' · ') ?? 'Squad unavailable'}</span>
		</div>
		<div><b>${command}</b>
			${lead ? html`<span class="mission-credit">${leadProgress(lead, outcome === 'won')}</span>` : crew ? nothing : html`<span>No field lead credit</span>`}
			<span>${netPay.toLocaleString()} CR net · ${companyReputation > 0 ? '+' : ''}${companyReputation} REP</span>
		</div>
		${crew ? html`<div class="mission-checks"><span>Objective ${rollText(crew.objective)}</span><span>Extraction ${rollText(crew.extraction)}</span></div>` : nothing}
	</article>`;
};

const missionHistoryPane = function (root: HTMLElement, company: Campaign): WorkspacePane {
	const entries = missionHistory(company);
	const total = company.completed + company.failed;
	return { id: 'mission-history', label: 'Mission history', actions: html`
		<button @click=${function () { selectWorkspacePane(root, 'journal'); }}>← OBJECTIVES</button>
		${total > entries.length ? html`<span class="mission-limit">Latest ${entries.length} of ${total} missions</span>` : nothing}`,
		items: entries.length ? entries.map(missionEntry) : textItems(total ? 'Earlier mission reports are unavailable.' : 'Completed, failed and aborted contracts will appear here.') };
};

const companyRecord = function (root: HTMLElement, company: Campaign, ship: Campaign, actions: BridgeActions): WorkspacePane {
	const history = company.history ?? [];
	const lead = bestFieldLead(company);
	const yard = company.charter === 'accord' ? 'The Accord holds the lease.' : company.charter === 'freeholds' ? 'The yard belongs to its crews.'
		: company.charter === 'recovered' ? 'The recorder is safe. Choose a side on Drywell.' : 'Optional recovery on Drywell. Bring the Wayfarer.';
	return { id: 'record', label: 'Company record', actions: html`<button @click=${function () { selectWorkspacePane(root, 'journal'); }}>← OBJECTIVES</button>`, items: [
		html`<span class="eyebrow">Year ${serviceYear(company.day)} · Day ${company.day} · Rank ${companyRank(company)}</span>`,
		...storyProgress(company).flatMap(function (progress) {
			const status = getChainStatus(progress);
			return status?.last && !status.offers.length ? textItems(status.title + ' · ' + status.last.success) : [];
		}),
		...(actions.shipId === 'wayfarer' ? departureAdvice(ship) : []),
		html`<h3>${company.companyName ?? 'Company record'}</h3>`,
		...(company.meridian?.verdict ? textItems(company.meridian.verdict === 'freeholds'
			? 'Drywell yard · Worker-owned. Repairs here cost 20% less.'
			: 'Drywell yard · Accord lease. Specialist energy weapons available one tier early.') : []),
		...textItems(invasionBulletin(company)),
		...textItems(`${company.completed} completed · ${company.failed} lost · ${company.carriers?.length ? (company.carriers.length + 1) + ' ships' : '1 ship'}. ${reputationProgress(company)}.`),
		...(company.mode === 'career' ? textItems('Drywell yard · ' + yard) : []),
		...textItems(`${carrierName(actions.shipId)} upkeep · ${monthlyUpkeep(ship).toLocaleString()} CR due day ${nextUpkeepDay(ship.day)}.`),
		...(!company.carriers?.length ? textItems(`First carrier · ${company.credits.toLocaleString()} / ${CARRIER_PRICE.toLocaleString()} CR. Best field lead · ${lead.name ? lead.name + ' · ' : ''}${lead.wins} / ${COMMAND_LEAD_WINS} wins.`) : []),
		html`<h3>Service distinctions</h3>`,
		...Object.entries(distinctions).map(function ([kind, title]) {
			const earned = history.find(function (entry) { return entry.kind === kind; });
			return html`<div class="company-distinction" data-earned=${Boolean(earned)}><span>${earned ? '◆' : '◇'}</span><b>${title}</b><small>${earned ? 'Day ' + earned.day + ' · ' + getPlanet(earned.planetId).name : 'Open'}</small></div>`;
		}),
	] };
};

const leadObjective = function (ship: Campaign, id: CarrierId, lead: MissionLead): Objective {
	const planet = leadDestination(lead);
	const first = lead.offers[0];
	const location = planet ? getPlanet(planet).name + ' · ' : '';
	const info = { title: leadStep(lead), detail: location + leadInstruction(lead) };
	if (id !== 'wayfarer') return { ...fleet, ...info, action: 'Select Wayfarer' };
	if (ship.active) return { ...board, ...info, action: 'Active contract' };
	if (planet && (ship.transit || planet !== ship.planetId)) return { ...info, screen: 'starmap', view: 'route', action: 'View on map', planet };
	if (!first || lead.offers.length > 1) return { ...info, screen: 'bridge', view: 'journal', action: 'Review offers' };
	if (lead.id === 'charter') return { ...info, ...board, contractId: first.contract.id, action: 'Review contract' };
	return { ...info, screen: 'bridge', view: 'transmission', action: 'Campaign' };
};

export const companyGuidance = function (ship: Campaign, id: CarrierId) {
	const tracked = trackedLead(ship);
	const signed = signedObjective(ship, id);
	const urgent = operationalObjective(ship, id, signed);
	const goal = tracked ? leadObjective(ship, id, tracked) : urgent ?? automaticObjective(ship, id);
	const alerts: Objective[] = [];
	if (tracked && urgent) alerts.push(urgent);
	if (signed && signed !== urgent) alerts.push(signed);
	return { tracked, goal, alerts };
};

export const guidanceAlerts = function (alerts: readonly Objective[], open: (goal: Objective) => void) {
	return alerts.length ? html`<div class="company-alerts">${alerts.map(function (item) {
		return html`<button @click=${function () { open(item); }}><b>${item.title}</b><span>${item.detail}</span><strong>${item.action} →</strong></button>`;
	})}</div>` : nothing;
};

export const trackingFlag = html`<svg class="tracking-flag" viewBox="0 0 20 20" width="16" height="16" fill="currentColor">
	<path d="M3 2h2v1c5-3 8 3 13 0v10c-5 3-8-3-13 0v5H3z"/>
</svg>`;

const planets = new Map<PlanetId, string>();
const logPlanet = function (planet: PlanetId) {
	return ref(function (element) {
		if (!(element instanceof HTMLImageElement)) return;
		let image = planets.get(planet);
		if (!image) {
			const canvas = document.createElement('canvas');
			const { size, pixels } = createOrbitDisc(getPlanet(planet), 3);
			canvas.width = canvas.height = size;
			canvas.getContext('2d')?.putImageData(new ImageData(pixels, size, size), 0, 0);
			image = canvas.toDataURL('image/webp');
			planets.set(planet, image);
		}
		element.src = image;
	});
};

const leadDetail = function (ship: Campaign, lead: MissionLead, actions: BridgeActions) {
	const planet = leadDestination(lead);
	const first = lead.offers[0];
	if (!first) return nothing;
	const tracked = ship.trackedLead === lead.id;
	const choice = lead.offers.length > 1;
	const local = !ship.transit && ship.planetId === planet;
	const review = function (id: string, opener: EventTarget | null) {
		actions.selectContract(id, 'journal', opener);
	};
	const available = actions.shipId === 'wayfarer' && !ship.active && local;
	const travel = planet && !local && !ship.active && actions.shipId === 'wayfarer';
	const distance = planet && !local && !ship.transit ? tripDays(ship.planetId, planet) : undefined;
	return html`<article class="lead-detail">
		<header>
			${planet ? html`<img alt="" ${logPlanet(planet)}><span class="eyebrow">${getPlanet(planet).name} · ${local ? 'In orbit' : distance ? distance + 'd away' : 'In transit'}</span>` : nothing}
			<h2>${leadStep(lead)}</h2>
		</header>
		<div class="lead-body">
			${lead.previous ? html`<p class="workspace-copy">${lead.previous}</p>` : nothing}
			${choice ? lead.offers.map(function ({ contract, contact, pitch }) {
				return html`<button class="lead-offer" ?disabled=${!available} @click=${function (event: Event) { review(contract.id, event.currentTarget); }}>
					${contactPortrait(contact)}<span><b>${contract.title}${available ? ' →' : ''}</b><small>${contact.name} · ${contact.role}</small>${pitch}</span>
				</button>`;
			}) : contactMessage(first.contact, first.contract.id === secondSeat.id ? yardCall : first.pitch)}
			<div class="lead-step"><small>${lead.progress} · ${choice ? 'Decision' : 'Next step'}</small>
				<p>${leadInstruction(lead)}</p></div>
			<div class="lead-actions">
				<button data-track-lead=${lead.id} aria-pressed=${tracked} @click=${function () { actions.trackLead(tracked ? undefined : lead.id); }}>
					${trackingFlag} ${tracked ? 'Clear tracking' : 'Track lead'}
				</button>
				${actions.shipId !== 'wayfarer' ? html`<button @click=${function () { actions.navigate('bridge', 'fleet'); }}>SELECT WAYFARER →</button>`
					: ship.active ? html`<button @click=${actions.openBoard}>ACTIVE CONTRACT →</button>`
					: travel ? html`<button @click=${function () { actions.plotStoryCourse(planet); }}>VIEW ON MAP →</button>`
					: available && !choice ? html`<button data-review-lead @click=${function (event: Event) { review(first.contract.id, event.currentTarget); }}>REVIEW CONTRACT →</button>` : nothing}
			</div>
		</div>
	</article>`;
};

export const companyLog = function (root: HTMLElement, company: Campaign, ship: Campaign, actions: BridgeActions): WorkspacePane[] {
	const { goal, tracked, alerts } = companyGuidance(ship, actions.shipId);
	const leads = missionLeads(company);
	const reading = leads.find(function (lead) { return lead.id === actions.readingLead; }) ?? tracked ?? leads[0];
	const open = function (item: Objective) {
		if (item.contractId) actions.reviewContract(item.contractId);
		else if (item.view === 'board') actions.openBoard();
		else actions.navigate(item.screen, item.view);
	};
	const journal: WorkspacePane = { id: 'journal', label: 'Objectives', scrollable: true, items: [
		html`<div class="log-toolbar"><h3>Objectives · ${leads.length}</h3>
			<button @click=${function (event: Event) { inspectWorkspacePane(root, 'mission-history', event.currentTarget); }}>MISSION HISTORY →</button>
			<button @click=${function (event: Event) { inspectWorkspacePane(root, 'record', event.currentTarget); }}>COMPANY RECORD →</button></div>
		${guidanceAlerts(alerts, open)}
		<div class="lead-layout">
			<div class="lead-list">
				${leads.map(function (lead) {
					const first = lead.offers[0];
					if (!first) return nothing;
					return html`<button data-lead=${lead.id} ?data-menu-initial=${reading?.id === lead.id} aria-pressed=${reading?.id === lead.id}
						@click=${function () { actions.readLead(lead.id); }}>
						${contactPortrait(first.contact)}
						<span><b>${lead.title}</b>
							${lead.offers.map(function (offer) { return offer.contact.name; }).join(' / ')} · ${getPlanet(first.contract.planetId).name}
							<small>${lead.progress}</small></span>
						<span class="lead-summary">${leadStep(lead)}${tracked?.id === lead.id ? html`<strong>${trackingFlag} TRACKED</strong>` : nothing}</span>
					</button>`;
				})}
				${!tracked ? html`<div class="log-auto">
					<small>Automatic guidance</small><h3>${goal.title}</h3><p class="workspace-copy">${goal.detail}</p>
					<button data-log-action @click=${function () { open(goal); }}>${goal.action.toUpperCase()} →</button>
				</div>` : html`<p class="workspace-copy">Tracking changes guidance only. It never signs a job or launches a squad.</p>`}
			</div>
			${reading ? leadDetail(ship, reading, actions) : html`<div class="log-empty"><h3>No ongoing leads</h3><p class="workspace-copy">New transmissions will appear here.</p></div>`}
		</div>`,
	] };
	return [journal, companyRecord(root, company, ship, actions), missionHistoryPane(root, company)];
};
