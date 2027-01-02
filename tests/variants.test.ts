import { getFrameOffer } from '../src/market';
import { rigFrameId } from '../src/rigs';
import { expect, test } from 'bun:test';
import { createFireGroups, GROUPS } from '../src/fire-groups';
import { acceptContract, abandonContract, createCampaign, getContracts, parseCampaign, type Campaign } from '../src/campaign';
import { advanceDays, assignRig, beginDeployment, buyFrame, buyWeapon, canRefit, checkpointDeployment, getOwnedMech, isFrameId, queueRefit, queueRepair, selectFrame } from '../src/company';
import { frameWeight, loadedMounts } from '../src/combat-resources';
import { CHASSIS_IDS, PLAYABLE_FRAMES, getFrame } from '../src/frames';
import { canEquipWeapon, createStarterLoadout, getHardpoints, isFrameLoadout } from '../src/hardpoints';
import { createMissionState } from '../src/simulation';

const accept = function (campaign: Campaign): Campaign {
	const contract = getContracts(campaign)[0];
	if (!contract) throw new Error('Missing contract fixture');
	return acceptContract(campaign, contract.id);
};

test('all eleven playable chassis each offer three distinct variants with legal starter equipment', function () {
	expect(PLAYABLE_FRAMES).toHaveLength(33);
	expect(new Set(PLAYABLE_FRAMES.map(function (frame) { return frame.id; })).size).toBe(33);
	for (const chassisId of CHASSIS_IDS) {
		const variants = PLAYABLE_FRAMES.filter(function (frame) { return frame.chassisId === chassisId; });
		expect(variants.map(function (frame) { return frame.variant; })).toEqual(['A', 'B', 'C']);
		expect(variants[0]?.id).toBe(chassisId);
		for (const frame of variants) {
			expect(isFrameId(frame.id)).toBe(true);
			expect(isFrameLoadout(frame.id, createStarterLoadout(frame.id))).toBe(true);
			expect(frame.price).toBeGreaterThan(0);
			const stock = loadedMounts(createStarterLoadout(frame.id));
			const groups = createFireGroups(frame.id, stock);
			expect(new Set(GROUPS.flatMap(groups.members))).toEqual(new Set(stock.keys()));
		}
	}
	expect(isFrameId('kestrel-a')).toBe(false);
	expect(isFrameId('rook-d')).toBe(false);
});

test('Blackstep variants keep the roof and both forearms model-locked across equipment tiers', function () {
	const fits = [
		['blackstep', ['autocannon', 'ppc', 'ppc', 'machine-gun', 'machine-gun'], ['machine-gun', 'laser', 'laser', 'scattergun', 'laser']],
		['blackstep-b', ['autocannon', 'cluster-rockets-6', 'cluster-rockets-6'], ['machine-gun', 'cluster-missiles-6', 'stream-rockets-6']],
		['blackstep-c', ['autocannon', 'laser', 'machine-gun', 'machine-gun', 'machine-gun', 'stream-rockets', 'stream-rockets'], ['machine-gun', 'ppc', 'autocannon', 'autocannon', 'laser', 'stream-missiles', 'cluster-rockets']],
	] as const;
	for (const [frame, stock, rejected] of fits) {
		expect(getHardpoints(frame).slice(0, 3).map(function (mount) { return mount.id; })).toEqual(['roof', 'left-arm', 'right-arm']);
		expect(createStarterLoadout(frame)).toEqual([...stock]);
		for (const [slot, weapon] of stock.entries()) expect(canEquipWeapon(frame, slot, `${weapon}:t1`)).toBe(true);
		for (const [slot, weapon] of rejected.entries()) expect(canEquipWeapon(frame, slot, weapon)).toBe(false);
	}
});

test('compact mounts enforce their equipment limits while full banks support the intended families', function () {
	for (const frame of ['kestrel-b', 'longbow-b'] as const) {
		expect(canEquipWeapon(frame, 1, 'laser')).toBe(true);
		expect(canEquipWeapon(frame, 1, 'ppc')).toBe(false);
	}
	for (const [frame, slot] of [['kestrel-c', 1], ['longbow-c', 1], ['rook', 2], ['rook-b', 2], ['rook-c', 2]] as const) {
		for (const weapon of ['stream-missiles', 'cluster-missiles', 'stream-rockets', 'cluster-rockets'] as const) {
			expect(canEquipWeapon(frame, slot, weapon)).toBe(true);
			expect(canEquipWeapon(frame, slot, `${weapon}-4`)).toBe(false);
			expect(canEquipWeapon(frame, slot, `${weapon}-6`)).toBe(false);
		}
	}
	for (const frame of ['kestrel', 'kestrel-b', 'kestrel-c'] as const) expect(canEquipWeapon(frame, 0, 'autocannon')).toBe(false);
	expect(canEquipWeapon('warden-b', 2, 'ppc')).toBe(true);
	expect(canEquipWeapon('warden-b', 3, 'laser')).toBe(true);
	expect(canEquipWeapon('warden-b', 3, 'cluster-rockets')).toBe(false);
	expect(canEquipWeapon('warden-c', 2, 'ppc')).toBe(true);
	expect(canEquipWeapon('warden-c', 3, 'cluster-rockets-6')).toBe(true);
	expect(canEquipWeapon('maul-b', 1, 'autocannon')).toBe(true);
	expect(canEquipWeapon('maul-c', 1, 'ppc')).toBe(true);
	expect(canEquipWeapon('morrow-b', 0, 'laser')).toBe(true);
	expect(canEquipWeapon('morrow-b', 1, 'ppc')).toBe(true);
	expect(canEquipWeapon('morrow-c', 0, 'ppc')).toBe(true);
	expect(canEquipWeapon('morrow-c', 1, 'cluster-missiles-6')).toBe(true);
});

test('Longbow auxiliary structure costs mass and mobility even with the secondary weapon removed', function () {
	const primary = loadedMounts(['ppc']);
	const standard = frameWeight('longbow', primary);
	const auxiliary = frameWeight('longbow-c', loadedMounts(['ppc', null]));
	expect(auxiliary.total - standard.total).toBe(3);
	expect(auxiliary.speed).toBeLessThan(standard.speed);
	expect(getFrame('longbow-b').mass - getFrame('longbow').mass).toBe(3);
	expect(getFrame('longbow-c').recommendedMass).toBe(getFrame('longbow').recommendedMass);
});

test('separately purchased variants preserve independent equipment, reserves, damage and workshop orders', function () {
	const first = buyFrame({ ...createCampaign(8), credits: 50000 }, 'kestrel-b');
	const purchased = buyFrame(first, 'kestrel-c');
	const company = buyWeapon({ ...buyWeapon(purchased, 'stream-rockets'), companyReputation: 1_000 }, 'laser:t1');
	expect(company.fleet.map(function (mech) { return mech.frameId; })).toEqual(['kestrel', 'kestrel-b', 'kestrel-c']);
	expect(company.inventory['machine-gun']).toBe(4);
	expect(getOwnedMech(buyFrame(company, 'kestrel-b'), 'kestrel-b#2')?.loadout).toEqual(getFrameOffer(company, 'kestrel-b').loadout);
	const queued = queueRefit(queueRefit(company, 'kestrel-b', ['machine-gun', 'laser:t1'], [300, 0]), 'kestrel-c', ['machine-gun', 'stream-rockets'], [400, 45]);
	expect(queued.workOrders).toHaveLength(2);
	const complete = advanceDays(parseCampaign(JSON.stringify(queued)), 1);
	expect(getOwnedMech(complete, 'kestrel-b')?.reserves).toEqual([300, 0]);
	expect(getOwnedMech(complete, 'kestrel-c')?.reserves).toEqual([400, 45]);
	const deployed = beginDeployment(accept(assignRig(selectFrame(complete, 'kestrel-b'), 0, 'kestrel-b')));
	expect(deployed.deployed?.frameId).toBe('kestrel-b');
	const damaged = checkpointDeployment(deployed, 23, 1);
	expect(getOwnedMech(damaged, 'kestrel-b')?.integrity).toBe(23);
	expect(getOwnedMech(damaged, 'kestrel-c')?.integrity).toBe(getFrameOffer(first, 'kestrel-c').integrity);
	expect(getOwnedMech(damaged, 'kestrel')?.integrity).toBe(100);
	const returned = abandonContract(parseCampaign(JSON.stringify(damaged)));
	const repairing = queueRepair(returned, 'kestrel-b');
	expect(canRefit(repairing, 'kestrel-c', ['machine-gun', null])).toBe(true);
	const bothOrders = queueRefit(repairing, 'kestrel-c', ['machine-gun', null]);
	expect(bothOrders.workOrders.map(function (order) { return order.frameId; })).toEqual(['kestrel-b', 'kestrel-c']);
	expect(parseCampaign(JSON.stringify(bothOrders))).toEqual(bothOrders);
	const contract = deployed.active; const mech = getOwnedMech(complete, 'kestrel-c');
	if (!contract || !mech) throw new Error('Missing variant fixture');
	const combat = createMissionState(contract, { frame: rigFrameId(mech.frameId), loadout: mech.loadout, reserves: mech.reserves });
	expect(combat.frame).toBe('kestrel-c');
	expect(combat.loadout.map(function (mount) { return [mount.slot, mount.weapon, mount.rounds]; })).toEqual([[0, 'machine-gun', 400], [1, 'stream-rockets', 45]]);
});
