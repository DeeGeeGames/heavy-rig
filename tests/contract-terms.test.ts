import { deploymentFee } from '../src/deployment-fees';
import { expect, test } from 'bun:test';
import { ensureContractBoard, abandonContract, commitOperations, createCampaign, fieldLeadFee, getContracts, parseSavedCompany, settleContract, stageOperation, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset } from '../src/carriers';
import { advanceDays, availableWeapons, checkpointDeployment, deploymentIssue, MAX_INVENTORY, queueWorkshop, quoteRigSale } from '../src/company';
import { addRecoveredRig, setContractTerms } from '../src/contract-terms';
import { salvageBuild, generateMissionField, missionHostileCount, mobileOpposition } from '../src/missions';
import { rigFrameId, type Enhancement } from '../src/rigs';
import { shipAccount, transferShipFunds } from '../src/ship-finances';
import { CARRIER_RIG_BERTHS } from '../src/transports';
import { gearValue, newPlan } from '../src/workshop';
import { withPilots, withPods, withRigs } from './company-fixture';

const reload = function (campaign: Campaign): Campaign {
	const result = parseSavedCompany(JSON.parse(JSON.stringify(campaign)));
	if (!result) throw new Error('Negotiated operation did not survive reload');
	return result;
};

test('salvage follows the target into a usable fitted rig with a unique identity and settles once after restart', function () {
	const start = ensureContractBoard({ ...createCampaign(0, 'career'), planetId: 'system-89', companyReputation: 1200 }, 'system-89');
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
	expect(returned.fleet[1]?.build).toEqual(salvageBuild(target));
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
	expect(cashed.credits).toBe(full.credits - deploymentFee(full, full.lineup) + target.reward + fieldLeadFee(target));
});

test('recovered enhancements retain field damage and cannot yield spare copies when scrapped', function () {
	const start = ensureContractBoard({ ...createCampaign(12, 'career'), planetId: 'system-131', companyReputation: 10_000 }, 'system-131');
	const target = getContracts(start).find(function (job) { return job.kind === 'assassination' && job.tier === 7; });
	const build = target && salvageBuild(target);
	if (!target || !build || build.equipment.length < 2) throw new Error('Missing outfitted target');
	const launched = commitOperations(setContractTerms(stageOperation(start, target.id), target.id, 'salvage'));
	const damaged = { ...build, equipment: build.equipment.map(function (item, index): Enhancement {
		return { ...item, condition: index === 0 ? 'damaged' : 'destroyed' };
	}) };
	const intact = settleContract(launched, true);
	const recovered = reload(settleContract(launched, true, undefined, false, damaged));
	const rig = recovered.fleet[1], survivor = damaged.equipment[0];
	if (!rig || !survivor) throw new Error('Expected the damaged target aboard');
	expect(rig.build).toEqual(damaged);
	expect(intact.fleet[1]?.build).toEqual(build);
	expect(recovered.credits).toBe(intact.credits);
	expect(quoteRigSale(recovered, rig.frameId)?.extras).toBe(Math.floor(gearValue(survivor) / 2));
	expect(settleContract(recovered, true)).toBe(recovered);
	const order = queueWorkshop(recovered, rig.frameId, { ...newPlan(rig), remove: [1], repair: [0] });
	const restored = reload(advanceDays(reload(order), 2));
	expect(restored.fleet[1]?.build).toEqual({ ...build, equipment: build.equipment.slice(0, 1) });
	expect(restored.enhancements ?? []).toEqual([]);
	expect(restored.credits).toBeLessThan(recovered.credits);
});

test('concurrent terms separate crew salvage and ship income from the commander’s new damage benefit', function () {
	const start = withPilots(withRigs(withPods({ ...createCampaign(8, 'career'), credits: 90_000, leadWins: { flint: 3 }, pilotWins: { flint: 3 } }, 2), 'warden'), 'flint');
	const commissioned = transferShipFunds(commissionCarrier(start, 'flint'), 'carrier-1', 'grant', 1000);
	const staffed = transferAsset(transferAsset(commissioned, 'wayfarer', 'carrier-1', { kind: 'rig', id: 'warden' }), 'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-2' });
	const stationed: Campaign = { ...staffed, fleet: staffed.fleet.map(function (rig) { return { ...rig, integrity: 80 }; }),
		carriers: staffed.carriers?.map(function (ship) { return { ...ship, planetId: 'iolith' as const }; }) ?? [] };
	const [home] = getContracts(stationed);
	const away = getContracts(stationed, 'iolith').find(function (job) { return job.tier === 1 && job.kind === 'demolition'; });
	if (!away || !home) throw new Error('Missing postings');
	const staged = stageOperation(stageOperation(stationed, home.id), away.id, 'carrier-1');
	const negotiated = setContractTerms(setContractTerms(staged, away.id, 'salvage'), home.id, 'cover');
	const launched = reload(commitOperations(reload(negotiated)));
	const result = reload(settleContract(checkpointDeployment(launched, 70, 2), true));
	const [local, remote] = result.lastOperationDay ?? [];
	expect(local?.termsReceipt).toEqual({ kind: 'cover', reimbursement: 120 });
	expect(result.credits).toBe(stationed.credits - deploymentFee(stationed, stationed.lineup) + Math.round(home.reward * .85) + 120 + fieldLeadFee(home));
	expect(remote?.termsReceipt).toEqual({ kind: 'gear', weapon: 'machine-gun' });
	expect(result.inventory).toEqual(stationed.inventory);
	expect(result.carriers?.[0]?.inventory['machine-gun']).toBe((stationed.carriers?.[0]?.inventory['machine-gun'] ?? 0) + 1);
	expect(shipAccount(result, 'carrier-1')?.cash).toBe(1000 + away.reward - 325 - (shipAccount(result, 'carrier-1')?.current.expenses.deployment ?? 0));
	expect(availableWeapons(result, 'machine-gun')).toBe(0);
	const crewOnly = reload(commitOperations(setContractTerms(stageOperation(stationed, away.id, 'carrier-1'), away.id, 'salvage')));
	expect(crewOnly.lastResult).toEqual(remote);
	expect(crewOnly.credits).toBe(stationed.credits);
});

test('a pre-Sidelifter Fireguard posting still settles and reloads with its original auxiliary battery salvage', function () {
	const current = ensureContractBoard({ ...createCampaign(41, 'career'), planetId: 'system-69', companyReputation: 10_000 }, 'system-69');
	const start = reload({ ...current, contractBoards: current.contractBoards.map(function (board) {
		return { ...board, slots: board.slots.map(function (slot) {
			if (!('id' in slot)) return slot;
			const legacy = { ...slot };
			delete legacy.rosterVersion;
			return legacy;
		}) };
	}) });
	const posting = getContracts(start).find(function (job) { return job.kind === 'clearance' && job.tier === 7; });
	if (!posting) throw new Error('Missing Fireguard posting');
	const staged = setContractTerms(stageOperation(start, posting.id), posting.id, 'salvage');
	const returned = reload(settleContract(commitOperations(staged), true));
	// Restoring a previous save validates both the original gear receipt and payout.
	expect(returned.lastResult).toMatchObject({ payout: 3240, termsReceipt: { kind: 'gear', weapon: 'stream-rockets:t3' } });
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

test('Defense salvage matches the scout arriving after the opening column', function () {
	const start = ensureContractBoard({ ...createCampaign(2, 'career'), planetId: 'system-60', companyReputation: 1200 }, 'system-60');
	const defense = getContracts(start).find(function (job) { return job.kind === 'defend' && job.tier === 3; });
	if (!defense) throw new Error('Missing Defense contract');
	const staged = setContractTerms(stageOperation(start, defense.id), defense.id, 'salvage');
	const returned = reload(settleContract(commitOperations(staged), true));
	expect(returned.lastResult?.termsReceipt).toEqual({ kind: 'rig', rigId: 'kestrel#2', integrity: 34 });
	const wave = Array.from({ length: missionHostileCount(defense) }, function (_, index) { return mobileOpposition(defense, index); });
	expect(wave[0]?.kind).toBe('helicopter');
	expect(wave.some(function (unit) { return unit.frameId === 'kestrel'; })).toBe(true);
});

test('a paid Defense salvage receipt from the larger assault still reloads at its original price', function () {
	const start = ensureContractBoard({ ...createCampaign(2654435761, 'career'), planetId: 'system-48', companyReputation: 18000 }, 'system-48');
	const defense = getContracts(start).find(function (job) { return job.kind === 'defend' && job.tier === 6; });
	if (!defense) throw new Error('Missing Defense contract');
	// The original board quoted 3,840 CR plus 960 CR for fighting on hostile ground.
	const prior: Campaign = { ...start, contractBoards: start.contractBoards.map(function (board) {
		return { ...board, slots: board.slots.map(function (slot) {
			if (!('id' in slot) || slot.id !== defense.id) return slot;
			return { ...slot, reward: 4800, risk: { zone: 'hostile' as const, hazardPay: 960 } };
		}) };
	}) };
	const staged = setContractTerms(stageOperation(reload(prior), defense.id), defense.id, 'salvage');
	const returned = reload(settleContract(commitOperations(staged), true));
	expect(returned.lastResult?.termsReceipt).toEqual({ kind: 'gear', weapon: 'laser:t2' });
	expect(returned.lastResult?.payout).toBe(3060);
});
