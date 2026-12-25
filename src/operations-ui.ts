import { html, nothing } from 'lit-html';
import { fieldLeadFee, getPlanet, requiresCommander, type Campaign } from './campaign';
import { MISSION_NAMES, type Contract, type MissionKind, type PlanetId } from './campaign-types';
import { deploymentSummary } from './deployment-fees';
import { isCharter } from './charter';
import { isAuthoredContract } from './contract-chains';
import { TERRITORIAL_RISK } from './contract-risk';
import { baseReward } from './contract-terms';
import { contractTermsPicker, type ContractTermsActions } from './contract-terms-ui';
import { isContainment } from './infestation';
import { territorialReinforcements } from './missions';
import { getPilot, SQUAD_SIZE } from './pilots';
import { rigName } from './rigs';
import { sponsorShare } from './sponsorship';
import { carrierCompany, carrierIds, carrierName, type CarrierId } from './carriers';
import { canCommitFleetDay, type reviewFleetDay } from './fleet-day';
import { carrierOrderSummary } from './fleet-ui';
import { getTransportsById, transportName } from './transports';
import { TANK_DELAY_SECONDS } from './strategic-impact';
import type { WorkspacePane } from './workspace';

export interface OperationsActions extends ContractTermsActions {
	financeTravel: (destination: PlanetId) => void;
	editOperation: (contractId: string) => void;
	openBoard: () => void;
}

type OperationEntry = ReturnType<typeof reviewFleetDay>['entries'][number];
const companyPay = function ({ operation, live }: OperationEntry): number { return baseReward(operation) + (live ? fieldLeadFee(operation.contract) : 0); };
const MISSION_MARKS: Readonly<Record<MissionKind, string>> = {
	defend: '◉', demolition: '▧', assassination: '⊕', clearance: '⌖', raid: '▥', recovery: '▣', acquisition: '◈', escort: '⇉',
};

export const contractRiskSummary = function (contract: Contract): string {
	if (!contract.risk) return '';
	const { label, premiumPercent } = TERRITORIAL_RISK[contract.risk.zone];
	const reinforcements = territorialReinforcements(contract);
	return reinforcements
		? `${label} · ${reinforcements} extra ${reinforcements === 1 ? 'hostile' : 'hostiles'} · includes ${premiumPercent}% hazard pay`
		: `${label} · Standard force and pay`;
};

const shipLabel = function (ship: string, location: string) {
	return html`<div class="operation-ship"><span class="operation-ship-mark" aria-hidden="true"></span><b>${ship}</b><span class="operation-orbit-mark" aria-hidden="true"></span>${location}</div>`;
};

const operationCard = function (campaign: Campaign, entry: OperationEntry, actions: OperationsActions, manual: boolean) {
	const { operation: { contract, lineup }, live, leaderId, issues, forecast } = entry;
	const assigned = lineup.filter(function (slot) { return slot.pilotId !== null; });
	const local = carrierCompany(campaign, entry.operation.shipId);
	const craft = getTransportsById(local?.transports ?? [], entry.operation.transportIds);
	const readyRigs = assigned.filter(function (slot) { return slot.frameId !== null; }).length;
	const story = isAuthoredContract(contract);
	const charter = isCharter(contract);
	const mode = live ? 'Player-led' : requiresCommander(contract) ? 'Commander required' : assigned.length ? 'Crew-only' : '';
	const risk = contractRiskSummary(contract);
	return html`<article class="operation-entry" data-operation=${contract.id} data-live=${String(live)} data-blocked=${String(issues.length > 0)}>
		<button type="button" class="operation-card" ?disabled=${!manual} data-projected=${!manual} data-edit-operation=${manual ? contract.id : nothing} @click=${function () { actions.editOperation(contract.id); }}>
			<span class="operation-mark" aria-hidden="true">${MISSION_MARKS[contract.kind]}</span>
			<span class="operation-description">
				<span class="operation-kind">${story || charter ? html`<em>${charter ? 'Charter' : 'Story'}</em> / ` : ''}${isContainment(contract) ? 'Containment' : MISSION_NAMES[contract.kind]}${contract.strategy ? ` · Strategic impact ${contract.strategy.impact}/50` : ''}</span>
				<strong class="operation-name">${contract.title}</strong>
				${risk ? html`<span class="operation-kind">${risk}</span>` : ''}
				<span class="operation-pilots">${assigned.length ? assigned.map(function ({ pilotId, frameId }) {
					return pilotId ? html`<span><b>${getPilot(pilotId).callsign}</b>${pilotId === leaderId ? html` <em class="operation-field-lead">Lead</em>` : ''} / ${frameId ? rigName(frameId) : 'Rig needed'}</span>` : '';
				}) : 'No squad assigned'}</span>
				<span class="operation-kind" data-operation-transports>Transports · ${craft.length ? craft.map(transportName).join(' + ') : 'No transport assigned'}</span>
				${local && readyRigs ? html`<span class="operation-kind" data-operation-fee>Launch · ${deploymentSummary(local, lineup)}</span>` : nothing}
				<span class="operation-status">${mode ? html`<span class="operation-mode">${mode}</span>` : ''}<span class="operation-seats" role="img" aria-label=${`${readyRigs} of ${SQUAD_SIZE} rigs assigned`}>${lineup.map(function (_, index) { return html`<i data-filled=${String(index < readyRigs)}></i>`; })}</span>${issues.length ? html`<span class="operation-held">Needs attention</span>` : forecast ? html`<span>${Math.round(forecast.successChance)}% success</span>` : ''}</span>
				${contract.delayedTanks ? html`<span class="operation-kind">${live ? `Enemy tanks arrive ${TANK_DELAY_SECONDS}s later` : 'Tank delay reserved for player-led defense'}</span>` : ''}
				${issues[0] ? html`<span class="operation-blocker">${issues[0]}</span>` : ''}
			</span>
			<span class="operation-card-end"><span class="operation-pay">${companyPay(entry).toLocaleString()} <small>CR</small></span><span class="operation-edit">${manual ? 'Edit lineup ↗' : 'Commander’s plan'}</span></span>
		</button>
		${manual ? contractTermsPicker(entry.operation, actions, 'operations') : nothing}
	</article>`;
};

const ordersLeg = function (label: string, value: string, detail?: string, live = false) {
	return html`<li data-live=${String(live)}><span class="operation-kind">${label}</span><strong>${value}</strong>${detail ? html`<span>${detail}</span>` : ''}</li>`;
};

export const operationPanes = function (campaign: Campaign, actions: OperationsActions, { entries, issues, decisions, projected }: ReturnType<typeof reviewFleetDay>, selectedShip: CarrierId): WorkspacePane[] {
	const selected = carrierCompany(campaign, selectedShip) ?? campaign;
	const planet = getPlanet(selected.transit?.destination ?? selected.planetId);
	const groups = new Map<string, OperationEntry[]>();
	for (const entry of entries) {
		const key = `${entry.operation.shipId}/${entry.operation.contract.planetId}`;
		const group = groups.get(key);
		if (group) group.push(entry);
		else groups.set(key, [entry]);
	}
	const isManual = function (entry: OperationEntry) {
		return campaign.operations?.some(function (op) { return op.contract.id === entry.operation.contract.id; }) ?? false;
	};
	const card = function (entry: OperationEntry) { return operationCard(projected, entry, actions, isManual(entry)); };
	const count = entries.length;
	const live = entries.find(function (entry) { return entry.live; });
	const crewCount = entries.filter(function (entry) { return !entry.live; }).length;
	const blocked = entries.filter(function (entry) { return entry.issues.length > 0; });
	const ready = canCommitFleetDay(campaign);
	const pay = entries.reduce(function (total, entry) { return total + companyPay(entry); }, 0);
	const extras = entries.some(function (entry) { return entry.operation.terms; });
	const held = issues.length > 0 || count > 0;
	const state = ready ? 'Ready for Calendar' : held ? 'Needs attention' : 'No orders';
	const ships = carrierIds(campaign);
	const manifest: WorkspacePane = {
		id: 'operations', label: 'Staged contracts', scrollable: true,
		items: [
			html`<header class="operations-pane-heading"><h3>Staged contracts</h3>${count ? html`<span class="operation-count">${count}</span><button class="operation-open-board" type="button" @click=${actions.openBoard}>Contract board ↗</button>` : ''}</header>`,
			...[...groups.values()].flatMap(function ([first, ...rest]) {
				if (!first) return [];
				return [shipLabel(carrierName(first.operation.shipId), getPlanet(first.operation.contract.planetId).name), card(first), ...rest.map(card)];
			}),
			...(!count ? [shipLabel(carrierName(selectedShip), selected.transit ? `En route to ${planet.name}` : planet.name), html`<div class="operations-empty"><h3>No contracts staged</h3><p>${selected.transit ? 'This carrier can stage local contracts after arrival.' : 'Choose a local contract and assign its pilots, rigs and transports in Pilots → Squad.'}</p><button class="secondary" type="button" @click=${actions.openBoard}>Open contract board →</button></div>`] : []),
		],
	};
	const orders: WorkspacePane = {
		id: 'day-orders', label: 'Day orders', scrollable: true,
		items: [
			html`<header class="operations-pane-heading"><h3>Day orders</h3><span class="operation-state" data-state=${ready ? 'ready' : held ? 'held' : 'empty'}>${state}</span></header>`,
			...(live && campaign.sponsorship ? [html`<p class="operations-note">Sponsor takes ${sponsorShare(campaign.sponsorship)}% of the Commander’s gross pay before loan deductions.</p>`] : []),
			...(campaign.repairDebt ? [html`<p class="operations-note"><b>Emergency loan · ${campaign.repairDebt.toLocaleString()} CR due</b> · 20% of Wayfarer earnings withheld. Pay early in Engineering → Upkeep &amp; log.</p>`] : []),
			...ships.map(function (id) { return html`<p class="operations-note" data-ship-order=${id}><b>${carrierName(id)}</b> · ${carrierOrderSummary(campaign, id)}</p>`; }),
			...decisions.map(function (entry) { return html`<p class="operations-note" data-command-plan=${entry.shipId}><b>${carrierName(entry.shipId)} · Commander’s plan</b><br>${entry.message}</p>`; }),
			...(campaign.lastFleetActivity ?? []).map(function (entry) { return html`<p class="operations-note" data-fleet-activity><b>Day ${entry.day} · ${carrierName(entry.shipId)}</b> · ${entry.message}</p>`; }),
			...(ready && !count ? [] : ready ? [html`<ol class="operation-route">
				${live ? ordersLeg('You play', live.operation.contract.title, undefined, true) : ordersLeg('Commander', 'Stays aboard')}
				${crewCount ? ordersLeg('Crew-only', `${crewCount} ${crewCount === 1 ? 'sortie' : 'sorties'}`, 'Objective and extraction checks') : ''}
			${ordersLeg('Shared debrief', `Day ${campaign.day + 1}`, `${count} contract ${count === 1 ? 'result' : 'results'}`)}
			</ol>`] : [
				...issues.filter(function (issue) { return !blocked.some(function (entry) { return entry.issues.includes(issue); }); }).map(function (issue) { return html`<p class="operations-note operation-blocker">${issue}</p>`; }),
				...blocked.map(function (entry) {
					const { contract } = entry.operation;
					return isManual(entry)
						? html`<button class="operation-issue" type="button" @click=${function () { actions.editOperation(contract.id); }}><b>${contract.title} ↗</b><span>${entry.issues.join(' ')}</span></button>`
						: html`<p class="operations-note operation-blocker"><b>${contract.title}</b> · ${entry.issues.join(' ')}</p>`;
				}),
			]),
			...(count ? [html`<div class="operations-total"><span>${count === 1 ? 'Gross pay on success' : 'Gross pay if all succeed'}${extras ? html`<br>Before salvage or damage cover` : ''}</span><strong>${pay.toLocaleString()} <small>CR</small></strong></div>`] : []),
		],
	};
	return [
		{ id: 'operations-heading', label: 'Operations', scrollable: true, items: [html`<header class="operations-hero" style=${`--orbit-color:${planet.color}`}>
			<div class="operations-title"><span class="eyebrow">Fleet / Day ${campaign.day}</span><h2>Operations</h2></div>
			<div class="operations-orbit" aria-hidden="true"><span class="operations-globe"></span><span class="operations-ring"></span></div>
			<div class="operations-location"><span class="operation-kind">${selected.transit ? `In transit · ${selected.transit.remainingDays}d` : 'In orbit'}</span><strong>${planet.name}</strong></div>
		</header>`] },
		manifest,
		orders,
	];
};
