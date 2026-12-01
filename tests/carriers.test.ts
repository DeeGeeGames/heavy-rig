import { transferShipFunds } from '../src/ship-finances';
import { expect, test } from 'bun:test';
import { createCampaign, parseSavedCompany, type Campaign } from '../src/campaign';
import { commissionCarrier, transferAsset, updateCarrier } from '../src/carriers';
import { availableWeapons, buyFrame, buyTransport, queueRefit, queueRepair } from '../src/company';
import { exportCompanyBackup, importCompanyBackup } from '../src/company-saves';
import { dismissPilot } from '../src/pilots';
import { withPilots, withWeapons } from './company-fixture';

const commission = function (): Campaign {
	const campaign = withPilots({ ...createCampaign(0), credits: 90_000, pilotWins: { flint: 5, kite: 3 }, leadWins: { flint: 3 } }, 'flint', 'kite');
	expect(commissionCarrier(campaign, 'kite')).toBe(campaign);
	const next = commissionCarrier(campaign, 'flint');
	expect(next.credits).toEqual(campaign.credits - 25_000);
	expect(next.carriers?.[0]?.pilots).toEqual(['flint']);
	expect(next.pilots).toEqual(['player', 'kite']);
	expect(commissionCarrier(next, 'flint')).toBe(next);
	return next;
};

test('asset transfers conserve fitted and unreserved inventory, experience and hull identity through backup import', function () {
	const start = withWeapons(commission(), 'machine-gun:t1', 'machine-gun');
	const damaged = { ...start, fleet: start.fleet.map(function (rig) { return { ...rig, integrity: 51.5 }; }) };
	const rig = damaged.fleet[0];
	if (!rig) throw new Error('Missing starter rig');
	const withRig = transferAsset(damaged, 'wayfarer', 'carrier-1', { kind: 'rig', id: rig.frameId });
	const withWeapon = transferAsset(withRig, 'wayfarer', 'carrier-1', { kind: 'weapon', id: 'machine-gun:t1' });
	const withPod = transferAsset(withWeapon, 'wayfarer', 'carrier-1', { kind: 'transport', id: 'transport-1' });
	const equipped = transferAsset(withPod, 'wayfarer', 'carrier-1', { kind: 'pilot', id: 'kite' });
	const backup = exportCompanyBackup({ slot: 'campaign', company: equipped, token: undefined, recovered: false });
	const restored = importCompanyBackup(backup ?? '')?.company;
	if (!restored) throw new Error('Equipped carrier backup failed to import');
	expect(restored.fleet).toEqual([]);
	const replenished = buyFrame(restored, 'warden');
	expect(replenished.selectedFrame).toBe('warden');
	expect(parseSavedCompany(replenished)?.fleet).toEqual(replenished.fleet);
	expect(restored.pilotWins).toEqual({ flint: 5, kite: 3 });
	expect(restored.inventory['machine-gun:t1']).toBe(0);
	expect(availableWeapons(restored, 'machine-gun')).toBe(1);
	const remote = restored.carriers?.[0];
	if (!remote) throw new Error('Missing destination carrier');
	expect(remote.fleet).toEqual([rig]);
	expect(remote.pilots).toEqual(['flint', 'kite']);
	expect(remote.transports).toEqual(start.transports);
	expect(availableWeapons(remote, 'machine-gun:t1')).toBe(1);
	expect(availableWeapons(remote, 'machine-gun')).toBe(0);
	const fitted = updateCarrier(restored, 'carrier-1', function (local) { return queueRefit(local, rig.frameId, ['machine-gun:t1', 'machine-gun']); });
	expect(transferAsset(fitted, 'carrier-1', 'wayfarer', { kind: 'weapon', id: 'machine-gun:t1' })).toBe(fitted);
	expect(transferAsset(fitted, 'carrier-1', 'wayfarer', { kind: 'rig', id: rig.frameId })).toBe(fitted);
	expect(transferAsset(restored, 'carrier-1', 'wayfarer', { kind: 'pilot', id: 'flint' })).toBe(restored);
	expect(updateCarrier(restored, 'carrier-1', function (local) { return dismissPilot(local, 'flint'); })).toBe(restored);
	expect(transferAsset(restored, 'carrier-1', 'wayfarer', { kind: 'rig', id: rig.frameId }).fleet).toEqual([rig]);
	expect(parseSavedCompany({ ...restored, transports: start.transports })).toBeUndefined();
});

test('separate manifests allocate globally unique copies and reject transfer while traveling, distant or over capacity', function () {
	const start = transferShipFunds(commission(), 'carrier-1', 'grant', 35_000);
	const equipped = updateCarrier(start, 'carrier-1', function (local) { return buyTransport(buyFrame(local, 'kestrel'), 'dropship'); });
	const remote = equipped.carriers?.[0];
	if (!remote) throw new Error('Expected purchased hulls');
	expect(remote.fleet[0]?.frameId).toBe('kestrel#2');
	expect(remote.transports[0]?.id).toBe('transport-2');
	const again = buyFrame(equipped, 'kestrel');
	expect(again.fleet.at(-1)?.frameId).toBe('kestrel#3');
	expect(again.fleet).toHaveLength(2);
	const asset = { kind: 'transport', id: 'transport-1' } as const;
	const distant = { ...equipped, carriers: [{ ...remote, planetId: 'cinder' as const }] };
	expect(transferAsset(distant, 'wayfarer', 'carrier-1', asset)).toBe(distant);
	const moving = { ...equipped, carriers: [{ ...remote, transit: { destination: 'cinder' as const, remainingDays: 2, fare: 250 } }] };
	expect(transferAsset(moving, 'wayfarer', 'carrier-1', asset)).toBe(moving);
	const full = updateCarrier(equipped, 'carrier-1', function (local) { return buyTransport(buyTransport(local, 'dropship'), 'dropship'); });
	expect(transferAsset(full, 'wayfarer', 'carrier-1', asset)).toBe(full);
	const repairs = updateCarrier(full, 'carrier-1', function (local) { return queueRepair(local, 'kestrel#2'); });
	expect(transferAsset(repairs, 'carrier-1', 'wayfarer', { kind: 'rig', id: 'kestrel#2' })).toBe(repairs);
	expect(parseSavedCompany(JSON.parse(JSON.stringify(repairs)))?.carriers?.[0]?.workOrders).toEqual(repairs.carriers?.[0]?.workOrders);
});

test('a qualified lead on a different front receives their new carrier locally, paid from company funds', function () {
	const aboard = transferAsset(commission(), 'wayfarer', 'carrier-1', { kind: 'pilot', id: 'kite' });
	const station = { ...aboard, leadWins: { flint: 3, kite: 3 }, carriers: aboard.carriers?.map(function (ship) { return { ...ship, planetId: 'cinder' as const }; }) ?? [] };
	const result = commissionCarrier(station, 'kite');
	expect(result.credits).toBe(station.credits - 25_000);
	expect(result.carriers?.[0]?.pilots).toEqual(['flint']);
	expect(result.carriers?.[1]).toMatchObject({ commanderId: 'kite', pilots: ['kite'], planetId: 'cinder' });
	expect(result.planetId).toBe('meridian');
	expect(parseSavedCompany(JSON.parse(JSON.stringify(result)))?.carriers).toEqual(result.carriers);
});
