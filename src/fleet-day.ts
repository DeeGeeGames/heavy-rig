import { commitOperations, reviewOperations, type Campaign } from './campaign';
import { advanceCalendarDay, advanceDays } from './company';
import { carrierIds, carrierInTransit } from './carriers';
import { fleetDepartureIssue, getFleetOrder, prepareFleetDepartures } from './fleet-orders';

export const reviewFleetDay = function (campaign: Campaign) {
	const review = reviewOperations(campaign);
	const departure = fleetDepartureIssue(campaign);
	return { ...review, issues: departure ? [...review.issues, departure] : review.issues };
};

export const canAdvanceFleet = function (campaign: Campaign): boolean {
	return !campaign.active && !campaign.deployed && !campaign.events?.pending && carrierIds(campaign).some(function (id) {
		return carrierInTransit(campaign, id) || getFleetOrder(campaign, id)?.kind === 'travel';
	});
};

export const canCommitFleetDay = function (campaign: Campaign): boolean {
	return !campaign.active && !campaign.deployed && !reviewFleetDay(campaign).issues.length && (
		Boolean(campaign.operations?.length) || carrierIds(campaign).some(function (id) { return carrierInTransit(campaign, id) || getFleetOrder(campaign, id) !== undefined; })
	);
};

// The departures and contract agreements are one transaction. A live job keeps
// the paid departures in its save until the shared day's settlement.
export const commitFleetDay = function (campaign: Campaign): Campaign {
	if (campaign.active || campaign.deployed || reviewFleetDay(campaign).issues.length) return campaign;
	const prepared = prepareFleetDepartures(campaign);
	if (!prepared.operations?.length) return advanceCalendarDay(prepared);
	const committed = commitOperations(prepared);
	return committed === prepared ? campaign : committed;
};

export const advanceFleetDays = function (campaign: Campaign, days?: number): Campaign {
	if (days !== undefined && (!Number.isSafeInteger(days) || days < 1)) return campaign;
	// Legacy signed contracts may still need an Engineering wait before launch.
	if (campaign.active && !campaign.deployed && !campaign.committedCrew) return days === undefined ? campaign : advanceDays(campaign, days);
	let next = campaign;
	for (let elapsed = 0; days === undefined ? canAdvanceFleet(next) : elapsed < days; elapsed++) {
		const previous = next;
		next = commitFleetDay(previous);
		if (next === previous || next.active || next.events?.pending || next.day === previous.day) break;
		if (next.lastFleetActivity?.some(function (action) { return action.day === next.day
			&& (action.kind === 'arrival' || action.kind === 'missed' || action.kind === 'staged'); })) break;
		if ((previous.operations?.length ?? 0) > 0) break;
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
