import { withPilots, withPods, withRigs } from './company-fixture';
import { expect, test } from 'bun:test';
import { abandonContract, acceptContract, assignOperationLead, assignOperationSlot, assignOperationTransports, commitOperations, createCampaign, ensureContractBoard, forecastArrival, getContracts, meetsContractTerms, parseSavedCompany, removeOperation, reviewOperations, settleContract, stageOperation, travelTo, type Campaign } from '../src/campaign';
import { advanceDays, checkpointDeployment, forecastCalendar, getOwnedMech, queueRepair } from '../src/company';
import { dismissPilot, getPilotStats } from '../src/pilots';
import { COMMAND_LEAD_WINS, carrierCompany, commissionCarrier, transferAsset } from '../src/carriers';
import type { PlanetId } from '../src/campaign-types';
import { deploymentFee } from '../src/deployment-fees';
import { defenseFieldsTanks } from '../src/missions';
import { transferShipFunds } from '../src/ship-finances';
import { isArmoredReserveRaid } from '../src/strategic-impact';
import { getSystemIntel } from '../src/universe';
import { missionHistory } from '../src/mission-history';

const roundTrip = function (campaign: Campaign): Campaign {
	const saved = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!saved) throw new Error('Operation failed to reload');
	return saved;
};

const veteran = function (seed: number, planetId: PlanetId): Campaign {
	return ensureContractBoard({ ...createCampaign(seed, 'career'), planetId, credits: 25_000, companyReputation: 10_000 }, planetId);
};

const monthEnd = function (): Campaign {
	return forecastCalendar({ ...createCampaign(1, 'career'), credits: 60_000, companyReputation: 4_000 }, 29);
};

test('a local plan locks travel while arrival forecasts account for expiry on a known board', function () {
	const destination = 'system-45';
	const company = ensureContractBoard(createCampaign(1039, 'career'), destination);
	const [local] = getContracts(company);
	if (!local) throw new Error('Missing local posting');
	const staged = stageOperation(company, local.id);
	expect(travelTo(staged, destination)).toBe(staged);
	const forecast = forecastArrival(staged, destination);
	const arrival = travelTo(removeOperation(staged, local.id), destination);
	expect(arrival.planetId).toBe(destination);
	expect(getSystemIntel(forecast, destination)).toEqual(getSystemIntel(arrival, destination));
	const board = getContracts(arrival);
	expect(getContracts(forecast)).toEqual(board);
	const original = getContracts(company, destination);
	const retained = original.filter(function (job) { return job.expiresDay && job.expiresDay > arrival.day; });
	expect(retained).toHaveLength(1);
	expect(board).toHaveLength(original.length);
	const oldIds = new Set(original.map(function (job) { return job.id; }));
	expect(board.filter(function (job) { return oldIds.has(job.id); })).toEqual(retained);
	expect(board.some(function (job) { return meetsContractTerms(arrival, job); })).toBe(false);
});

test('a staged defense remains in Operations when its posting expires and is replaced', function () {
	const company = veteran(1, 'system-46');
	const defense = getContracts(company).find(function (job) { return job.kind === 'defend'; });
	if (!defense?.expiresDay) throw new Error('Missing time-limited defense');
	const staged = stageOperation(company, defense.id);
	const lastDay = forecastCalendar(staged, defense.expiresDay - company.day - 1);
	expect(reviewOperations(lastDay).entries[0]?.postingAvailable).toBe(true);
	const expired = roundTrip(advanceDays(lastDay, 1));
	expect(getContracts(expired)).toHaveLength(getContracts(company).length);
	expect(getContracts(expired)).not.toContainEqual(defense);
	expect(reviewOperations(expired).entries[0]).toMatchObject({ postingAvailable: false, operation: { contract: defense } });
	expect(commitOperations(expired)).toBe(expired);
});

test('a crew sortie that reopens the front suppresses an intermediate closure in the day debrief', function () {
	const start = veteran(42, 'system-35');
	const company = withPilots(withRigs(withPods(start, 2), 'kestrel-b'), 'flint');
	const board = getContracts(company);
	const defense = board.find(function (job) { return job.kind === 'defend'; });
	const strike = board.find(function (job) { return job.kind === 'recovery'; });
	if (!defense || !strike) throw new Error('Missing opposing contracts');
	const alone = settleContract(acceptContract(company, defense.id), true);
	expect(alone.lastResult?.front?.wentQuiet).toBe(true);
	const staged = stageOperation(stageOperation(company, defense.id), strike.id);
	const paired = assignOperationSlot(staged, strike.id, 0, { pilotId: 'flint', frameId: 'kestrel-b' });
	const returned = roundTrip(settleContract(commitOperations(paired), true));
	const before = getSystemIntel(start, start.planetId);
	expect(getSystemIntel(returned, start.planetId)).toMatchObject({ conflict: true, owner: before.owner, participants: before.participants });
	expect(returned.lastOperationDay?.map(function (report) { return [report.won, report.front, report.territory?.employerDelta]; })).toEqual([
		[true, undefined, 4], [true, undefined, 4],
	]);
});

test('a successful crew raid disrupts the same local opponent for one later player-led tank defense', function () {
	const start = veteran(16, 'system-96');
	const company = assignOperationSlot(withPilots(start, 'flint'), undefined, 0, { pilotId: 'flint', frameId: 'kestrel' });
	const raid = getContracts(company).find(isArmoredReserveRaid);
	if (!raid) throw new Error('Missing reserve raid');
	const staged = roundTrip(stageOperation(company, raid.id));
	expect(staged.operations?.[0]?.contract).toEqual(raid);
	expect(abandonContract(acceptContract(company, raid.id)).universe.disruptedReserves).toBeUndefined();
	const earned = roundTrip(commitOperations(staged));
	const reserves = [{ planetId: raid.planetId, factionId: raid.opponent }];
	expect(earned.universe.disruptedReserves).toEqual(reserves);
	const alreadyDisrupted = { ...company, universe: { ...company.universe, disruptedReserves: reserves } };
	expect(getContracts(alreadyDisrupted).some(isArmoredReserveRaid)).toBe(false);
	expect(earned.lastResult?.territory).toEqual({ employerDelta: 5, opponentDelta: -5 });
	expect(earned.lastResult?.front).toEqual({ ownerBefore: raid.opponent, ownerAfter: raid.employer, wentQuiet: false });
	expect(earned.lastResult?.crew?.extraction.passed).toBe(true);
	expect(settleContract(earned, true)).toBe(earned);
	const defense = getContracts(earned).find(defenseFieldsTanks);
	if (!defense?.delayedTanks) throw new Error('Expected a tagged tank defense');
	expect(defense.opponent).toBe(raid.opponent);
	expect(getContracts(earned).filter(function (job) { return job.delayedTanks; })).toEqual([defense]);
	const elsewhere = getContracts(earned, 'system-97').find(defenseFieldsTanks);
	expect(elsewhere?.opponent).toBe(raid.opponent);
	expect(elsewhere?.delayedTanks).toBeUndefined();
	const planned = roundTrip(stageOperation(earned, defense.id));
	expect(removeOperation(planned, defense.id).universe.disruptedReserves).toEqual(reserves);
	const crewDefense = commitOperations(planned);
	expect(crewDefense.lastResult?.crew).toBeDefined();
	expect(crewDefense.lastResult?.contract).toEqual(defense);
	expect(crewDefense.universe.disruptedReserves).toEqual(reserves);
	const live = roundTrip(commitOperations(assignOperationSlot(planned, defense.id, 0, { pilotId: 'player', frameId: 'kestrel' })));
	expect(live.active).toEqual(defense);
	expect(live.universe.disruptedReserves).toEqual([]);
	const after = roundTrip(abandonContract(live));
	expect(after.lastResult?.contract).toEqual(defense);
	expect(after.universe.disruptedReserves).toEqual([]);
	expect(abandonContract(after)).toBe(after);
});

test('agreed defense and raid layouts survive staging and a mixed-day commitment across reloads', function () {
	const company = withPilots(withRigs(withPods(veteran(15, 'system-60'), 2), 'kestrel-b'), 'kite');
	const offers = getContracts(company);
	const crew = offers.find(function (job) { return job.kind === 'raid'; });
	const live = offers.find(function (job) { return job.kind === 'defend'; });
	if (!crew || !live) throw new Error('Missing local defense and raid contracts');
	const staged = assignOperationSlot(stageOperation(stageOperation(company, live.id), crew.id), crew.id, 0, { pilotId: 'kite', frameId: 'kestrel-b' });
	const saved = roundTrip(staged);
	expect(live.fieldLayout).toBe('staged-defense');
	expect(crew.fieldLayout).toBe('spread-sites');
	expect(saved.operations?.map(function (entry) { return entry.contract; })).toEqual([live, crew]);
	expect(reviewOperations(saved).issues).toHaveLength(0);
	const committed = roundTrip(commitOperations(saved));
	expect(committed.active).toEqual(live);
	expect(committed.committedCrew?.[0]?.contract).toEqual(crew);
	const restagedOffer = getContracts(removeOperation(saved, crew.id)).find(function (contract) { return contract.id === crew.id; });
	expect(restagedOffer).toEqual(crew);
});

test('a saved mixed day settles the same crew sortie after extraction or explicit abort and advances work and upkeep once', function () {
	const rigs = withRigs(withPods(monthEnd(), 3), 'kestrel-b', 'kestrel-c', 'warden');
	const company = withPilots(rigs, 'flint', 'kite');
	const ready = queueRepair({ ...company, fleet: company.fleet.map(function (rig) { return rig.frameId === 'kestrel-c' ? { ...rig, integrity: 82 } : rig; }) }, 'kestrel-c');
	const [live, crew] = getContracts(ready);
	if (!live || !crew) throw new Error('Missing local contracts');
	const staged = stageOperation(stageOperation(ready, live.id), crew.id);
	expect(staged.reputation).toEqual(ready.reputation);
	expect(removeOperation(staged, crew.id).reputation).toEqual(ready.reputation);
	const conflict = assignOperationSlot(staged, crew.id, 0, { pilotId: 'flint', frameId: 'kestrel' });
	expect(reviewOperations(conflict).issues.some(function (issue) { return issue.includes('assigned to another sortie'); })).toBe(true);
	expect(commitOperations(conflict)).toBe(conflict);

	const paired = assignOperationSlot(assignOperationSlot(conflict, crew.id, 0, { pilotId: 'flint', frameId: 'kestrel-b' }), crew.id, 1, { pilotId: 'kite', frameId: 'warden' });
	const planned = roundTrip(assignOperationLead(paired, crew.id, 'kite'));
	expect(reviewOperations(planned).entries[1]?.leaderId).toBe('kite');
	expect(reviewOperations(dismissPilot(planned, 'kite')).entries[1]?.leaderId).toBe('flint');
	expect(reviewOperations(assignOperationSlot(planned, crew.id, 1, { pilotId: 'kite', frameId: null })).entries[1]?.leaderId).toBe('flint');
	const fees = reviewOperations(planned).entries.reduce(function (sum, { operation }) {
		return sum + deploymentFee(planned, operation.lineup);
	}, 0);
	const underfunded = { ...planned, credits: fees - 1 };
	expect(commitOperations(underfunded)).toBe(underfunded);
	const committed = commitOperations(planned);
	expect(committed.credits).toBe(ready.credits - fees);
	expect(committed.active?.id).toBe(live.id);
	expect(committed.deployed?.frameId).toBe('kestrel');
	expect(committed.day).toBe(ready.day);
	expect(committed.reputation[live.opponent]).toBe(ready.reputation[live.opponent] - live.hostility - (crew.opponent === live.opponent ? crew.hostility : 0));
	const restarted = roundTrip(committed);
	expect(restarted.committedCrew?.[0]?.resolution.leaderId).toBe('kite');
	const damaged = checkpointDeployment(restarted, 74, 0);
	const won = settleContract(damaged, true);
	const aborted = abandonContract(damaged);
	expect(aborted.lastOperationDay?.[0]?.aborted).toBe(true);
	expect(won.lastOperationDay?.[0]?.won).toBe(true);
	const liveFee = Math.round(live.reward / 4);
	expect(won.lastOperationDay?.[0]?.payout).toBe(live.reward + liveFee);
	expect(won.lastOperationDay?.[0]?.fieldLead).toEqual({ pilotId: 'player', fee: liveFee });
	expect(aborted.lastOperationDay?.[0]?.fieldLead).toEqual({ pilotId: 'player', fee: 0 });
	expect(aborted.lastOperationDay?.[1]?.contract.id).toBe(crew.id);
	const crewReport = won.lastOperationDay?.[1];
	if (!crewReport?.won) throw new Error('Mixed-day fixture should include a successful crew sortie');
	expect(crewReport.payout).toBe(crew.reward);
	expect(crewReport.fieldLead).toEqual({ pilotId: 'kite', fee: Math.round(crew.reward / 4) });
	expect(aborted.lastOperationDay?.[1]?.fieldLead).toEqual(crewReport.fieldLead);
	expect(aborted.lastOperationDay?.[1]?.crew).toEqual(won.lastOperationDay?.[1]?.crew);
	expect(aborted.lastOperationDay?.[1]?.squad).toEqual(won.lastOperationDay?.[1]?.squad);
	for (const result of [won, aborted]) {
		expect(result.lastOperationDay).toHaveLength(2);
		expect(getOwnedMech(result, 'kestrel')?.integrity).toBe(74);
		expect(getOwnedMech(result, 'kestrel-c')?.integrity).toBe(100);
		expect(result.day).toBe(ready.day + 1);
		expect(result.workOrders).toHaveLength(0);
		const saved = roundTrip(result);
		expect(saved.lastOperationDay).toEqual(result.lastOperationDay);
		const history = missionHistory(saved);
		expect(history).toHaveLength(2);
		expect(history[0]).toMatchObject({ outcome: result === won ? 'won' : 'aborted', contract: { id: live.id } });
		expect(history[0]?.lead).toBeUndefined();
		expect(history[1]).toMatchObject({ outcome: 'won', contract: { id: crew.id }, lead: { pilotId: 'kite', wins: 1 }, crew: crewReport.crew });
		// Three Kestrels, a Warden, two hired pilots and three pods share one bill.
		expect(saved.credits).toBe(ready.credits - fees + (result.lastOperationDay?.reduce(function (total, report) { return total + report.payout; }, 0) ?? 0) - 4950);
		expect(abandonContract(saved)).toBe(saved);
	}
});

test('a crew-only day saves every result and keeps the commander benched for the next plan', function () {
	const company = withPilots(withRigs(withPods({ ...createCampaign(317, 'career'), credits: 25_000 }, 2), 'kestrel-b'), 'flint', 'kite');
	const [first, second] = getContracts(company);
	if (!first || !second) throw new Error('Missing local contracts');
	const lineup = assignOperationSlot(company, undefined, 0, { pilotId: 'flint', frameId: 'kestrel' });
	const staged = assignOperationSlot(stageOperation(stageOperation(lineup, first.id), second.id), second.id, 0, { pilotId: 'kite', frameId: 'kestrel-b' });
	const saved = roundTrip(commitOperations(staged));
	expect(saved.active).toBeUndefined();
	expect(saved.deployed).toBeUndefined();
	expect(saved.day).toBe(company.day + 1);
	expect(saved.boardRevision).toBe(company.boardRevision + 1);
	expect(saved.completed + saved.failed).toBe(2);
	expect(saved.lastOperationDay).toHaveLength(2);
	expect(saved.lastOperationDay?.every(function (report) { return report.crew && report.payout === (report.won ? report.contract.reward : 0); })).toBe(true);
	expect(saved.lastOperationDay?.every(function (report) { return report.fieldLead?.fee === (report.won ? Math.round(report.contract.reward / 4) : 0); })).toBe(true);
	expect(getPilotStats(saved, 'flint').wins).toBe(Number(saved.lastOperationDay?.find(function (report) { return report.contract.id === first.id; })?.won));
	expect(saved.preferredLineup?.[0]).toEqual({ pilotId: 'flint', frameId: 'kestrel' });
});

test('a pod can carry only one staged squad and committed transport reservations survive reload', function () {
	const company = withPilots(withRigs({ ...createCampaign(317, 'career'), credits: 25_000 }, 'kestrel-b'), 'kite');
	const [first, second] = getContracts(company);
	if (!first || !second) throw new Error('Expected two local contracts');
	const lineup = assignOperationSlot(stageOperation(stageOperation(company, first.id), second.id), second.id, 0, { pilotId: 'kite', frameId: 'kestrel-b' });
	expect(assignOperationTransports(lineup, second.id, ['transport-1'])).toBe(lineup);
	expect(commitOperations(lineup)).toBe(lineup);
	const released = assignOperationTransports(removeOperation(lineup, first.id), second.id, ['transport-1']);
	expect(reviewOperations(released).issues).toEqual([]);
	const paired = withPods(lineup, 2);
	const assigned = assignOperationTransports(paired, second.id, ['transport-2']);
	const launched = roundTrip(commitOperations(assigned));
	expect(launched.liveTransportIds).toEqual(['transport-1']);
	expect(launched.committedCrew?.[0]?.transportIds).toEqual(['transport-2']);
	expect(parseSavedCompany({ ...launched, liveTransportIds: ['transport-2'] })).toBeUndefined();
	const returned = abandonContract(launched);
	expect(returned.liveTransportIds).toBeUndefined();
	expect(returned.lastOperationDay?.map(function (report) { return report.transportIds; })).toEqual([['transport-1'], ['transport-2']]);
});

test('a reloaded mixed-carrier day settles remote rig damage and lead service on the owning ship exactly once', function () {
	const company = withPilots(withRigs(withPods(monthEnd(), 3), 'kestrel-b', 'warden'), 'flint', 'kite');
	const commissioned = commissionCarrier({ ...company, leadWins: { kite: COMMAND_LEAD_WINS }, pilotWins: { kite: COMMAND_LEAD_WINS } }, 'kite');
	const id = commissioned.carriers?.[0]?.id;
	if (!id) throw new Error('Carrier not commissioned');
	let fleet = transferShipFunds(commissioned, id, 'grant', 5_000);
	for (const asset of [{ kind: 'rig', id: 'kestrel-b' }, { kind: 'rig', id: 'warden' }, { kind: 'pilot', id: 'flint' },
		{ kind: 'transport', id: 'transport-2' }, { kind: 'transport', id: 'transport-3' }] as const) {
		fleet = transferAsset(fleet, 'wayfarer', id, asset);
	}
	const [live, crew] = getContracts(fleet);
	if (!live || !crew) throw new Error('Missing jobs');
	const staged = stageOperation(stageOperation(fleet, live.id), crew.id, id);
	expect(stageOperation(staged, crew.id)).toBe(staged);
	const lead = assignOperationSlot(staged, crew.id, 0, { pilotId: 'kite', frameId: 'warden' });
	const assigned = assignOperationSlot(lead, crew.id, 1, { pilotId: 'flint', frameId: 'kestrel-b' });
	expect(assignOperationSlot(assigned, crew.id, 1, { pilotId: 'player', frameId: 'kestrel' })).toBe(assigned);
	expect(reviewOperations(assigned).issues).toEqual([]);
	const committed = commitOperations(assigned);
	const restored = parseSavedCompany(JSON.parse(JSON.stringify(committed)));
	if (!restored || !restored.committedCrew?.[0]) throw new Error('Remote committed sortie did not reload');
	expect(restored.committedCrew[0].shipId).toBe(id);
	expect(parseSavedCompany({ ...restored, committedCrew: [{ ...restored.committedCrew[0], shipId: 'wayfarer' }] })).toBeUndefined();
	const returned = abandonContract(restored);
	const remote = carrierCompany(returned, id);
	expect(restored.committedCrew[0].resolution.squad.some(function (member) { return member.integrity < member.startingIntegrity; })).toBe(true);
	expect(returned.lastOperationDay?.map(function (report) { return [report.shipId, report.won]; })).toEqual([['wayfarer', false], [id, true]]);
	for (const member of restored.committedCrew[0].resolution.squad) {
		expect(remote?.fleet.find(function (rig) { return rig.frameId === member.frameId; })?.integrity).toBe(member.integrity);
		expect(returned.fleet.some(function (rig) { return rig.frameId === member.frameId; })).toBe(false);
	}
	expect(returned.leadWins).toEqual({ kite: COMMAND_LEAD_WINS + 1 });
	expect(returned.pilotWins).toEqual({ kite: COMMAND_LEAD_WINS + 1, flint: 1 });
	const reloaded = roundTrip(returned);
	expect(reloaded.lastOperationDay).toEqual(returned.lastOperationDay);
	expect(abandonContract(reloaded)).toBe(reloaded);
});
