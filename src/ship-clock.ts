import { FIRST_CONTACT, invasionBulletin, isContainment, nextHatching, WARNING_DAY } from './infestation';
import { isCivilRelief, isLifeline } from './lifeline';
import { frontNews, fleetOutlook } from './front-intel';
import { offensives } from './fronts';
import { termsSummary } from './contract-terms';
import { boundedReputation, getFaction, getPlannedOperation, type Campaign } from './campaign';
import { carrierCompany, carrierIds, carrierName, type CarrierId } from './carriers';
import { fleetUpkeepBreakdown, MAX_DAY, nextUpkeepDay } from './company';
import { advanceFleetDays, canAdvanceFleet, fleetAdvanceLimit, reviewFleetDay, waitForEngineering } from './fleet-day';
import { getFleetOrder, prepareFleetDepartures, RESERVATION_PREP_DAYS } from './fleet-orders';
import { squadNames } from './contract-assignments';
import { deploymentSummary, repairLoanTerms } from './deployment-fees';
import { rigName } from './rigs';
import { getPlanet, JUMP_FARE_PER_LEG, tripDays } from './universe';

export interface ShipClockTarget {
	readonly id: string;
	readonly label: string;
	readonly detail?: string;
	readonly day: number;
	readonly scheduled: boolean;
	readonly by?: boolean;
}
export interface ShipClockEvent {
	readonly day: number;
	readonly text: string;
	readonly detail?: string;
	readonly editOperationId?: string;
}
export interface ShipClockReview {
	readonly targets: readonly ShipClockTarget[];
	readonly selected: ShipClockTarget;
	readonly events: readonly ShipClockEvent[];
	readonly command: string;
	readonly summary: string;
	readonly issue?: string;
	readonly live: boolean;
	readonly waiting: boolean;
}

const daysLabel = function (days: number): string { return `${days} ${days === 1 ? 'day' : 'days'}`; };
const credits = function (amount: number): string { return `${amount.toLocaleString()} CR`; };
const dayLabel = function (day: number): string { return `Day ${String(day).padStart(2, '0')}`; };

interface ScheduledStop {
	readonly target: ShipClockTarget;
	readonly event: ShipClockEvent;
	readonly commandDestination: string;
	readonly arrival?: CarrierId;
}

// Preparing departures is a pure projection of the same transaction used on commit.
// Comparing the two manifests distinguishes a new fare from an already-paid leg.
const scheduledOrders = function (before: Campaign, prepared: Campaign) {
	const stops: ScheduledStop[] = [];
	const departures: ShipClockEvent[] = [];
	let fares = 0;
	for (const id of carrierIds(before)) {
		const local = carrierCompany(before, id), ship = carrierCompany(prepared, id);
		if (!local || !ship) continue;
		const name = carrierName(id);
		for (const order of ship.workOrders) {
			const rig = rigName(order.frameId), kind = order.kind;
			const day = order.readyDay;
			const payment = order.kind === 'repair' ? order.payment : undefined;
			const detail = payment?.deferred
				? `${name} · Emergency loan starts · ${credits(repairLoanTerms(payment).total)} owed`
				: name;
			stops.push({
				target: { id: `${kind}:${id}:${order.frameId}:${order.startedDay}:${day}`, label: `${rig} ${kind} complete`, detail: name, day, scheduled: true },
				event: { day, text: `${rig} ${kind} completes`, detail }, commandDestination: `${kind} completion`,
			});
		}
		const leg = ship.transit;
		if (!leg) continue;
		const destination = getPlanet(leg.destination).name, day = before.day + leg.remainingDays;
		const order = getFleetOrder(before, id);
		const reserved = order?.kind === 'travel' && order.reserve;
		if (!local.transit) {
			fares += leg.fare;
			const payer = id === 'wayfarer' ? 'Company funds' : `${name} funds`;
			departures.push({ day: before.day, text: `${name} departs ${getPlanet(local.planetId).name} for ${destination}`,
				detail: `Pay ${credits(leg.fare)} at departure. ${payer} go from ${credits(local.credits)} to ${credits(ship.credits)}.`
					+ (id === 'wayfarer' && ship.credits < JUMP_FARE_PER_LEG && !reserved ? ' No fare left for another jump. Postings may close en route. Check the local board for relief work if stranded.' : '') });
		}
		const posting = order?.kind === 'travel' ? order.postingTitle : undefined;
		const detail = !reserved ? `Check availability of “${posting}”.` : before.signed?.withdrawn ? 'Employer withdrew. Review compensation on arrival.'
			: `“${posting}” reserved through day ${day + RESERVATION_PREP_DAYS} unless the employer withdraws.`;
		stops.push({
			target: { id: `arrival:${id}:${leg.destination}:${day}`, label: `${name} at ${destination}`,
				detail: local.transit ? 'In transit' : 'Queued departure', day, scheduled: true },
			event: { day, text: `${name} arrives at ${destination}`, ...(posting ? { detail } : {}) },
			arrival: id, commandDestination: destination,
		});
	}
	return { stops: stops.sort(function (a, b) { return a.target.day - b.target.day; }), departures, fares };
};

type FleetPlan = ReturnType<typeof reviewFleetDay>;

const heldOrderEvents = function (campaign: Campaign, plan: FleetPlan): ShipClockEvent[] {
	const { day } = campaign;
	const blocked = plan.entries.filter(function (entry) { return entry.issues.length; });
	const events = blocked.map(function ({ operation: { contract, shipId }, issues }): ShipClockEvent {
		const manual = getPlannedOperation(campaign, contract.id);
		return {
			day, text: `“${contract.title}” · ${carrierName(shipId)}${manual ? '' : ' · Commander’s plan'}`,
			detail: issues.join(' '),
			...(manual ? { editOperationId: manual.contract.id } : {}),
		};
	});
	const other = plan.issues.filter(function (issue) { return !blocked.some(function (entry) { return entry.issues.includes(issue); }); });
	if (other.length) events.push({ day, text: 'New day orders stay on hold', detail: other.join(' ') });
	return events;
};

const operationEvents = function (plan: FleetPlan): ShipClockEvent[] {
	const { day } = plan.projected, standing = { ...plan.projected.reputation };
	const events = plan.entries.map(function ({ operation, live }) {
		const { contract, shipId, lineup } = operation;
		const local = carrierCompany(plan.projected, shipId);
		const squad = `${carrierName(shipId)} · ${squadNames(lineup)}${local ? ' · ' + deploymentSummary(local, lineup) : ''}`;
		const text = `${live ? 'Launch' : 'Dispatch crew for'} “${contract.title}”`;
		if (isLifeline(contract)) return { day, text, detail: `${squad}. Recover the convoy data and extract. No faction penalties.` };
		if (isContainment(contract)) return { day, text, detail: `${squad}. Eliminate one nest on extraction. No faction penalties.` };
		if (contract.nonState) return { day, text, detail: `${squad}. ${contract.nonState} · no opposing faction penalty.${operation.terms ? ' ' + termsSummary(operation) : ''}` };
		const current = standing[contract.opponent], next = boundedReputation(current - contract.hostility);
		standing[contract.opponent] = next;
		return { day, text, detail: `${squad}. ${getFaction(contract.opponent).name} standing ${current} → ${next} on commitment.${operation.terms ? ' ' + termsSummary(operation) : ''}` };
	});
	const contracts = plan.entries.map(function (entry) { return entry.operation.contract; }).filter(function (contract) { return !contract.nonState && !isCivilRelief(contract); });
	return [...events, ...fleetOutlook(plan.projected, contracts).map(function (detail) { return { day, text: 'If all teams succeed', detail }; })];
};

const clockIssue = function (campaign: Campaign, plan: FleetPlan): string | undefined {
	if (campaign.events?.pending) return `Resolve the shipboard decision aboard ${carrierName(campaign.events.shipId ?? 'wayfarer')}.`;
	if (campaign.deployed || campaign.committedCrew) return 'The fleet day settles when your squad returns.';
	if (campaign.day >= MAX_DAY - Number(Boolean(campaign.active))) return 'The campaign calendar is full.';
	return plan.issues.find(function (issue) { return issue === 'The campaign calendar is full.'; });
};

export const reviewShipClock = function (campaign: Campaign, selectedId?: string, shipId: CarrierId = 'wayfarer', resumeTargetId?: string): ShipClockReview {
	const plan = reviewFleetDay(campaign), issue = clockIssue(campaign, plan);
	const away = Boolean(campaign.deployed || campaign.committedCrew);
	const waiting = !issue && Boolean(campaign.active || plan.issues.length);
	const runOrders = !issue && !waiting;
	const live = away || runOrders && plan.entries.some(function (entry) { return entry.live; });
	const projected = runOrders ? plan.projected : campaign;
	const { stops, departures, fares } = scheduledOrders(projected, runOrders ? prepareFleetDepartures(projected) : projected);
	const day = campaign.day, tomorrow = Math.min(MAX_DAY, day + 1);
	const one: ShipClockTarget = { id: 'day', label: live ? 'Execute day orders' : 'One day',
		detail: away ? 'Squad deployed' : live ? 'Deploy the player-led squad' : waiting ? 'Wait with new orders on hold' : 'Execute today’s orders', day: tomorrow, scheduled: false };
	const targets: ShipClockTarget[] = [one];
	const reportsDue = runOrders && (plan.entries.length > 0 || plan.decisions.some(function (order) { return order.needsFunds; }));
	const firstArrival = stops.find(function (stop) { return stop.arrival; });
	const firstStopDay = reportsDue ? tomorrow : firstArrival?.target.day;
	if (!issue && !live) {
		if (waiting ? firstArrival : canAdvanceFleet(campaign)) {
			const limit = Math.min(firstStopDay ?? Infinity, waiting && firstArrival ? firstArrival.target.day : day + fleetAdvanceLimit(campaign));
			targets.push({ id: 'event', label: 'Next fleet event', detail: 'Arrival, report or decision',
				day: Math.min(limit, MAX_DAY - Number(Boolean(campaign.active))), scheduled: false, by: true });
		}
		targets.push(...stops.map(function (stop) { return stop.target; }));
		if (!waiting && !reportsDue) {
			const assault = offensives(campaign)[0];
			if (assault && assault.deadline <= MAX_DAY) targets.push({
				id: 'front:' + assault.deadline, day: assault.deadline, scheduled: true, label: 'Assault on ' + getPlanet(assault.planetId).name,
				detail: 'Advance to the battle deadline',
			});
			const payroll = nextUpkeepDay(day);
			if (payroll <= MAX_DAY) targets.push({ id: 'upkeep:' + payroll, day: payroll, scheduled: true, label: 'Monthly upkeep', detail: 'Pause for decisions and fleet reports' });
		}
	}
	const inTransit = carrierCompany(campaign, shipId)?.transit;
	const defaultId = inTransit ? stops.find(function (stop) { return stop.arrival === shipId; })?.target.id : undefined;
	const selected = targets.find(function (target) { return target.id === (selectedId ?? defaultId); }) ?? one;
	if (issue) {
		const events = away && campaign.active ? [{ day, text: `Squad deployed on “${campaign.active.title}”`, detail: carrierName('wayfarer') }] : [];
		return { targets, selected, events, command: away ? 'Awaiting squad return' : 'Clock paused', summary: issue, issue, live, waiting };
	}

	const scheduled = stops.find(function (stop) { return stop.target.id === selected.id; });
	const elapsed = selected.day - day;
	const early = firstStopDay !== undefined && firstStopDay < selected.day;
	const advance = early ? firstStopDay - day : elapsed;
	const events: ShipClockEvent[] = [...departures], pauses = new Set<ShipClockEvent>();
	if (waiting) {
		if (campaign.active) events.push({ day, text: `“${campaign.active.title}” stays signed`, detail: 'Engineering and paid travel progress before deployment.' });
		else events.push(...heldOrderEvents(campaign, plan));
	} else {
		events.push(...operationEvents(plan));
		if (plan.entries.length) {
			const report = { day: tomorrow, text: live ? 'Fleet day settles on squad return' : 'Crew sortie reports arrive' };
			events.push(report);
			pauses.add(report);
		}
		for (const decision of plan.decisions) {
			// A standing order or in-transit report is already represented by its route or sortie.
			const local = carrierCompany(campaign, decision.shipId), order = getFleetOrder(campaign, decision.shipId);
			if (decision.needsFunds || !local?.transit && order?.kind !== 'travel' && !campaign.operations?.some(function (op) { return op.shipId === decision.shipId; })) {
				const order = { day: decision.needsFunds ? tomorrow : day, text: `${carrierName(decision.shipId)} ${decision.needsFunds ? 'requests funds' : 'commander’s orders'}`, detail: decision.message };
				events.push(order);
				if (decision.needsFunds) pauses.add(order);
			}
		}
	}
	for (const stop of stops) {
		if (stop.event.day > selected.day) break;
		events.push(stop.event);
		if (stop.arrival) pauses.add(stop.event);
	}
	for (const order of offensives(campaign)) {
		if (order.deadline <= selected.day) events.push({ day: order.deadline, text: 'Assault on ' + getPlanet(order.planetId).name, detail: getFaction(order.attacker).name + ' advances from ' + getPlanet(order.source).name + '.' });
	}
	if (campaign.mode === 'career' && !campaign.infestation?.clearedDay) {
		if (campaign.day < WARNING_DAY && selected.day >= WARNING_DAY) events.push({ day: WARNING_DAY, text: 'Outer survey report' });
		for (let date = nextHatching(day); date <= selected.day; date = nextHatching(date)) {
			events.push({ day: date, text: date === FIRST_CONTACT ? 'Survey station distress signal' : 'Brood hatching' });
		}
	}
	const bill = fleetUpkeepBreakdown(projected).total;
	for (let date = nextUpkeepDay(day); bill && date <= selected.day; date = nextUpkeepDay(date)) {
		events.push({ day: date, text: `Monthly upkeep · ${credits(bill)}`, detail: projected.carriers?.length ? 'Charged to each ship at current fleet strength.' : 'Due from company funds.' });
	}
	if (!events.length) {
		const sailing = stops.find(function (stop) { return stop.arrival === shipId; });
		events.push(sailing ? { day: selected.day, text: `${carrierName(shipId)} continues toward ${sailing.commandDestination}`,
			detail: `${daysLabel(sailing.target.day - selected.day)} of travel remain.` } : { day: selected.day, text: 'Advance the fleet calendar' });
	}
	const timeline = events.sort(function (a, b) { return a.day - b.day; }).map(function (event) {
		if (!early || event.day < firstStopDay || event.day === firstStopDay && !pauses.has(event)) return event;
		const note = event.day > firstStopDay ? 'After you resume.' : 'The clock pauses here.';
		return { ...event, detail: [event.detail, note].filter(Boolean).join(' ') };
	});
	let summary = `${daysLabel(elapsed)} · ${waiting ? 'Engineering and paid travel progress' : 'run fleet orders'}`;
	const stopsFor = runOrders && elapsed > 1 ? 'fleet events or new orders' : 'fleet events';
	if (selected.id === 'event') summary = `Advance up to ${daysLabel(elapsed)}, pausing for ${stopsFor}.`;
	if (selected.scheduled) summary = `${daysLabel(elapsed)} to ${scheduled?.commandDestination ?? selected.label} · pauses for ${stopsFor}`;
	if (early) summary = `Selected target ${dayLabel(selected.day)} · first stop ${dayLabel(firstStopDay)}`;
	if (early && advance > 1 && runOrders) summary += ' · new orders can stop the advance sooner';
	if (waiting) summary += ' · new orders stay on hold';
	if (waiting && campaign.operations?.length) summary += '. Squads stay assigned and won’t launch.';
	if (live) summary = `${dayLabel(tomorrow)} settles when your squad returns.`;
	let command = waiting ? 'Wait 1 day' : 'Advance 1 day';
	if (selected.id === 'event') command = 'Advance to next fleet event';
	if (selected.scheduled) command = `${resumeTargetId === selected.id ? 'Resume' : 'Advance'} to ${scheduled?.commandDestination ?? selected.label}`;
	if (early) command = `Advance to first stop · ${dayLabel(firstStopDay)}`;
	if (fares) command = `Depart & advance ${advance > 1 ? 'up to ' : ''}${daysLabel(advance)} · ${credits(fares)}`;
	if (live) command = 'Deploy & run orders';
	return { targets, selected, events: timeline, command, summary, live, waiting };
};

const needsOrderReview = function (campaign: Campaign): boolean {
	const plan = reviewFleetDay(campaign);
	return plan.projected !== campaign || plan.entries.length > 0 || prepareFleetDepartures(campaign) !== campaign;
};

export const executeShipClock = function (campaign: Campaign, targetId: string): Campaign {
	const review = reviewShipClock(campaign, targetId);
	if (review.issue || review.selected.id !== targetId) return campaign;
	const days = review.selected.day - campaign.day;
	return review.waiting ? waitForEngineering(campaign, days) : advanceFleetDays(campaign, days, needsOrderReview);
};

export const shipClockOutcome = function (before: Campaign, after: Campaign): string | undefined {
	if (after === before) return;
	const reasons: string[] = [];
	if (after.mode === 'career' && !before.infestation?.clearedDay && (before.day < WARNING_DAY && after.day >= WARNING_DAY || after.day >= nextHatching(before.day) || after.infestation?.clearedDay === after.day)) {
		const bulletin = invasionBulletin(after);
		if (bulletin) reasons.push(bulletin);
	}
	reasons.push(...frontNews(after, before.day));
	if (after.signed?.withdrawn && !before.signed?.withdrawn) reasons.push(`Employer withdrew “${after.signed.contract.title}”. Review compensation ${after.transit && after.signed.reservedUntil ? 'on arrival' : 'in Contracts'}.`);
	if (after.active && !before.active) reasons.push(`Squad deployed on “${after.active.title}”.`);
	for (const activity of after.lastFleetActivity ?? []) {
		if (activity.day === after.day && activity.day > before.day && (activity.kind === 'arrival' || activity.kind === 'staged' || activity.kind === 'missed')) {
			reasons.push(`${carrierName(activity.shipId)} · ${activity.message}`);
		}
	}
	if (after.lastOperationDay?.[0]?.day === after.day && after.day > before.day) reasons.push('Crew sortie reports are ready.');
	for (const decision of after.commandDecisions ?? []) {
		if (decision.needsFunds && decision.day === after.day && decision.day > before.day) reasons.push(`${carrierName(decision.shipId)} requests funds.`);
	}
	if (after.events?.pending && after.events.pending !== before.events?.pending) reasons.push(`Shipboard decision aboard ${carrierName(after.events.shipId ?? 'wayfarer')}.`);
	return reasons.join(' ') || undefined;
};

export const shipClockStopReason = function (before: Campaign, after: Campaign, target: ShipClockTarget): string | undefined {
	if (after === before || after.day >= target.day) return;
	const outcome = shipClockOutcome(before, after);
	if (outcome) return outcome;
	const issues = reviewFleetDay(after).issues;
	if (issues.length) return issues.join(' ');
	return needsOrderReview(after) ? 'New fleet orders are ready. Review them before advancing.' : 'Fleet orders need review.';
};

export const shipClockLog = function (campaign: Campaign, shipId: CarrierId): { day: number; text: string } | undefined {
	const local = carrierCompany(campaign, shipId);
	if (!local) return;
	const name = carrierName(shipId), leg = local.transit;
	if (leg) {
		const elapsed = tripDays(local.planetId, leg.destination) - leg.remainingDays;
		return { day: campaign.day - elapsed,
			text: `${name} departed ${getPlanet(local.planetId).name} for ${getPlanet(leg.destination).name}. Paid ${credits(leg.fare)} at departure.` };
	}
	const activity = campaign.lastFleetActivity?.find(function (entry) { return entry.shipId === shipId; });
	const reports = (campaign.lastOperationDay ?? (campaign.lastResult ? [campaign.lastResult] : [])).filter(function (report) { return (report.shipId ?? 'wayfarer') === shipId; });
	const last = reports[0];
	if (last && (!activity || last.day > activity.day || last.day === activity.day && activity.kind === 'hold')) {
		return { day: last.day, text: reports.map(function (report) {
			return `${name} ${report.aborted ? 'aborted' : report.won ? 'completed' : 'failed'} “${report.contract.title}”.`;
		}).join(' ') };
	}
	return activity ? { day: activity.day, text: `${name} · ${activity.message}` } : undefined;
};
