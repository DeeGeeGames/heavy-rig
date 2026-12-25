import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createSteamCompanySaves } from '../desktop/steam-company-saves';
import { createCampaign } from '../src/campaign';
import { emptyCompanySlot, exportCompanyBackup, steamCompanyStore, type CompanySlot } from '../src/company-saves';

const first = '76561198027391269';
const second = '76561198027391270';
const token = function (slot: CompanySlot, seed: number): string {
	const value = exportCompanyBackup({ ...emptyCompanySlot(slot), company: createCampaign(seed, slot) });
	if (!value) throw new Error('Missing company fixture.');
	return value;
};
const withProfile = function (check: (profile: string) => void) {
	const profile = mkdtempSync(join(tmpdir(), 'heavy-rig-company-test-'));
	try { check(profile); } finally { rmSync(profile, { recursive: true, force: true }); }
};
const store = function (profile: string, id: string) {
	const storage = createSteamCompanySaves(profile, id);
	if (!storage) throw new Error('Missing Steam storage for test account.');
	return storage;
};
const path = function (profile: string, id: string, slot: CompanySlot) { return join(profile, 'steam-saves', id, `${slot}.json`); };
const supply = function (file: string, value: string) {
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, value);
};

test('keeps a downloaded company and imports the other slot only for the first Steam account', function () {
	withProfile(function (profile) {
		const downloaded = token('campaign', 1);
		const legacy = { campaign: token('campaign', 2), career: token('career', 3) };
		supply(path(profile, first, 'campaign'), downloaded);
		const a = store(profile, first);
		a.migrate(legacy);
		expect(a.read('campaign')).toEqual({ status: 'ready', token: downloaded });
		expect(a.read('career')).toEqual({ status: 'ready', token: legacy.career });

		const b = store(profile, second);
		expect(b.needsMigration()).toBe(false);
		b.migrate(legacy);
		expect(b.read('campaign')).toEqual({ status: 'ready', token: null });
		expect(b.read('career')).toEqual({ status: 'ready', token: null });
		expect(b.write('career', null, token('career', 4))).toBe('saved');
		expect(a.read('career')).toEqual({ status: 'ready', token: legacy.career });

		unlinkSync(path(profile, first, 'career'));
		const reopened = store(profile, first);
		expect(reopened.needsMigration()).toBe(false);
		reopened.migrate(legacy);
		expect(reopened.read('career')).toEqual({ status: 'ready', token: null });
	});
});

test('leaves unsupported Steam files byte-identical during migration and attempted replacement', function () {
	withProfile(function (profile) {
		const campaign = createCampaign(5, 'campaign');
		const future = JSON.stringify({ format: 'heavy-rig-company', version: 1, slot: 'campaign', company: { ...campaign, version: campaign.version + 1 } });
		const file = path(profile, first, 'campaign');
		const legacy = { campaign: token('campaign', 6), career: token('career', 7) };
		const a = store(profile, first);
		supply(file, future);
		a.migrate(legacy);
		expect(a.read('campaign').status).toBe('rejected');
		expect(readFileSync(file, 'utf8')).toBe(future);
		for (const value of [future, future.replace('"version":1', '"version":99'), '{incomplete', ' '.repeat(4 * 1024 * 1024 + 1)]) {
			supply(file, value);
			expect(a.read('campaign').status).toBe('rejected');
			expect(a.write('campaign', null, legacy.campaign)).toBe('conflict');
			expect(readFileSync(file, 'utf8')).toBe(value);
		}
		const corruptEncoding = Buffer.concat([Buffer.from('{"note":"'), Buffer.from([0xff]), Buffer.from('",'), Buffer.from(legacy.campaign.slice(1))]);
		writeFileSync(file, corruptEncoding);
		expect(a.read('campaign').status).toBe('rejected');
		expect(a.write('campaign', null, legacy.campaign)).toBe('conflict');
		expect(readFileSync(file)).toEqual(corruptEncoding);
		expect(a.read('career')).toEqual({ status: 'ready', token: legacy.career });
	});
});

test('rejects stale checkpoints if the Steam file was replaced or removed after opening', function () {
	withProfile(function (profile) {
		const a = store(profile, first);
		const original = token('career', 8);
		const updated = token('career', 9);
		a.migrate({ campaign: null, career: null });
		expect(a.write('career', null, original)).toBe('saved');
		expect(a.write('career', original, updated)).toBe('saved');
		expect(a.write('career', original, original)).toBe('conflict');
		expect(a.read('career')).toEqual({ status: 'ready', token: updated });
		unlinkSync(path(profile, first, 'career'));
		expect(a.write('career', updated, original)).toBe('conflict');
		expect(a.read('career')).toEqual({ status: 'ready', token: null });
	});
});

test('a Steam autosave cannot use a rejected revision as permission to reset a company', function () {
	withProfile(function (profile) {
		const file = path(profile, first, 'campaign');
		const other = path(profile, first, 'career');
		const current = createCampaign(5, 'campaign');
		const old = JSON.stringify({ format: 'heavy-rig-company', version: 1, slot: 'campaign', company: { ...current, version: 8 } });
		const career = token('career', 7);
		supply(file, old);
		supply(other, career);
		const storage = steamCompanyStore(store(profile, first));
		const reviewed = storage.read('campaign');
		expect(reviewed.company).toBeUndefined();
		expect(storage.write(reviewed, current).status).toBe('conflict');
		expect(readFileSync(file, 'utf8')).toBe(old);
		supply(file, '');
		expect(storage.write(reviewed, current, 'replace').status).toBe('conflict');
		const reopened = steamCompanyStore(store(profile, first));
		const damaged = reopened.read('campaign');
		expect(reopened.write(damaged, current).status).toBe('conflict');
		expect(readFileSync(file, 'utf8')).toBe('');
		expect(reopened.write(damaged, current, 'replace').status).toBe('saved');
		expect(storage.read('campaign').company).toEqual(current);
		expect(readFileSync(other, 'utf8')).toBe(career);
	});
});

test('a fresh start can only replace the rejected Steam file reviewed for that slot', function () {
	withProfile(function (profile) {
		const storage = store(profile, first);
		for (const slot of ['campaign', 'career'] as const) {
			const file = path(profile, first, slot);
			const fresh = token(slot, 10);
			supply(file, '{"version":99}');
			const original = storage.read(slot);
			if (original.status !== 'rejected') throw new Error('Expected an unsupported company.');
			supply(file, '{"version":98}');
			expect(storage.write(slot, null, fresh, original.revision)).toBe('conflict');
			expect(readFileSync(file, 'utf8')).toBe('{"version":98}');
			const reviewed = storage.read(slot);
			if (reviewed.status !== 'rejected') throw new Error('Expected an unsupported company.');
			expect(storage.write(slot, null, fresh, reviewed.revision)).toBe('saved');
			expect(storage.read(slot)).toEqual({ status: 'ready', token: fresh });
			expect(storage.write(slot, null, token(slot, 11), reviewed.revision)).toBe('conflict');
		}
	});
});
