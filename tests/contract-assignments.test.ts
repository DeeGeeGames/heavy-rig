import { expect, test } from 'bun:test';
import {
	assignOperationSlot, assignOperationTransports, canStageOperation, commanderConflict, commitOperations, createCampaign, enableContractBoards,
	getContracts, getPlannedOperation, parseSavedCompany, reviewOperations, settleContract, stageOperation,
} from '../src/campaign';
import { charterOffers } from '../src/charter';
import { planAssignmentChange } from '../src/contract-assignments';
import { setContractTerms } from '../src/contract-terms';
import { formSquad, squadShortage } from '../src/quick-lineup';
import { reviewShipClock } from '../src/ship-clock';
import { withPilots, withPods, withRigs } from './company-fixture';

const career = function () { return enableContractBoards(createCampaign(17, 'career')); };

test('a vacant commander-only bid still holds the other bid until the player confirms a switch', function () {
	const recovered = settleContract(commitOperations(stageOperation(career(), 'charter:recovery')), true);
	const from = 'charter:freeholds';
	const benched = assignOperationSlot(stageOperation(recovered, from), from, 0, { pilotId: null, frameId: null });
	const rival = charterOffers(benched, 'meridian').find(function (contract) { return contract.id === 'charter:accord'; });
	if (!rival) throw new Error('Missing competing bid');
	expect(canStageOperation(benched, rival)).toBe(false);
	expect(commanderConflict(benched, rival)?.contract.id).toBe(from);
	const plan = planAssignmentChange(benched, { kind: 'switch', from, to: rival.id });
	if (!plan) throw new Error('Expected a switch');
	expect(getPlannedOperation(benched, from)?.lineup[0]?.pilotId).toBeNull();
	expect(getPlannedOperation(benched, rival.id)).toBeUndefined();
	expect(plan.next.reputation).toEqual(recovered.reputation);
	expect(plan.next.day).toBe(recovered.day);
	expect(plan.next.operations).toHaveLength(1);
	expect(plan.target.contract.id).toBe(rival.id);
	expect(commitOperations(plan.next).active?.id).toBe(rival.id);
});

test('moving the Commander leaves the wing pilot, terms and a separate transport on a playable crew job after reload', function () {
	const start = withPilots(withRigs(withPods(career(), 2), 'kestrel-b'), 'flint');
	const job = getContracts(start)[0];
	if (!job) throw new Error('Missing posting');
	const wing = formSquad(stageOperation(start, job.id), job.id, 'wing');
	const staged = setContractTerms(wing, job.id, 'salvage');
	const to = 'charter:recovery';
	const plan = planAssignmentChange(staged, { kind: 'move', from: job.id, to, pilotId: 'player', slot: 0 });
	if (!plan) throw new Error('Expected a move');
	expect(plan.previous).toContain(job.title);
	expect(plan.upcoming).toContain(plan.target.contract.title);
	expect(plan.target.terms).toBeUndefined();
	expect(plan.target.lineup[0]).toEqual(wing.operations?.[0]?.lineup[0]);
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(plan.next)));
	if (!saved) throw new Error('Could not reload the new day orders');
	expect(reviewOperations(saved).issues).toBeEmpty();
	const launched = commitOperations(saved);
	expect(launched.active?.id).toBe(to);
	expect(launched.committedCrew?.[0]).toMatchObject({ contract: { id: job.id }, terms: 'salvage' });
	expect(launched.committedCrew?.[0]?.resolution.squad[0]?.pilotId).toBe('flint');
	expect(launched.committedCrew?.[0]?.transportIds).not.toEqual(launched.liveTransportIds);
});

test('moving out of a required job warns about the benched wing and keeps the destination’s negotiated terms and chosen pod', function () {
	const start = withPilots(withRigs(withPods(career(), 3), 'kestrel-b'), 'flint');
	const job = getContracts(start)[0];
	if (!job) throw new Error('Missing ordinary job');
	const from = 'charter:recovery';
	const wing = formSquad(stageOperation(start, from), from, 'wing');
	const spare = start.transports.find(function (pod) { return !wing.operations?.[0]?.transportIds.includes(pod.id); });
	if (!spare) throw new Error('Missing spare pod');
	const staged = assignOperationTransports(stageOperation(wing, job.id), job.id, [spare.id]);
	const orders = setContractTerms(staged, job.id, 'cover');
	const plan = planAssignmentChange(orders, { kind: 'move', from, to: job.id, pilotId: 'player', slot: 1 });
	if (!plan) throw new Error('Expected a move');
	expect(plan.previous).toContain('Flint');
	expect(plan.next.operations).toHaveLength(1);
	expect(plan.target).toMatchObject({ terms: 'cover', transportIds: [spare.id], manualTransportSelection: true });
	expect(plan.target.lineup[1]?.pilotId).toBe('player');
	expect(commitOperations(plan.next).active?.id).toBe(job.id);
});

test('Calendar identifies the empty contract and moving the sole pilot releases the old job without overwriting another seat', function () {
	const start = career();
	const [first, second] = getContracts(start);
	if (!first || !second) throw new Error('Missing local postings');
	const staged = stageOperation(stageOperation(start, first.id), second.id);
	expect(squadShortage(staged, 'wayfarer', getPlannedOperation(staged, second.id))?.owner?.contract.id).toBe(first.id);
	const held = reviewShipClock(staged);
	expect(held.waiting).toBe(true);
	expect(held.events.find(function (event) { return event.editOperationId === second.id; })?.text).toContain(second.title);
	const move = { kind: 'move', from: first.id, to: second.id, pilotId: 'player', slot: 0 } as const;
	const plan = planAssignmentChange(staged, move);
	if (!plan) throw new Error('Expected a transfer');
	expect(plan.next.operations).toHaveLength(1);
	expect(reviewShipClock(plan.next)).toMatchObject({ waiting: false, live: true });
	expect(staged.operations?.[0]?.lineup).toEqual(plan.target.lineup);
	expect(planAssignmentChange(staged, { ...move, to: 'missing' })).toBeUndefined();
	expect(planAssignmentChange(staged, { ...move, to: first.id })).toBeUndefined();
	const crew = withPilots(withRigs(withPods(start, 2), 'kestrel-b'), 'flint');
	const occupied = formSquad(stageOperation(stageOperation(crew, first.id), second.id), second.id, 'crew');
	expect(planAssignmentChange(occupied, move)).toBeUndefined();
});
