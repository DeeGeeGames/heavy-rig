import { storyOffers } from './contract-chains';
import { containmentOffer } from './infestation';
import { charterOffers } from './charter';
import { ensureContractBoard, getContracts, getPlannedOperation, postingBlocker, reservedForWayfarer, reviewOperations, stageOperation, type Campaign } from './campaign';
import { carrierCompany, carrierIds, carrierName, isCarrierId, type CarrierId, type CarrierTransit } from './carriers';
import { recordShipExpense, shipAccount, withShipAccount } from './ship-finances';
import { contractPolicyIssue } from './fleet-policy';
import type { PlanetId } from './campaign-types';
import { MAX_DAY } from './company';
import { getJumpRoute, getPlanet, isPlanetId, tripDays } from './universe';

export type FleetOrder = { readonly kind: 'hold' } | { readonly kind: 'travel'; readonly destination: PlanetId; readonly postingId?: string; readonly postingTitle?: string; readonly reserve?: true };
export const RESERVATION_PREP_DAYS = 3;
export interface FleetActivity {
	readonly shipId: CarrierId;
	readonly day: number;
	readonly kind: 'hold' | 'transit' | 'arrival' | 'missed' | 'staged';
	readonly message: string;
}
type FleetOrders = Partial<Record<CarrierId, FleetOrder>>;
export const getFleetOrder = function (campaign: Campaign, shipId: CarrierId): FleetOrder | undefined {
	return campaign.fleetOrders?.[shipId];
};

const namedPosting = function (campaign: Campaign, id: CarrierId, destination: PlanetId, postingId: string) {
	return getContracts(campaign, destination).find(function (posting) { return posting.id === postingId; })
		?? (id === 'wayfarer' ? charterOffers(campaign, destination).find(function (posting) { return posting.id === postingId; }) : undefined)
		?? (id === 'wayfarer' ? storyOffers(campaign).find(function (offer) { return offer.contract.id === postingId && offer.contract.planetId === destination; })?.contract : undefined);
};
export const fleetOrderIssue = function (campaign: Campaign, id: CarrierId, order: FleetOrder | undefined): string | undefined {
	const ship = carrierCompany(campaign, id);
	if (!ship) return 'Carrier unavailable.';
	if (campaign.active || campaign.deployed || campaign.events?.pending) return 'Finish the active contract or shipboard decision first.';
	if (ship.transit) return 'This carrier is already in transit.';
	if (!order) return undefined;
	if (!isOrder(order)) return 'Invalid fleet order.';
	if (campaign.operations?.some(function (op) { return op.shipId === id; })) return 'Remove this carrier’s staged contracts first.';
	if (order.kind === 'hold') return undefined;
	if (order.destination === ship.planetId) return 'The carrier is already at this planet.';
	if (campaign.day + tripDays(ship.planetId, order.destination) > MAX_DAY) return 'This trip exceeds the campaign calendar.';
	if (order.postingId) {
		const posting = namedPosting(campaign, id, order.destination, order.postingId);
		if (!posting) return 'The named posting is unavailable.';
		if (reservedForWayfarer(campaign, id, posting.id)) return 'Reserved for the Wayfarer.';
		if (order.reserve) {
			if (carrierIds(campaign).some(function (other) {
				const target = getFleetOrder(campaign, other);
				return other !== id && target?.kind === 'travel' && target.postingId === posting.id;
			})) return 'Another carrier is already travelling to this posting.';
			if (id !== 'wayfarer' || !posting.postedUnder) return 'Only the Wayfarer can reserve regular postings.';
			if (campaign.signed) return 'Resolve the signed contract before reserving another.';
			if (getPlannedOperation(campaign, posting.id)) return 'A squad is already staged for this posting.';
			if (campaign.day + tripDays(ship.planetId, order.destination) + RESERVATION_PREP_DAYS > MAX_DAY) return 'The preparation window exceeds the campaign calendar.';
			const blocked = postingBlocker(campaign, id, posting);
			if (blocked) return blocked.reason;
		} else {
			const policy = contractPolicyIssue(campaign, id, posting);
			if (policy) return policy;
		}
	}
	if (ship.credits < getJumpRoute(ship.planetId, order.destination).fare) return `${carrierName(id)} has insufficient funds for the route fare.`;
	return undefined;
};

const writeOrder = function (campaign: Campaign, id: CarrierId, order: FleetOrder | undefined): Campaign {
	const orders = { ...campaign.fleetOrders };
	if (order) orders[id] = order;
	else delete orders[id];
	if (Object.keys(orders).length) return { ...campaign, fleetOrders: orders };
	const { fleetOrders: _removed, ...remaining } = campaign;
	return remaining;
};
export const setFleetOrder = function (campaign: Campaign, id: CarrierId, order: FleetOrder | undefined): Campaign {
	if (fleetOrderIssue(campaign, id, order)) return campaign;
	const previous = getFleetOrder(campaign, id);
	if (previous === order || previous?.kind === 'hold' && order?.kind === 'hold' || previous?.kind === 'travel' && order?.kind === 'travel'
		&& previous.destination === order.destination && previous.postingId === order.postingId && previous.reserve === order.reserve) return campaign;
	if (order?.kind !== 'travel') return writeOrder(campaign, id, order);
	// Track the advertised work throughout transit, even on an unnamed trip.
	// A reservation binds the posting only when the fare is paid.
	const stocked = ensureContractBoard(campaign, order.destination);
	if (!order.postingId) return writeOrder(stocked, id, order);
	const posting = namedPosting(stocked, id, order.destination, order.postingId);
	return posting ? writeOrder(stocked, id, { ...order, postingTitle: posting.title }) : campaign;
};

const departures = function (campaign: Campaign) {
	return carrierIds(campaign).flatMap(function (id) {
		const order = getFleetOrder(campaign, id), ship = carrierCompany(campaign, id);
		if (!ship || ship.transit || order?.kind !== 'travel' || ship.planetId === order.destination) return [];
		const { destination } = order, { fare } = getJumpRoute(ship.planetId, destination);
		return [{ id, transit: { destination, fare, remainingDays: tripDays(ship.planetId, destination) } }];
	});
};
export const fleetDepartureIssue = function (campaign: Campaign): string | undefined {
	const due = departures(campaign);
	if (due.some(function (flight) { return flight.transit.remainingDays < 1 || campaign.day + flight.transit.remainingDays > MAX_DAY; })) return 'A route is outside the campaign calendar.';
	for (const { id, transit } of due) {
		const order = getFleetOrder(campaign, id);
		if (order?.kind === 'travel' && order.reserve) {
			const issue = fleetOrderIssue(campaign, id, order);
			if (issue) return issue;
		}
		const cash = shipAccount(campaign, id)?.cash ?? campaign.credits;
		if (transit.fare > cash) return `${carrierName(id)} needs ${transit.fare.toLocaleString()} CR for departure and has ${cash.toLocaleString()} CR.`;
	}
	return undefined;
};
const move = function (campaign: Campaign, id: CarrierId, planetId: PlanetId, transit?: CarrierTransit): Campaign {
	if (id === 'wayfarer') {
		const { transit: _old, ...other } = campaign;
		return { ...other, planetId, ...(transit ? { transit } : {}) };
	}
	if (!campaign.carriers) return campaign;
	return { ...campaign, carriers: campaign.carriers.map(function (ship) {
		if (ship.id !== id) return ship;
		const { transit: _old, ...other } = ship;
		return { ...other, planetId, ...(transit ? { transit } : {}) };
	}) };
};
// Every new fare is debited before starting the day. A committed live day
// serializes its paid transit legs, so relaunching cannot charge them again.
export const prepareFleetDepartures = function (campaign: Campaign): Campaign {
	if (campaign.active || campaign.deployed || campaign.events?.pending || fleetDepartureIssue(campaign)) return campaign;
	return departures(campaign).reduce(function (next, flight) {
		const local = carrierCompany(next, flight.id);
		if (!local) return next;
		const account = shipAccount(next, flight.id);
		const paid = account ? withShipAccount(next, flight.id, recordShipExpense(account, 'travel', flight.transit.fare))
			: { ...next, credits: next.credits - flight.transit.fare };
		const departed = move(paid, flight.id, local.planetId, flight.transit);
		const order = getFleetOrder(next, flight.id);
		if (order?.kind !== 'travel' || !order.reserve || !order.postingId) return departed;
		const contract = namedPosting(next, flight.id, order.destination, order.postingId);
		if (!contract) return next;
		const reservedUntil = next.day + flight.transit.remainingDays + RESERVATION_PREP_DAYS;
		return { ...departed, signed: { contract, reservedFrom: local.planetId, reservedUntil } };
	}, campaign);
};

export const progressFleetTravel = function (before: Campaign, advanced: Campaign): Campaign {
	if (advanced.day !== before.day + 1 || advanced.lastFleetActivity?.some(function (activity) { return activity.day === advanced.day; })) return advanced;
	let next = advanced;
	const reports: FleetActivity[] = [];
	const report = function (shipId: CarrierId, kind: FleetActivity['kind'], message: string) { reports.push({ shipId, day: advanced.day, kind, message }); };
	for (const id of carrierIds(advanced)) {
		const ship = carrierCompany(next, id);
		if (!ship) continue;
		const order = getFleetOrder(next, id), leg = ship.transit;
		// A carrier can reach its target while the Wayfarer is preparing a
		// previously signed sortie. Keep its named order until that day settles.
		const waiting = !leg && order?.kind === 'travel' && order.postingId && order.destination === ship.planetId;
		if (!leg && (!waiting || next.active)) {
			if (order?.kind === 'hold') report(id, 'hold', `Holding at ${getPlanet(ship.planetId).name}.`);
			continue;
		}
		const destination = leg?.destination ?? ship.planetId;
		const planet = getPlanet(destination).name;
		if (leg && leg.remainingDays > 1) {
			const remainingDays = leg.remainingDays - 1;
			next = move(next, id, ship.planetId, { ...leg, remainingDays });
			report(id, 'transit', `En route to ${planet} · ${remainingDays} ${remainingDays === 1 ? 'day' : 'days'} remaining.`);
			continue;
		}
		if (leg) next = move(next, id, destination);
		const postingId = order?.kind === 'travel' ? order.postingId : undefined;
		if (postingId && next.active) {
			report(id, 'arrival', `Arrived at ${planet}. Awaiting the signed sortie’s return to claim the ordered posting.`);
			continue;
		}
		next = writeOrder(next, id, undefined);
		if (!postingId) { report(id, 'arrival', `Arrived at ${planet}. Awaiting orders.`); continue; }
		const reserved = order?.kind === 'travel' && order.reserve;
		if (reserved && (next.signed?.contract.id !== postingId || next.signed.withdrawn)) {
			report(id, 'missed', `Arrived at ${planet}. The employer withdrew the booking. Review cancellation terms.`);
			continue;
		}
		const replacement = postingId.startsWith('brood:') ? containmentOffer(next, destination) : undefined;
		const contract = replacement ?? namedPosting(next, id, destination, postingId);
		if (contract) {
			const staged = stageOperation(next, contract.id, id);
			if (staged !== next && (!reserved || !reviewOperations(staged).issues.length)) {
				next = staged;
				const change = contract.id === postingId ? '' : ' Colony strength changed en route. Review the new terms before committing.';
				report(id, 'staged', `Arrived at ${planet}. Staged “${contract.title}”.${change}`);
				continue;
			}
		}
		if (reserved) {
			report(id, 'arrival', `Arrived at ${planet}. Prepare a squad for your reservation by day ${next.signed?.reservedUntil}.`);
			continue;
		}
		next = writeOrder(next, id, { kind: 'hold' });
		const target = order?.kind === 'travel' && order.postingTitle ? `“${order.postingTitle}”` : 'The ordered posting';
		const reason = contract && contractPolicyIssue(next, id, contract);
		report(id, 'missed', `Arrived at ${planet}. ${target} is unavailable. ${reason ? reason + ' ' : ''}Holding for instructions.`);
	}
	if (reports.length) return { ...next, lastFleetActivity: reports };
	if (!next.lastFleetActivity) return next;
	const { lastFleetActivity: _old, ...withoutReport } = next;
	return withoutReport;
};

const object = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
const isOrder = function (order: unknown): order is FleetOrder {
	return object(order) && (order['kind'] === 'hold' && order['reserve'] === undefined || order['kind'] === 'travel' && isPlanetId(order['destination'])
		&& (order['reserve'] === undefined || order['reserve'] === true && order['postingId'] !== undefined)
		&& (order['postingId'] === undefined || typeof order['postingId'] === 'string' && order['postingId'].length > 0 && order['postingId'].length <= 256)
		&& (order['postingTitle'] === undefined || order['postingId'] !== undefined && typeof order['postingTitle'] === 'string' && order['postingTitle'].length > 0 && order['postingTitle'].length <= 256));
};
export const parseFleetOrders = function (raw: unknown, campaign: Campaign): FleetOrders | undefined {
	if (raw === undefined) return {};
	if (!object(raw)) return;
	const orders: FleetOrders = {};
	for (const [id, order] of Object.entries(raw)) {
		if (!isCarrierId(id) || !isOrder(order)) return;
		const local = carrierCompany(campaign, id);
		if (!local || local.transit && (order.kind !== 'travel' || local.transit.destination !== order.destination)
			|| order.kind === 'travel' && order.destination === local.planetId && (!campaign.active || !order.postingId || id === 'wayfarer')) return;
		if (order.kind === 'travel' && order.reserve) {
			if (id !== 'wayfarer' || !local.transit && campaign.signed) return;
			if (local.transit && (campaign.signed?.contract.id !== order.postingId || campaign.signed?.contract.planetId !== order.destination
				|| campaign.signed.reservedFrom !== local.planetId || campaign.signed.reservedUntil !== campaign.day + local.transit.remainingDays + RESERVATION_PREP_DAYS)) return;
		}
		orders[id] = order;
	}
	return orders;
};
const isActivity = function (value: unknown): value is FleetActivity {
	return object(value) && isCarrierId(value['shipId']) && typeof value['message'] === 'string' && value['message'].length > 0 && value['message'].length <= 1000
		&& typeof value['day'] === 'number' && Number.isSafeInteger(value['day']) && value['day'] >= 1
		&& ['hold', 'transit', 'arrival', 'missed', 'staged'].some(function (kind) { return kind === value['kind']; });
};
export const parseFleetActivity = function (raw: unknown, campaign: Campaign): readonly FleetActivity[] | undefined {
	if (raw === undefined) return [];
	if (!Array.isArray(raw) || !raw.every(isActivity)) return;
	const ids = new Set(carrierIds(campaign));
	if (new Set(raw.map(function (a) { return a.shipId; })).size !== raw.length || raw.some(function (a) { return !ids.has(a.shipId) || a.day > campaign.day || a.day !== raw[0]?.day; })) return;
	return raw;
};
