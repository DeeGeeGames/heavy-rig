import { LOCAL_SHIP_FUNDS, localShipFunds, newShipAccount, parseShipAccount, recordShipExpense, recordShipRevenue, type ShipAccount } from './ship-finances';
import { MAX_CREDITS } from './campaign';
import { createWeaponRecord, WEAPONS, type WeaponId } from './arsenal';
import type { Campaign } from './campaign';
import type { PlanetId } from './campaign-types';
import { availableWeapons, getOwnedMech, MAX_INVENTORY, parseHoldings, validShipLineup, workOrderFor, type ShipHoldings } from './company';
import { isCompanyPilotId, isPilotId, SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { isRigId, type RigId } from './rigs';
import { CARRIER_RIG_BERTHS, CARRIER_TRANSPORT_SEATS, TRANSPORTS, transportSeats, type TransportId } from './transports';
import { getJumpRoute, isPlanetId, tripDays } from './universe';

export type CarrierId = 'wayfarer' | `carrier-${number}`;
export interface CarrierTransit { readonly destination: PlanetId; readonly remainingDays: number; readonly fare: number }
export interface Carrier extends ShipHoldings {
	readonly account?: ShipAccount;
	readonly id: CarrierId;
	readonly commanderId: PilotId;
	readonly planetId: PlanetId;
	readonly transit?: CarrierTransit;
	readonly selectedFrame?: RigId;
	readonly preferredLineup?: readonly PilotAssignment[];
}
export const CARRIER_PRICE = 25_000;
export const COMMAND_LEAD_WINS = 3;
export const isCarrierId = function (id: unknown): id is CarrierId {
	return id === 'wayfarer' || typeof id === 'string' && /^carrier-[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id.slice(8)));
};
export const carrierName = function (id: CarrierId): string { return id === 'wayfarer' ? 'HRV Wayfarer' : `Carrier ${id.slice(8).padStart(2, '0')}`; };
const object = function (value: unknown): value is Record<string, unknown> { return !!value && typeof value === 'object' && !Array.isArray(value); };
const integer = function (value: unknown, min: number): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= min; };
export const isCarrierTransit = function (value: unknown): value is CarrierTransit {
	return object(value) && isPlanetId(value['destination']) && integer(value['remainingDays'], 1) && integer(value['fare'], 0);
};
export const isValidTransitRoute = function (origin: PlanetId, transit: CarrierTransit): boolean {
	return origin !== transit.destination && getJumpRoute(origin, transit.destination).fare === transit.fare
		&& transit.remainingDays <= tripDays(origin, transit.destination);
};
const homeManifest = function (campaign: Campaign): Carrier {
	const { fleet, pilots, transports, inventory, workOrders, selectedFrame, planetId, transit, preferredLineup } = campaign;
	return { id: 'wayfarer', commanderId: 'player', planetId, ...(campaign.enhancements ? { enhancements: campaign.enhancements } : {}), fleet, pilots, transports, inventory, workOrders,
		...(fleet.length ? { selectedFrame } : {}), ...(transit ? { transit } : {}), ...(preferredLineup ? { preferredLineup } : {}) };
};
const manifest = function (campaign: Campaign, id: CarrierId): Carrier | undefined {
	return id === 'wayfarer' ? homeManifest(campaign) : campaign.carriers?.find(function (ship) { return ship.id === id; });
};
export const carrierIds = function (campaign: Campaign): readonly CarrierId[] { return ['wayfarer', ...(campaign.carriers ?? []).map(function (ship) { return ship.id; })]; };
export const carrierCommander = function (campaign: Campaign, id: CarrierId): PilotId | undefined { return manifest(campaign, id)?.commanderId; };
export const carrierInTransit = function (campaign: Campaign, id: CarrierId): boolean { return Boolean(manifest(campaign, id)?.transit); };
const defaultLineup = function (ship: Carrier): readonly PilotAssignment[] {
	return Array.from({ length: SQUAD_SIZE }, function (_, index) {
		return index === 0 ? { pilotId: ship.commanderId, frameId: ship.fleet[0]?.frameId ?? null } : { pilotId: null, frameId: null };
	});
};

// A local view keeps the other manifests visible for company-wide identities,
// but ordinary Market, Engineering and Deploy callers see this ship's own stores.
export const carrierCompany = function (campaign: Campaign, id: CarrierId): Campaign | undefined {
	if (id === 'wayfarer') return campaign;
	const ship = manifest(campaign, id);
	if (!ship) return;
	const { preferredLineup: _homeLineup, transit: _homeTransit, enhancements: _homeGear, repairDebt: _homeDebt, launchCredit: _homeCredit, ...shared } = campaign;
	const account = ship.account ?? newShipAccount(campaign.day);
	return { ...shared, ...ship, credits: account.cash, upkeepOwed: account.arrears, [LOCAL_SHIP_FUNDS]: { account, companyRefund: 0 }, selectedFrame: ship.selectedFrame ?? ship.fleet[0]?.frameId ?? 'kestrel', lineup: ship.preferredLineup ?? defaultLineup(ship),
		carriers: [homeManifest(campaign), ...(campaign.carriers ?? [])] };
};

const updatedManifest = function (ship: Carrier, local: Campaign): Carrier {
	const { selectedFrame: _selection, preferredLineup: _preference, ...previous } = ship;
	const { fleet, pilots, transports, inventory, workOrders, preferredLineup } = local;
	const selectedFrame = getOwnedMech(local)?.frameId ?? fleet[0]?.frameId;
	return { ...previous, ...(local.enhancements ? { enhancements: local.enhancements } : {}), fleet, pilots, transports, inventory, workOrders, ...(selectedFrame ? { selectedFrame } : {}),
		...(preferredLineup ? { preferredLineup } : {}) };
};

export const mergeCarrier = function (campaign: Campaign, id: CarrierId, local: Campaign): Campaign {
	if (id === 'wayfarer') return local;
	if (!campaign.carriers?.some(function (ship) { return ship.id === id; })) return campaign;
	const budget = localShipFunds(local);
	if (!budget) return campaign;
	// Shipboard decisions use the shared event transaction and change cash
	// directly. Market and Engineering already post their itemized entries.
	const delta = local.credits - budget.account.cash;
	const account = delta < 0 ? recordShipExpense(budget.account, 'other', -delta) : recordShipRevenue(budget.account, delta);
	return { ...campaign, credits: Math.min(MAX_CREDITS, campaign.credits + budget.companyRefund), operations: local.operations, ...(local.marketSerial ? { marketSerial: local.marketSerial } : {}),
		...(local.pilotWins ? { pilotWins: local.pilotWins } : {}), ...(local.events ? { events: local.events } : {}),
		...(local.relationships ? { relationships: local.relationships } : {}),
		carriers: campaign.carriers.map(function (ship) { return ship.id === id ? { ...updatedManifest(ship, local), account } : ship; }) };
};
export const updateCarrier = function (campaign: Campaign, id: CarrierId, action: (local: Campaign) => Campaign): Campaign {
	const local = carrierCompany(campaign, id);
	if (!local || carrierInTransit(campaign, id)) return campaign;
	const next = action(local);
	return local === next ? campaign : mergeCarrier(campaign, id, next);
};
export type TransferAsset = { kind: 'rig'; id: RigId } | { kind: 'transport'; id: TransportId }
	| { kind: 'pilot'; id: PilotId } | { kind: 'weapon'; id: WeaponId; quantity?: number };

const assigned = function (campaign: Campaign, ship: CarrierId, asset: Exclude<TransferAsset, { kind: 'weapon' }>): boolean {
	return (campaign.operations ?? []).some(function (op) {
		if (op.shipId !== ship) return false;
		return asset.kind === 'transport' ? op.transportIds.includes(asset.id)
			: op.lineup.some(function (seat) { return asset.kind === 'pilot' ? seat.pilotId === asset.id : seat.frameId === asset.id; });
	}) || (ship === 'wayfarer' && Boolean(campaign.active) && (
		asset.kind === 'transport' ? Boolean(campaign.liveTransportIds?.includes(asset.id)) :
			campaign.lineup.some(function (seat) { return asset.kind === 'pilot' ? seat.pilotId === asset.id : seat.frameId === asset.id; })
	));
};

const shipOfPilot = function (campaign: Campaign, pilot: PilotId): CarrierId | undefined {
	return campaign.pilots.includes(pilot) ? 'wayfarer' : campaign.carriers?.find(function (ship) { return ship.pilots.includes(pilot); })?.id;
};
export const commissionIssue = function (campaign: Campaign, pilotId: PilotId): string | undefined {
	if (campaign.events?.pending || campaign.deployed) return 'Finish the current operation or shipboard decision.';
	if (campaign.carriers?.some(function (ship) { return ship.id === 'wayfarer'; })) return 'Commission a carrier from the company fleet view.';
	const shipId = shipOfPilot(campaign, pilotId);
	if (!shipId || pilotId === 'player') return 'Choose a hired field lead.';
	if (carrierCommander(campaign, shipId) === pilotId) return 'This pilot already commands a ship.';
	if (carrierInTransit(campaign, shipId)) return 'The field lead must be at a docked carrier.';
	if ((campaign.leadWins?.[pilotId] ?? 0) < COMMAND_LEAD_WINS) return `Requires ${COMMAND_LEAD_WINS} successful sorties as field lead.`;
	if (assigned(campaign, shipId, { kind: 'pilot', id: pilotId })) return 'Release this pilot from their contract first.';
	if (campaign.credits < CARRIER_PRICE) return 'Insufficient company funds.';
	return undefined;
};
const releaseAssignment = function (lineup: readonly PilotAssignment[], asset: TransferAsset): readonly PilotAssignment[] {
	return lineup.map(function (slot) {
		if (asset.kind === 'pilot' && slot.pilotId === asset.id) return { pilotId: null, frameId: null };
		if (asset.kind === 'rig' && slot.frameId === asset.id) return { ...slot, frameId: null };
		return slot;
	});
};
export const commissionCarrier = function (campaign: Campaign, pilotId: PilotId): Campaign {
	if (commissionIssue(campaign, pilotId)) return campaign;
	const source = shipOfPilot(campaign, pilotId);
	if (!source) return campaign;
	const local = carrierCompany(campaign, source);
	if (!local) return campaign;
	const ships = campaign.carriers ?? [];
	let n = 1;
	while (ships.some(function (ship) { return ship.id === `carrier-${n}`; })) n++;
	const ship: Carrier = { id: `carrier-${n}`, account: newShipAccount(campaign.day), commanderId: pilotId, planetId: local.planetId,
		fleet: [], transports: [], workOrders: [], inventory: createWeaponRecord(function () { return 0; }), pilots: [pilotId] };
	const pilot = { kind: 'pilot', id: pilotId } as const;
	const released = mergeCarrier(campaign, source, { ...local, pilots: local.pilots.filter(function (id) { return id !== pilotId; }),
		lineup: releaseAssignment(local.lineup, pilot), ...(local.preferredLineup ? { preferredLineup: releaseAssignment(local.preferredLineup, pilot) } : {}) });
	return { ...released, credits: campaign.credits - CARRIER_PRICE, carriers: [...(released.carriers ?? []), ship] };
};

export const transferIssue = function (campaign: Campaign, sourceId: CarrierId, destinationId: CarrierId, asset: TransferAsset): string | undefined {
	const source = manifest(campaign, sourceId), dest = manifest(campaign, destinationId);
	if (!source || !dest || sourceId === destinationId) return 'Choose two different carriers.';
	if (source.transit || dest.transit || source.planetId !== dest.planetId) return 'Both carriers must be docked at the same planet.';
	if (campaign.events?.pending || campaign.deployed) return 'Finish the current operation or shipboard decision.';
	if (asset.kind !== 'weapon' && assigned(campaign, sourceId, asset)) return 'This asset is assigned to a contract.';
	if (asset.kind === 'pilot') {
		if (!source.pilots.includes(asset.id)) return 'Pilot unavailable.';
		if (source.commanderId === asset.id) return 'A ship commander must remain aboard their carrier.';
	} else if (asset.kind === 'transport') {
		const hull = source.transports.find(function (craft) { return craft.id === asset.id; });
		if (!hull) return 'Transport unavailable.';
		if (TRANSPORTS[hull.kind].seats + transportSeats(dest.transports) > CARRIER_TRANSPORT_SEATS) return 'Insufficient transport bays.';
	} else if (asset.kind === 'rig') {
		const rig = source.fleet.find(function (hull) { return hull.frameId === asset.id; });
		if (!rig) return 'Rig unavailable.';
		if (workOrderFor(source, asset.id)) return 'Finish or cancel the Engineering order first.';
		if (dest.fleet.length >= CARRIER_RIG_BERTHS) return 'Insufficient rig berths.';
		for (const { id } of WEAPONS) {
			if (dest.inventory[id] + rig.loadout.filter(function (weapon) { return weapon === id; }).length > MAX_INVENTORY) return 'Destination weapons storage is full.';
		}
	} else {
		const quantity = asset.quantity ?? 1;
		if (!Number.isSafeInteger(quantity) || quantity < 1 || availableWeapons(source, asset.id) < quantity) return 'Insufficient unreserved weapons.';
		if (dest.inventory[asset.id] + quantity > MAX_INVENTORY) return 'Destination weapons storage is full.';
	}
	return undefined;
};

const moveAsset = function (source: Campaign, dest: Campaign, asset: TransferAsset): readonly [Campaign, Campaign] {
	if (asset.kind === 'transport') {
		const moved = source.transports.filter(function (hull) { return hull.id === asset.id; });
		return [{ ...source, transports: source.transports.filter(function (hull) { return hull.id !== asset.id; }) }, { ...dest, transports: [...dest.transports, ...moved] }];
	}
	if (asset.kind === 'weapon') {
		const n = asset.quantity ?? 1;
		return [{ ...source, inventory: { ...source.inventory, [asset.id]: source.inventory[asset.id] - n } }, { ...dest, inventory: { ...dest.inventory, [asset.id]: dest.inventory[asset.id] + n } }];
	}
	const released = { ...source, lineup: releaseAssignment(source.lineup, asset),
		...(source.preferredLineup ? { preferredLineup: releaseAssignment(source.preferredLineup, asset) } : {}) };
	if (asset.kind === 'pilot') return [
		{ ...released, pilots: source.pilots.filter(function (id) { return id !== asset.id; }) }, { ...dest, pilots: [...dest.pilots, asset.id] },
	];
	const rig = getOwnedMech(source, asset.id);
	if (!rig) return [source, dest];
	const fleet = source.fleet.filter(function (hull) { return hull.frameId !== rig.frameId; });
	const inventory = { ...source.inventory }, received = { ...dest.inventory };
	for (const weapon of rig.loadout) {
		if (weapon !== null) { inventory[weapon]--; received[weapon]++; }
	}
	return [
		{ ...released, fleet, inventory, selectedFrame: source.selectedFrame === asset.id ? fleet[0]?.frameId ?? 'kestrel' : source.selectedFrame },
		{ ...dest, fleet: [...dest.fleet, rig], inventory: received, selectedFrame: dest.fleet.length ? dest.selectedFrame : asset.id },
	];
};
export const transferAsset = function (campaign: Campaign, sourceId: CarrierId, destinationId: CarrierId, asset: TransferAsset): Campaign {
	if (transferIssue(campaign, sourceId, destinationId, asset)) return campaign;
	const from = carrierCompany(campaign, sourceId), to = carrierCompany(campaign, destinationId);
	if (!from || !to) return campaign;
	const [source, destination] = moveAsset(from, to, asset);
	// Apply the flagship first as its projection is the actual root campaign.
	if (destinationId === 'wayfarer') return mergeCarrier(destination, sourceId, source);
	return mergeCarrier(mergeCarrier(campaign, sourceId, source), destinationId, destination);
};

export const parseCarriers = function (raw: unknown, campaign: Campaign, requireAccounts = false): readonly Carrier[] | undefined {
	if (raw === undefined) return [];
	if (!Array.isArray(raw)) return;
	const carriers: Carrier[] = [];
	const hasAccounts = requireAccounts || raw.some(function (ship: unknown) { return object(ship) && ship['account'] !== undefined; });
	const knownIds = new Set<CarrierId>(['wayfarer']);
	const rigs = new Set(campaign.fleet.map(function (rig) { return rig.frameId; }));
	const pilots = new Set(campaign.pilots);
	const transports = new Set(campaign.transports.map(function (hull) { return hull.id; }));
	for (const ship of raw) {
		if (!object(ship)) return;
		const id = ship['id'], commanderId = ship['commanderId'], planetId = ship['planetId'], transit = ship['transit'];
		const selectedFrame = ship['selectedFrame'], preferredLineup = ship['preferredLineup'];
		if (!isCarrierId(id) || knownIds.has(id) || !isPilotId(commanderId) || !isPlanetId(planetId)
			|| transit !== undefined && (!isCarrierTransit(transit) || !isValidTransitRoute(planetId, transit))) return;
		const account = parseShipAccount(ship['account'], campaign.day);
		const holdings = parseHoldings(ship, campaign.day);
		if (!account || !holdings || holdings.workOrders.some(function (order) { return order.kind === 'repair' && order.payment?.deferred; })) return;
		if (ship['account'] === undefined && (hasAccounts || campaign.committedCrew?.some(function (sortie) { return sortie.shipId === id && sortie.payShipAccount; })
			|| holdings.workOrders.some(function (order) { return order.kind === 'repair' && order.payment?.paidByShip; }))) return;
		if (!holdings.pilots.includes(commanderId) || (campaign.leadWins?.[commanderId] ?? 0) < COMMAND_LEAD_WINS
			|| holdings.fleet.length > CARRIER_RIG_BERTHS || transportSeats(holdings.transports) > CARRIER_TRANSPORT_SEATS
			|| holdings.pilots.some(function (pilot) { return pilots.has(pilot) || !isCompanyPilotId(pilot, campaign); })
			|| holdings.fleet.some(function (rig) { return rigs.has(rig.frameId); }) || holdings.transports.some(function (hull) { return transports.has(hull.id); })
			|| selectedFrame !== undefined && (!isRigId(selectedFrame) || !holdings.fleet.some(function (rig) { return rig.frameId === selectedFrame; }))
			|| preferredLineup !== undefined && !validShipLineup(preferredLineup, holdings)) return;
		knownIds.add(id);
		holdings.pilots.forEach(function (pilot) { pilots.add(pilot); });
		holdings.fleet.forEach(function (rig) { rigs.add(rig.frameId); });
		holdings.transports.forEach(function (hull) { transports.add(hull.id); });
		carriers.push({ ...holdings, id, account, commanderId, planetId, ...(transit ? { transit } : {}), ...(selectedFrame ? { selectedFrame } : {}), ...(preferredLineup ? { preferredLineup } : {}) });
	}
	return rigs.size ? carriers : undefined;
};
