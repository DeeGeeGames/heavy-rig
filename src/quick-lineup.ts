import { canStageOperation, getContracts, type Campaign, type PlannedOperation } from './campaign';
import { carrierCompany } from './carriers';
import { charterOffers, isCharter } from './charter';
import { deploymentIssue } from './company';
import { isAuthoredContract } from './contract-chains';
import { SQUAD_SIZE, type PilotAssignment, type PilotId } from './pilots';
import { minimumTransportComplement, transportSeats } from './transports';

export type Formation = 'solo' | 'wing' | 'crew';
export interface QuickLineup {
	readonly formation: Formation;
	readonly label: string;
	readonly operation: PlannedOperation;
}

const available = function (company: Campaign, operation: PlannedOperation, includeCurrent: boolean) {
	const ship = carrierCompany(company, operation.shipId);
	if (!ship) return;
	const reserved = company.operations?.filter(function (op) { return includeCurrent || op !== operation; }) ?? [];
	const busy = reserved.flatMap(function (op) { return op.lineup; });
	const hulls = new Set(reserved.flatMap(function (op) { return op.transportIds; }));
	const pilots = ship.pilots.filter(function (id) { return !busy.some(function (seat) { return seat.pilotId === id; }); });
	const rigs = ship.fleet.filter(function (rig) {
		return !busy.some(function (seat) { return seat.frameId === rig.frameId; }) && !deploymentIssue(ship, rig.frameId);
	}).sort(function (a, b) { return b.integrity - a.integrity; });
	const craft = ship.transports.filter(function (transport) { return !hulls.has(transport.id); });
	return { ship, pilots, rigs, craft };
};

// Rebuild one manifest at a time. Keep a pilot's current fit where possible,
// including a player's selected rig when switching back from a delegated job.
export const quickLineups = function (company: Campaign, op: PlannedOperation): QuickLineup[] {
	const pool = available(company, op, false);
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
	if (!isCharter(op.contract) && !isAuthoredContract(op.contract)) add('crew', 'Send crew', hires);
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
	const pool = available(company, op, true);
	if (!pool || !pool.pilots.length || !pool.rigs.length || !pool.craft.length) return false;
	const planet = op.contract.planetId;
	const yard = pool.pilots.includes('player') ? charterOffers(company, planet) : [];
	return [...yard, ...getContracts(company, planet)].some(function (contract) { return canStageOperation(company, contract, op.shipId); });
};
