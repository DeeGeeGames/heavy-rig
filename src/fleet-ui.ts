import { html } from 'lit-html';
import { WEAPONS } from './arsenal';
import { infestationSites } from './infestation';
import { PATROL_RANGE, type Priority } from './command-priority';
import type { Campaign } from './campaign';
import type { FactionId } from './campaign-types';
import type { PolicyAxis } from './fleet-policy';
import { shipAccount, type PayoutPolicy } from './ship-finances';
import { fleetOrderIssue, getFleetOrder, type FleetOrder } from './fleet-orders';
import { CARRIER_PRICE, COMMAND_LEAD_WINS, carrierCommander, carrierCompany, carrierIds, carrierInTransit, carrierName, commissionIssue, transferIssue, type CarrierId, type TransferAsset } from './carriers';
import { availableWeapons } from './company';
import type { ChoicePicker } from './choice-picker';
import { getPilot, type PilotId } from './pilots';
import { rigName } from './rigs';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, transportName, transportSeats } from './transports';
import { getJumpRoute, getPlanet, tripDays } from './universe';
import { inspectWorkspacePane, selectWorkspacePane, textItems, type WorkspacePane } from './workspace';

export interface FleetActions {
	shipId: CarrierId;
	picker: ChoicePicker;
	setPriority: (id: CarrierId, kind: Priority) => void;
	selectCarrier: (id: CarrierId) => void;
	orderShip: (id: CarrierId, order: FleetOrder | undefined) => void;
	commissionCarrier: (id: PilotId) => void;
	transferFunds: (id: CarrierId, direction: 'grant' | 'withdraw', amount: number) => void;
	setPayoutPolicy: (id: CarrierId, policy: PayoutPolicy) => void;
	setFactionRule: (scope: 'company' | CarrierId, axis: PolicyAxis, faction: FactionId, value: boolean | undefined) => void;
	transferAsset: (source: CarrierId, destination: CarrierId, asset: TransferAsset) => void;
}

export const carrierOrderSummary = function (company: Campaign, id: CarrierId): string {
	const local = carrierCompany(company, id);
	if (!local) return '';
	const { transit } = local;
	const order = getFleetOrder(company, id);
	const target = order?.kind === 'travel' && order.postingId ? ` for ${order.postingTitle ?? 'requested posting'}` : '';
	if (transit) return `En route to ${getPlanet(transit.destination).name}${target} · arrives day ${company.day + transit.remainingDays} · ${transit.remainingDays} ${transit.remainingDays === 1 ? 'day' : 'days'} remaining · ${transit.fare.toLocaleString()} CR paid`;
	if (order?.kind === 'travel') {
		if (local.planetId === order.destination && order.postingId) return `In orbit. Awaiting the signed sortie’s return${target}.`;
		const { fare } = getJumpRoute(local.planetId, order.destination);
		const days = tripDays(local.planetId, order.destination);
		return `Travel queued to ${getPlanet(order.destination).name}${target} · ${days} ${days === 1 ? 'day' : 'days'} · ${fare.toLocaleString()} CR due at departure`;
	}
	const jobs = company.operations?.filter(function (op) { return op.shipId === id; }).length ?? 0;
	return order?.kind === 'hold' ? `Hold at ${getPlanet(local.planetId).name}` : jobs ? `${jobs} ${jobs === 1 ? 'sortie' : 'sorties'} staged` : id === 'wayfarer' ? 'Awaiting orders' : 'Commander chooses orders';
};

const transferTargets = new WeakMap<HTMLElement, CarrierId>();
const transferInventory = function (company: Campaign, local: Campaign, actions: FleetActions, destination: CarrierId) {
	const row = function (asset: TransferAsset, name: string, description: string) {
		const issue = transferIssue(company, actions.shipId, destination, asset);
		return html`<button type="button" class="equipment-choice" data-transfer-kind=${asset.kind} data-transfer-id=${asset.id} ?disabled=${Boolean(issue)}
			@click=${function () { actions.transferAsset(actions.shipId, destination, asset); }}>
			<span><b>${name}</b><small>${description}</small></span><small>${issue ?? 'Transfer →'}</small></button>`;
	};
	const spares = WEAPONS.flatMap(function (weapon) {
		const free = availableWeapons(local, weapon.id);
		return free > 0 ? [row({ kind: 'weapon', id: weapon.id }, weapon.name, `${free} spare · transfer one`)] : [];
	});
	return [
		...local.fleet.map(function (rig) { return row({ kind: 'rig', id: rig.frameId }, rigName(rig.frameId), `${Math.ceil(rig.integrity)}% integrity · fitted equipment included`); }),
		...local.pilots.map(function (id) { return row({ kind: 'pilot', id }, getPilot(id).callsign, getPilot(id).name); }),
		...local.transports.map(function (hull) { return row({ kind: 'transport', id: hull.id }, transportName(hull), 'Embarked transport'); }),
		...spares,
	];
};

export const fleetPane = function (root: HTMLElement, company: Campaign, actions: FleetActions, refresh: () => void): WorkspacePane {
	const carriers = carrierIds(company);
	const local = carrierCompany(company, actions.shipId) ?? company;
	const others = carriers.filter(function (id) { return id !== actions.shipId; });
	const selected = transferTargets.get(root);
	const destination = others.find(function (id) { return id === selected; }) ?? others[0];
	const currentOrder = getFleetOrder(company, actions.shipId);
	const holdIssue = fleetOrderIssue(company, actions.shipId, { kind: 'hold' });
	const releaseIssue = fleetOrderIssue(company, actions.shipId, undefined);
	const releaseLabel = actions.shipId !== 'wayfarer' ? 'RESUME COMMANDER CONTROL' : currentOrder?.kind === 'hold' ? 'CLEAR HOLD' : 'CANCEL TRAVEL ORDER';
	const report = function (id: string, label: string) {
		return html`<button type="button" class="secondary" data-fleet-view=${id} @click=${function (event: Event) { inspectWorkspacePane(root, id, event.currentTarget); }}>${label} →</button>`;
	};
	const directive = company.directives?.[actions.shipId];
	const anchor = directive?.kind === 'patrol' ? directive.anchor : local.planetId;
	const priorities = [
		...(infestationSites(company).length || directive?.kind === 'contain' ? [{ value: 'contain', label: 'Contain the brood', detail: 'Hunt matriarchs on infested worlds. Hold when no suitable hunt remains.' } as const] : []),
		{ value: 'earn', label: 'Earn credits', detail: 'Maximize expected income on the local board.' },
		{ value: 'train', label: 'Train field leads', detail: 'Give the least experienced leader the safest job. Require at least 55% success.' },
		{ value: 'patrol', label: 'Patrol ' + getPlanet(anchor).name, detail: `Stay within ${PATROL_RANGE} LY of the patrol center and respond to nearby offensives.` },
		{ value: 'freeholds', label: 'Back the Freeholds', detail: 'Freeholds contracts only. Prioritize fronts within reach.' },
		{ value: 'combine', label: 'Back the Combine', detail: 'Combine contracts only. Prioritize fronts within reach.' },
		{ value: 'accord', label: 'Back the Accord', detail: 'Accord contracts only. Prioritize fronts within reach.' },
	] as const;
	const transfer = destination ? [
		html`<h3>Transfer from ${carrierName(actions.shipId)}</h3>`,
		actions.picker.field('fleet-transfer-destination', 'Destination', destination, others.map(function (id) {
			const ship = carrierCompany(company, id);
			const detail = ship?.transit ? `En route to ${getPlanet(ship.transit.destination).name}` : ship ? getPlanet(ship.planetId).name : '';
			return { value: id, label: carrierName(id), detail };
		}), function (id) { transferTargets.set(root, id); refresh(); }),
		...transferInventory(company, local, actions, destination),
	] : [];
	const candidates = carriers.flatMap(function (id) {
		const commander = carrierCommander(company, id);
		const aboard = carrierCompany(company, id);
		return (aboard?.pilots ?? []).filter(function (pilot) { return pilot !== commander; }).map(function (pilot) { return { pilot, ship: id }; });
	});
	return { id: 'fleet', label: 'Fleet command', scrollable: true, items: [
		...carriers.flatMap(function (id) {
			const manifest = carrierCompany(company, id);
			const commander = carrierCommander(company, id);
			if (!manifest || !commander) return [];
			return [html`<button class="equipment-choice" data-select-carrier=${id} aria-pressed=${id === actions.shipId} @click=${function () { actions.selectCarrier(id); }}>
				<span><b>${carrierName(id)}</b><small>${getPilot(commander).callsign} · ${carrierInTransit(company, id) ? carrierOrderSummary(company, id) : getPlanet(manifest.planetId).name + ' · ' + carrierOrderSummary(company, id)}</small></span>
				<small>${id !== 'wayfarer' ? `${(shipAccount(company, id)?.cash ?? 0).toLocaleString()} CR · ` : ''}${manifest.fleet.length}/${CARRIER_RIG_BERTHS} rig berths · ${transportSeats(manifest.transports)}/${CARRIER_TRANSPORT_SEATS} transport seats</small></button>`];
		}),
		...(actions.shipId === 'wayfarer' ? [] : [
			actions.picker.field<Priority>('fleet-priority', 'Commander priority', directive?.kind ?? 'earn', priorities, function (value) {
				actions.setPriority(actions.shipId, value);
			}, 'Standing assignment', Boolean(local.transit || company.active)),
			...textItems('Direct orders take precedence. Commanders follow faction rules and pay expenses from ship funds.'),
		]),
		html`<div class="fleet-order-actions"><button class="secondary" data-fleet-hold ?disabled=${currentOrder?.kind === 'hold' || Boolean(holdIssue)}
			title=${holdIssue ?? ''} @click=${function () { actions.orderShip(actions.shipId, { kind: 'hold' }); }}>HOLD POSITION</button>
			${currentOrder && !local.transit ? html`<button class="secondary" data-clear-order ?disabled=${Boolean(releaseIssue)} @click=${function () { actions.orderShip(actions.shipId, undefined); }}>${releaseLabel}</button>` : ''}</div>`,
		...(currentOrder && !local.transit && actions.shipId !== 'wayfarer' ? textItems('Resuming commander control clears this order. The commander may choose contracts and travel.') : []),
		html`<div class="fleet-order-actions">${actions.shipId === 'wayfarer' ? '' : report('ship-finance', `${carrierName(actions.shipId)} finances`)}
			${report('ship-rules', `${carrierName(actions.shipId)} faction rules`)}${report('company-rules', 'Company faction rules')}${company.commandDecisions?.length ? report('fleet-log', 'Commander log') : ''}</div>`,
		html`<h3>Commission a carrier</h3>`,
		...textItems(`${CARRIER_PRICE.toLocaleString()} CR · Promote a pilot with ${COMMAND_LEAD_WINS} successful sorties as field lead to command the new ship.`),
		...candidates.map(function ({ pilot: id, ship }) {
			const issue = commissionIssue(company, id);
			return html`<button class="equipment-choice" data-commission-pilot=${id} ?disabled=${Boolean(issue)} @click=${function () { actions.commissionCarrier(id); }}>
				<span><b>${getPilot(id).callsign}</b><small>${carrierName(ship)} · ${company.leadWins?.[id] ?? 0} successful sorties led · Leadership ${getPilot(id).leadership}/5</small></span><small>${issue ?? 'Promote & commission →'}</small></button>`;
		}),
		...(!candidates.length ? textItems('Hire a pilot and assign them as field lead in Pilots → Squad.') : []),
		...transfer,
	] };
};

export const commanderLogPane = function (root: HTMLElement, company: Campaign): WorkspacePane {
	const entries = [...(company.commandDecisions ?? [])].sort(function (a, b) { return b.day - a.day; });
	return { id: 'fleet-log', label: 'Commander log', scrollable: true,
		items: entries.map(function (entry) { return html`<article class="workspace-copy" data-command-report=${entry.shipId}>
			<h3>Day ${entry.day} · ${carrierName(entry.shipId)}</h3><p>${entry.message}</p></article>`; }),
		actions: html`<button class="secondary" @click=${function () { selectWorkspacePane(root, 'fleet'); }}>← FLEET COMMAND</button>` };
};
