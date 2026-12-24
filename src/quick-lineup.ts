import { canStageOperation, getContracts, requiresCommander, type Campaign, type PlannedOperation } from './campaign';
import { carrierCompany, type CarrierId } from './carriers';
import { charterOffers } from './charter';
import { deploymentIssue } from './company';
import { SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { minimumTransportComplement, transportSeats } from './transports';

export type Formation = 'solo' | 'wing' | 'crew';
export interface QuickLineup {
	readonly formation: Formation;
	readonly label: string;
	readonly operation: PlannedOperation;
}

const available = function (company: Campaign, shipId: CarrierId, editing?: PlannedOperation) {
	const ship = carrierCompany(company, shipId);
	if (!ship) return;
	const reserved = company.operations?.filter(function (op) { return op.shipId === shipId && op !== editing; }) ?? [];
	const busy = reserved.flatMap(function (op) { return op.lineup; });
	const hulls = new Set(reserved.flatMap(function (op) { return op.transportIds; }));
	const pilots = ship.pilots.filter(function (id) { return !busy.some(function (seat) { return seat.pilotId === id; }); });
	const rigs = ship.fleet.filter(function (rig) {
		return !busy.some(function (seat) { return seat.frameId === rig.frameId; }) && !deploymentIssue(ship, rig.frameId);
	}).sort(function (a, b) { return b.integrity - a.integrity; });
	const craft = ship.transports.filter(function (transport) { return !hulls.has(transport.id); });
	return { ship, pilots, rigs, craft, reserved };
};

// Check the same pool used by the formation buttons before offering a second team.
export const squadShortage = function (company: Campaign, shipId: CarrierId, editing?: PlannedOperation) {
	const pool = available(company, shipId, editing);
	if (!pool) return;
	const { ship, pilots, rigs, craft, reserved } = pool;
	const missing = !pilots.length ? 'pilot' : !rigs.length ? 'ready rig' : !craft.length ? 'transport' : undefined;
	if (!missing) return;
	const owners = reserved.filter(function (op) {
		if (missing === 'transport') return op.transportIds.length > 0;
		return op.lineup.some(function (seat) {
			return missing === 'pilot' ? seat.pilotId : seat.frameId && !deploymentIssue(ship, seat.frameId);
		});
	});
	const owner = owners.length === 1 ? owners[0] : undefined;
	const resource = missing === 'pilot' ? 'pilots' : missing === 'ready rig' ? 'ready rigs' : 'transports';
	const reason = owner ? `All ${resource} assigned to “${owner.contract.title}”.`
		: owners.length ? `All ${resource} assigned across ${owners.length} contracts.` : `No ${resource} available on this ship.`;
	return { owner, reason, missing, reserved: owners.length > 0 } as const;
};

// Rebuild one manifest at a time. Keep a pilot's current fit where possible,
// including a player's selected rig when switching back from a delegated job.
export const quickLineups = function (company: Campaign, op: PlannedOperation): QuickLineup[] {
	const pool = available(company, op.shipId, op);
	if (!pool || company.deployed || company.active || company.events?.pending) return [];
	const { ship, pilots, rigs, craft } = pool;
	const hires = pilots.filter(function (id) { return id !== 'player'; });
	const seats = Math.min(SQUAD_SIZE, rigs.length, transportSeats(craft));
	const options: QuickLineup[] = [];
	const add = function (formation: Formation, label: string, ids: readonly PilotId[]) {
		const assigned = ids.slice(0, seats);
		const hulls = minimumTransportComplement(craft, assigned.length);
		if (!hulls || formation === 'wing' && assigned.length < 2) return;
		const frames = rigs.map(function (rig) { return rig.frameId; });
		const lineup = Array.from({ length: SQUAD_SIZE }, function (_, index): PilotAssignment {
			const pilotId = assigned[index];
			if (!pilotId) return { pilotId: null, frameId: null };
			const preferred = op.lineup.find(function (slot) { return slot.pilotId === pilotId; })?.frameId
				?? (pilotId === 'player' ? ship.selectedFrame : undefined);
			const slot = preferred ? frames.indexOf(preferred) : -1;
			const frameId = frames.splice(Math.max(0, slot), 1)[0];
			return { pilotId, frameId: frameId ?? null };
		});
		const { manualTransportSelection: _manual, leaderId, ...rest } = op;
		const lead = formation === 'crew' && leaderId && assigned.includes(leaderId) ? leaderId : undefined;
		options.push({ formation, label, operation: { ...rest, lineup, leaderId: lead, transportIds: hulls.map(function (hull) { return hull.id; }) } });
	};
	if (pilots.includes('player')) {
		add('solo', 'Fly solo', ['player']);
		add('wing', 'Bring wing', ['player', ...hires]);
	}
	if (!requiresCommander(op.contract)) add('crew', 'Send crew', hires);
	return options;
};

export const formSquad = function (company: Campaign, id: string, formation: Formation): Campaign {
	const op = company.operations?.find(function (entry) { return entry.contract.id === id; });
	if (!op) return company;
	const choice = quickLineups(company, op).find(function (entry) { return entry.formation === formation; });
	if (!choice) return company;
	return { ...company, operations: company.operations?.map(function (entry) { return entry === op ? choice.operation : entry; }) };
};

export const canSplit = function (company: Campaign, op: PlannedOperation): boolean {
	const pool = available(company, op.shipId);
	if (!pool || !pool.pilots.length || !pool.rigs.length || !pool.craft.length) return false;
	const planet = op.contract.planetId;
	const yard = pool.pilots.includes('player') ? charterOffers(company, planet) : [];
	return [...yard, ...getContracts(company, planet)].some(function (contract) { return canStageOperation(company, contract, op.shipId); });
};
