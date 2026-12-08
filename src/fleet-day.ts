import { commitOperations, reviewOperations, type Campaign } from './campaign';
import { advanceCalendarDay } from './company';
import { carrierCompany, carrierIds, carrierInTransit, isCarrierId } from './carriers';
import { planAutonomousDay, type CommandDecision } from './autonomous-command';
import { tripDays } from './universe';
import { fleetDepartureIssue, getFleetOrder, prepareFleetDepartures } from './fleet-orders';

const commandLogDays = 7;
const fleetDayPlan = function (campaign: Campaign) {
	const idle = !campaign.carriers?.length || campaign.active || campaign.deployed || campaign.events?.pending;
	const { campaign: projected, decisions } = idle ? { campaign, decisions: [] } : planAutonomousDay(campaign);
	const review = reviewOperations(projected);
	const departure = fleetDepartureIssue(projected);
	return { ...review, projected, decisions, issues: departure ? [...review.issues, departure] : review.issues };
};
const cachedPlans = new WeakMap<Campaign, ReturnType<typeof fleetDayPlan>>();
export const reviewFleetDay = function (campaign: Campaign) {
	const cached = cachedPlans.get(campaign);
	if (cached) return cached;
	const plan = fleetDayPlan(campaign);
	cachedPlans.set(campaign, plan);
	return plan;
};

export const canAdvanceFleet = function (campaign: Campaign): boolean {
	return !campaign.active && !campaign.deployed && !campaign.events?.pending && (Boolean(campaign.carriers?.length)
		|| carrierIds(campaign).some(function (id) { return carrierInTransit(campaign, id) || getFleetOrder(campaign, id)?.kind === 'travel'; }));
};

export const canCommitFleetDay = function (campaign: Campaign): boolean {
	return !campaign.active && !campaign.deployed && !reviewFleetDay(campaign).issues.length && (
		Boolean(campaign.carriers?.length || campaign.operations?.length) || carrierIds(campaign).some(function (id) { return carrierInTransit(campaign, id) || getFleetOrder(campaign, id) !== undefined; })
	);
};

// The departures and contract agreements are one transaction. A live job keeps
// the paid departures in its save until the shared day's settlement.
export const commitFleetDay = function (campaign: Campaign): Campaign {
	const plan = reviewFleetDay(campaign);
	if (campaign.active || campaign.deployed || plan.issues.length) return campaign;
	const history = campaign.commandDecisions?.filter(function (entry) { return entry.day > campaign.day + 1 - commandLogDays; }) ?? [];
	const ordered = plan.decisions.length ? { ...plan.projected, commandDecisions: [...history, ...plan.decisions] } : plan.projected;
	const prepared = prepareFleetDepartures(ordered);
	if (!prepared.operations?.length) return advanceCalendarDay(prepared);
	const committed = commitOperations(prepared);
	return committed === prepared ? campaign : committed;
};

export const fleetAdvanceLimit = function (campaign: Campaign): number {
	const arrivals = carrierIds(campaign).flatMap(function (id) {
		const local = carrierCompany(campaign, id), order = getFleetOrder(campaign, id);
		if (local?.transit) return [local.transit.remainingDays];
		return local && order?.kind === 'travel' ? [tripDays(local.planetId, order.destination)] : [];
	});
	return arrivals.length ? Math.min(...arrivals) : 7;
};

export const advanceFleetDays = function (campaign: Campaign, days?: number, pauseBeforeNextDay?: (next: Campaign) => boolean): Campaign {
	if (days !== undefined && (!Number.isSafeInteger(days) || days < 1)) return campaign;
	// Legacy signed contracts may still need an Engineering wait before launch.
	if (campaign.active && !campaign.deployed && !campaign.committedCrew) return days === undefined ? campaign : waitForEngineering(campaign, days);
	let next = campaign;
	const limit = days ?? fleetAdvanceLimit(campaign);
	for (let elapsed = 0; elapsed < limit && (days !== undefined || canAdvanceFleet(next)); elapsed++) {
		if (elapsed > 0 && pauseBeforeNextDay?.(next)) break;
		const previous = next;
		next = commitFleetDay(previous);
		if (next === previous || next.active || next.events?.pending || next.day === previous.day) break;
		if (next.lastFleetActivity?.some(function (action) { return action.day === next.day
			&& (action.kind === 'arrival' || action.kind === 'missed' || action.kind === 'staged'); })) break;
		if (next.lastOperationDay?.[0]?.day === next.day || next.commandDecisions?.some(function (entry) { return entry.day === next.day && entry.needsFunds; })) break;
	}
	return next;
};

// An incomplete staged squad can wait for its repairs without committing.
export const waitForEngineering = function (campaign: Campaign, days: number): Campaign {
	if (!Number.isSafeInteger(days) || days < 1) return campaign;
	let next = campaign;
	for (let i = 0; i < days; i++) {
		const before = next;
		next = advanceCalendarDay(next);
		if (next === before || next.events?.pending || next.lastFleetActivity?.some(function (activity) {
			return activity.kind === 'arrival' || activity.kind === 'missed' || activity.kind === 'staged';
		})) break;
	}
	return next;
};

const isDecision = function (value: unknown): value is CommandDecision {
	return typeof value === 'object' && value !== null && 'day' in value && typeof value.day === 'number' && Number.isSafeInteger(value.day)
		&& 'shipId' in value && isCarrierId(value.shipId) && value.shipId !== 'wayfarer' && 'message' in value && typeof value.message === 'string'
		&& value.message.length > 0 && value.message.length <= 4096 && (!('needsFunds' in value) || value.needsFunds === true);
};
export const parseCommandDecisions = function (raw: unknown, campaign: Campaign): readonly CommandDecision[] | undefined {
	const ships = campaign.carriers ?? [];
	if (!Array.isArray(raw) || raw.length > ships.length * commandLogDays || !raw.every(isDecision)) return;
	const ids = new Set(ships.map(function (ship) { return ship.id; }));
	const latest = campaign.day + Number(Boolean(campaign.active && campaign.committedCrew));
	const seen = new Set<string>();
	for (const entry of raw) {
		const key = `${entry.day}/${entry.shipId}`;
		if (!ids.has(entry.shipId) || entry.day < 1 || entry.day > latest || seen.has(key)) return;
		seen.add(key);
	}
	return raw;
};
