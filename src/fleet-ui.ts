import { html } from 'lit-html';
import { WEAPONS } from './arsenal';
import type { Campaign } from './campaign';
import { CARRIER_PRICE, COMMAND_LEAD_WINS, carrierCommander, carrierCompany, carrierIds, carrierInTransit, carrierName, commissionIssue, transferIssue, type CarrierId, type TransferAsset } from './carriers';
import { availableWeapons } from './company';
import type { ChoicePicker } from './choice-picker';
import { getPilot, type PilotId } from './pilots';
import { rigName } from './rigs';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, transportName, transportSeats } from './transports';
import { getPlanet } from './universe';
import { textItems, type WorkspacePane } from './workspace';

export interface FleetActions {
	shipId: CarrierId;
	picker: ChoicePicker;
	selectCarrier: (id: CarrierId) => void;
	commissionCarrier: (id: PilotId) => void;
	transferAsset: (source: CarrierId, destination: CarrierId, asset: TransferAsset) => void;
}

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
	const transfer = destination ? [
		html`<h3>Transfer from ${carrierName(actions.shipId)}</h3>`,
		actions.picker.field('fleet-transfer-destination', 'Destination', destination, others.map(function (id) {
			const planet = carrierCompany(company, id)?.planetId;
			return { value: id, label: carrierName(id), detail: planet ? getPlanet(planet).name : '' };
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
				<span><b>${carrierName(id)}</b><small>${getPilot(commander).callsign} · ${carrierInTransit(company, id) ? 'In transit' : getPlanet(manifest.planetId).name}</small></span>
				<small>${manifest.fleet.length}/${CARRIER_RIG_BERTHS} rig berths · ${transportSeats(manifest.transports)}/${CARRIER_TRANSPORT_SEATS} transport seats</small></button>`];
		}),
		html`<h3>Commission a carrier</h3>`,
		...textItems(`${CARRIER_PRICE.toLocaleString()} CR · Promote a pilot with ${COMMAND_LEAD_WINS} successful sorties as field lead to command the new ship.`),
		...candidates.map(function ({ pilot: id, ship }) {
			const issue = commissionIssue(company, id);
			return html`<button class="equipment-choice" data-commission-pilot=${id} ?disabled=${Boolean(issue)} @click=${function () { actions.commissionCarrier(id); }}>
				<span><b>${getPilot(id).callsign}</b><small>${carrierName(ship)} · ${company.leadWins?.[id] ?? 0} successful sorties led · Leadership ${getPilot(id).leadership}/5</small></span><small>${issue ?? 'Promote & commission →'}</small></button>`;
		}),
		...(!candidates.length ? textItems('Hire a pilot and assign them as field lead in Deploy.') : []),
		...transfer,
	] };
};
