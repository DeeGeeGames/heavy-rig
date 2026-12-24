import { assignOperationSlot, getPlannedOperation, removeOperation, requiresCommander, reviewOperations, stageOperation, type Campaign, type OperationReview, type PlannedOperation } from './campaign';
import { getPilot, type PilotAssignment, type PilotId } from './pilots';
import { rigName } from './rigs';
import { carrierCompany, type CarrierId } from './carriers';
import { getTransportsById, transportName } from './transports';

// Roster and Rig Bay share this ship's assignments. The saved lineup is only a
// preference until the first contract is staged, even if other ships have orders.
export const squadAssignment = function (campaign: Campaign, shipId: CarrierId, matches: (seat: PilotAssignment) => boolean) {
	const staged = campaign.operations?.filter(function (entry) { return entry.shipId === shipId; });
	const operation = staged?.find(function (entry) { return entry.lineup.some(matches); });
	const active = shipId === 'wayfarer' ? campaign.active : undefined;
	const lineup = staged?.length ? operation?.lineup ?? [] : active ? campaign.lineup : campaign.preferredLineup ?? campaign.lineup;
	const seat = lineup.find(matches);
	return { lineup, seat, operation, contract: seat ? operation?.contract ?? active : undefined };
};

export const squadNames = function (lineup: readonly PilotAssignment[], includeRigs = false): string {
	return lineup.flatMap(function ({ pilotId, frameId }) {
		if (!pilotId) return [];
		const name = getPilot(pilotId).callsign;
		return [includeRigs && frameId ? `${name} / ${rigName(frameId)}` : name];
	}).join(', ');
};

export const squadStatus = function ({ operation, issues }: OperationReview) {
	if (!issues.length) return 'Ready';
	return operation.lineup.some(function (seat) { return seat.pilotId; }) ? 'Blocked' : 'Needs squad';
};

export type AssignmentChange = { from: string; to: string } & (
	| { kind: 'switch' }
	| { kind: 'move'; pilotId: PilotId; slot: number }
);

// Keep the old job's position in day orders (including the lineup remembered next day).
// Only the squad and lift follow a replacement, never the old job's negotiated terms.
const switchContract = function (campaign: Campaign, source: PlannedOperation, to: string): Campaign | undefined {
	if (getPlannedOperation(campaign, to)) return;
	const staged = stageOperation(removeOperation(campaign, source.contract.id), to, source.shipId);
	const target = getPlannedOperation(staged, to);
	if (!target) return;
	const replacement = source.lineup.some(function (seat) { return seat.pilotId; })
		? { ...source, contract: target.contract, terms: undefined } : target;
	return { ...staged, operations: campaign.operations?.map(function (op) { return op === source ? replacement : op; }) };
};

const movePilot = function (campaign: Campaign, source: PlannedOperation, { to, pilotId, slot }: Extract<AssignmentChange, { kind: 'move' }>): Campaign | undefined {
	const index = source.lineup.findIndex(function (seat) { return seat.pilotId === pilotId; });
	const assignment = source.lineup[index];
	if (!assignment) return;
	const cleared = assignOperationSlot(campaign, source.contract.id, index, { pilotId: null, frameId: null });
	if (cleared === campaign) return;
	// Stage before removing a vacated job so the preferred lineup can't silently fill the new seats.
	const staged = getPlannedOperation(cleared, to) ? cleared : stageOperation(cleared, to, source.shipId);
	const target = getPlannedOperation(staged, to);
	if (!target || target.shipId !== source.shipId || target.lineup[slot]?.pilotId !== null) return;
	const keepSource = !(pilotId === 'player' && requiresCommander(source.contract))
		&& source.lineup.some(function (seat) { return seat.pilotId && seat.pilotId !== pilotId; });
	const next = keepSource ? staged : removeOperation(staged, source.contract.id);
	const moved = assignOperationSlot(next, to, slot, assignment);
	return moved === next ? undefined : moved;
};

export const squadSummary = function (campaign: Campaign, operation: PlannedOperation) {
	const local = carrierCompany(campaign, operation.shipId);
	const transports = getTransportsById(local?.transports ?? [], operation.transportIds);
	return [squadNames(operation.lineup, true) || 'No pilots', ...transports.map(transportName)].join(' · ');
};

// Build the exact save that confirmation will apply. No intermediate state is written.
export const planAssignmentChange = function (campaign: Campaign, change: AssignmentChange) {
	if (campaign.deployed || campaign.active || campaign.events?.pending) return;
	const source = getPlannedOperation(campaign, change.from);
	if (!source || getPlannedOperation(campaign, change.to) === source) return;
	const next = change.kind === 'switch' ? switchContract(campaign, source, change.to) : movePilot(campaign, source, change);
	if (!next) return;
	const target = getPlannedOperation(next, change.to);
	if (!target) return;
	const review = reviewOperations(next);
	const describe = function (op: PlannedOperation) {
		const entry = review.entries.find(function (item) { return item.operation === op; });
		const mode = entry?.issues.length ? entry.issues.join(' ') : entry?.live ? 'You play.' : 'Crew only.';
		return `“${op.contract.title}” · ${squadSummary(next, op)}. ${mode}`;
	};
	const remaining = getPlannedOperation(next, change.from);
	const terms = source.terms ? ` Its ${source.terms === 'cover' ? 'damage cover' : 'salvage'} terms are cleared.` : '';
	const previous = remaining ? describe(remaining) : `“${source.contract.title}” leaves day orders. No standing cost.${terms}`;
	const released = !remaining && change.kind === 'move'
		? squadNames(source.lineup.filter(function (seat) { return seat.pilotId !== change.pilotId; })) : '';
	return {
		next, target, previous: released ? `${previous} Benched · ${released}.` : previous,
		upcoming: describe(target),
		label: change.kind === 'switch' ? 'Replace contract' : `Move ${getPilot(change.pilotId).callsign}`,
	};
};
