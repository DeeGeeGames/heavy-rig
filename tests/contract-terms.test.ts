import { expect, test } from 'bun:test';
import { abandonContract, commitOperations, createCampaign, fieldLeadFee, getContracts, parseSavedCompany, settleContract, stageOperation, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset } from '../src/carriers';
import { availableWeapons, checkpointDeployment, deploymentIssue, MAX_INVENTORY } from '../src/company';
import { addRecoveredRig, setContractTerms } from '../src/contract-terms';
import { generateMissionField, missionHostileCount, mobileOpposition } from '../src/missions';
import { rigFrameId } from '../src/rigs';
import { shipAccount } from '../src/ship-finances';
import { CARRIER_RIG_BERTHS } from '../src/transports';
import { withPilots, withPods, withRigs } from './company-fixture';

const reload = function (campaign: Campaign): Campaign {
	const result = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!result) throw new Error('Negotiated operation did not survive reload');
	return result;
};

test('salvage follows the target into a usable fitted rig with a unique identity and settles once after restart', function () {
	const start = { ...createCampaign(25, 'career'), companyReputation: 1200 };
	const target = getContracts(start).find(function (job) { return job.kind === 'assassination' && job.tier === 3; });
	if (!target) throw new Error('Missing priority target');
	const staged = reload(setContractTerms(stageOperation(start, target.id), target.id, 'salvage'));
	expect(staged.operations?.[0]?.contract).toEqual(target);
	const launched = reload(commitOperations(staged));
	expect(setContractTerms(launched, target.id, 'cover')).toBe(launched);
	expect(parseSavedCompany({ ...launched, liveTerms: 'unlimited' })).toBeUndefined();
	const returned = reload(settleContract(launched, true));
	const receipt = returned.lastResult?.termsReceipt;
	if (receipt?.kind !== 'rig') throw new Error('Expected the commander rig');
	const targetSpawn = generateMissionField(target).garrison.find(function (enemy) { return enemy.commander; });
	expect(targetSpawn?.frameId).toBe(rigFrameId(receipt.rigId));
	expect(receipt.rigId).toBe('kestrel#2');
	expect(returned.fleet[1]).toMatchObject({ frameId: receipt.rigId, integrity: receipt.integrity, loadout: ['machine-gun:t1', 'machine-gun:t1'] });
	expect(receipt.integrity).toBeLessThan(100);
	expect(deploymentIssue(returned, receipt.rigId)).toBeUndefined();
	expect(returned.inventory['machine-gun:t1']).toBe(2);
	expect(availableWeapons(returned, 'machine-gun:t1')).toBe(0);
	expect(returned.credits).toBeLessThan(start.credits + target.reward + fieldLeadFee(target));
	expect(settleContract(returned, true)).toBe(returned);
	expect(abandonContract(launched).fleet).toEqual(start.fleet);

	let full: Campaign = start;
	while (full.fleet.length < CARRIER_RIG_BERTHS) {
		const next = addRecoveredRig(full, 'wayfarer', 'kestrel', 50);
		if (next === full) throw new Error('Failed to fill berths');
		full = next;
	}
	const cashed = reload(settleContract(commitOperations(setContractTerms(stageOperation(full, target.id), target.id, 'salvage')), true));
	expect(cashed.lastResult?.termsReceipt).toEqual({ kind: 'full' });
	expect(cashed.inventory).toEqual(full.inventory);
	expect(cashed.fleet).toEqual(full.fleet);
	expect(cashed.credits).toBe(full.credits + target.reward + fieldLeadFee(target));
});

test('concurrent terms separate crew salvage and ship income from the commander’s new damage benefit', function () {
	const start = withPilots(withRigs(withPods({ ...createCampaign(1, 'career'), credits: 90_000, leadWins: { flint: 3 }, pilotWins: { flint: 3 } }, 2), 'warden'), 'flint');
	const commissioned = commissionCarrier(start, 'flint');
	const staffed = transferAsset(transferAsset(commissioned, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }), 'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	const stationed: Campaign = { ...staffed, fleet: staffed.fleet.map(function (rig) { return { ...rig, integrity: 80 }; }),
		carriers: staffed.carriers?.map(function (ship) { return { ...ship, planetId: 'system-4' as const }; }) ?? [] };
	const [home] = getContracts(stationed);
	const away = getContracts(stationed, 'system-4').find(function (job) { return job.tier === 1 && job.kind === 'demolition'; });
	if (!away || !home) throw new Error('Missing postings');
	const staged = stageOperation(stageOperation(stationed, home.id), away.id, 'carrier-1');
	const negotiated = setContractTerms(setContractTerms(staged, away.id, 'salvage'), home.id, 'cover');
	const launched = reload(commitOperations(reload(negotiated)));
	const result = reload(settleContract(checkpointDeployment(launched, 70, 2), true));
	const [local, remote] = result.lastOperationDay ?? [];
	expect(local?.termsReceipt).toEqual({ kind: 'cover', reimbursement: 120 });
	expect(result.credits).toBe(stationed.credits + Math.round(home.reward * .85) + 120 + fieldLeadFee(home));
	expect(remote?.termsReceipt).toEqual({ kind: 'gear', weapon: 'machine-gun' });
	expect(result.inventory).toEqual(stationed.inventory);
	expect(result.carriers?.[0]?.inventory['machine-gun']).toBe((stationed.carriers?.[0]?.inventory['machine-gun'] ?? 0) + 1);
	expect(shipAccount(result, 'carrier-1')?.cash).toBe(away.reward - 325);
	expect(availableWeapons(result, 'machine-gun')).toBe(0);
	const crewOnly = reload(commitOperations(setContractTerms(stageOperation(stationed, away.id, 'carrier-1'), away.id, 'salvage')));
	expect(crewOnly.lastResult).toEqual(remote);
	expect(crewOnly.credits).toBe(stationed.credits);
});

test('a settled Fireguard salvage agreement survives the addition of cheek guns and rocket pods', function () {
	const reputation = { freeholds: 10, accord: 0, combine: 0 };
	const start = { ...createCampaign(0, 'career'), companyReputation: 10_000, reputation, boardReputation: reputation };
	const posting = getContracts(start).find(function (job) { return job.kind === 'clearance' && job.tier === 7; });
	if (!posting) throw new Error('Missing Fireguard posting');
	const staged = setContractTerms(stageOperation(start, posting.id), posting.id, 'salvage');
	const returned = reload(settleContract(commitOperations(staged), true));
	// Restoring a previous save validates both the original gear receipt and payout.
	expect(returned.lastResult).toMatchObject({ payout: 5098, termsReceipt: { kind: 'gear', weapon: 'laser:t3' } });
});

test('full stores never lose cash or duplicate gear, and choosing cash restores the original agreement', function () {
	const company = createCampaign(1, 'career');
	const [contract] = getContracts(company);
	if (!contract) throw new Error('Missing local posting');
	const start = { ...company, inventory: { ...company.inventory, 'machine-gun': MAX_INVENTORY } };
	const staged = stageOperation(start, contract.id);
	const salvage = setContractTerms(staged, contract.id, 'salvage');
	const cash = setContractTerms(salvage, contract.id, undefined);
	const expected = settleContract(commitOperations(staged), true);
	expect(settleContract(commitOperations(reload(cash)), true)).toEqual(expected);
	const result = reload(settleContract(commitOperations(salvage), true));
	expect(result.lastResult?.termsReceipt).toEqual({ kind: 'full' });
	expect(result.credits).toBe(expected.credits);
	expect(result.inventory).toEqual(start.inventory);
});

test('a pre-rebalance Defense salvage receipt still matches the scout arriving after the helicopters', function () {
	const start = { ...createCampaign(9, 'career'), companyReputation: 1200 };
	const defense = getContracts(start).find(function (job) { return job.kind === 'defend' && job.tier === 3; });
	if (!defense) throw new Error('Missing Defense contract');
	const staged = setContractTerms(stageOperation(start, defense.id), defense.id, 'salvage');
	const returned = reload(settleContract(commitOperations(staged), true));
	expect(returned.lastResult?.termsReceipt).toEqual({ kind: 'rig', rigId: 'kestrel#2', integrity: 35 });
	const wave = Array.from({ length: missionHostileCount(defense) }, function (_, index) { return mobileOpposition(defense, index); });
	expect(wave[0]?.kind).toBe('helicopter');
	expect(wave.some(function (unit) { return unit.frameId === 'kestrel'; })).toBe(true);
});
