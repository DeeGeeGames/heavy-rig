import type { Campaign } from './campaign';
import type { Contract, FactionId, PlanetId } from './campaign-types';
import { isCarrierId, type CarrierId } from './carriers';
import { offensives } from './fronts';
import { getJumpRoute, isPlanetId, tripDays } from './universe';

export type Priority = 'earn' | 'train' | 'patrol' | 'contain' | FactionId;
type Directive = { kind: 'patrol'; anchor: PlanetId } | { kind: Exclude<Priority, 'patrol'> };
export type Directives = Partial<Record<CarrierId, Directive>>;
export const PATROL_RANGE = 25;

const record = function (value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
};

export const parseDirectives = function (raw: unknown, campaign: Campaign): Directives | undefined {
	if (!record(raw)) return;
	const directives: Directives = {};
	for (const [id, order] of Object.entries(raw)) {
		if (!isCarrierId(id) || !campaign.carriers?.some(function (ship) { return ship.id === id; }) || !order || typeof order !== 'object' || !('kind' in order)) return;
		const { kind } = order;
		if (kind === 'patrol' && 'anchor' in order && isPlanetId(order.anchor)) directives[id] = { kind, anchor: order.anchor };
		else if (kind === 'train' || kind === 'earn' || kind === 'freeholds' || kind === 'combine' || kind === 'accord' || kind === 'contain') directives[id] = { kind };
		else return;
	}
	return directives;
};

export const setPriority = function (campaign: Campaign, id: CarrierId, kind: Priority): Campaign {
	const ship = campaign.carriers?.find(function (carrier) { return carrier.id === id; });
	if (!ship || ship.transit || campaign.active || campaign.events?.pending) return campaign;
	const order: Directive = kind === 'patrol' ? { kind, anchor: ship.planetId } : { kind };
	return { ...campaign, directives: { ...campaign.directives, [id]: order } };
};

export const permitsAssignment = function (order: Directive | undefined, job: Contract): boolean {
	if (!order || order.kind === 'earn' || order.kind === 'train') return true;
	if (order.kind === 'patrol') return getJumpRoute(order.anchor, job.planetId).distanceLy <= PATROL_RANGE;
	if (order.kind === 'contain') return job.id.startsWith('brood:');
	return job.employer === order.kind;
};

// A supporting ship can divert to a more urgent front when there is time to
// reach the target, finish the sortie and return before the assault.
export const frontDeadline = function (campaign: Campaign, shipId: CarrierId, origin: PlanetId, destination: PlanetId) {
	const priority = campaign.directives?.[shipId]?.kind;
	if (!priority || priority === 'train' || priority === 'earn' || priority === 'contain') return Infinity;
	const arrival = campaign.day + tripDays(origin, destination) + 1;
	return offensives(campaign).find(function (order) {
		if (arrival > order.deadline) return false;
		if (priority === 'patrol') return order.planetId === destination;
		return order.planetId === destination && (order.attacker === priority || order.defender === priority)
			|| order.source === destination && order.defender === priority;
	})?.deadline ?? Infinity;
};
