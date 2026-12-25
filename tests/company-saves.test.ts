import { withPilots, withPods, withRigs } from './company-fixture';
import { expect, test } from 'bun:test';
import { assignOperationSlot, CAMPAIGN_STORAGE_KEY, commitOperations, createCampaign, getContracts, parseSavedCompany, readCampaign, saveCampaign, stageOperation } from '../src/campaign';
import { companySlotKey, exportCompanyBackup, importCompanyBackup, readCompanySlot, readLegacyCompanies, slotChanged, writeCompanySlot } from '../src/company-saves';
import { createCompanySession } from '../src/company-session';
import { checkpointDeployment } from '../src/company';

const withStorage = async function (run: (storage: Storage) => void | Promise<void>) {
	const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
	const data = new Map<string, string>();
	const storage: Storage = {
		get length() { return data.size; },
		clear: function () { data.clear(); },
		getItem: function (key) { return data.get(key) ?? null; },
		key: function (index) { return [...data.keys()][index] ?? null; },
		removeItem: function (key) { data.delete(key); },
		setItem: function (key, value) { data.set(key, value); },
	};
	Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
	try { await run(storage); } finally {
		if (original) Object.defineProperty(globalThis, 'localStorage', original);
		else Reflect.deleteProperty(globalThis, 'localStorage');
	}
};

test('incompatible and malformed companies survive a cancelled start and restart until that exact slot is replaced', function () {
	return withStorage(async function (storage) {
		const campaign = createCampaign(84, 'campaign');
		const key = companySlotKey('campaign');
		const otherKey = companySlotKey('career');
		const other = createCampaign(77, 'career');
		expect(saveCampaign(other)).toBe(true);
		const career = storage.getItem(otherKey);
		storage.setItem('heavy-rig:profile:v1', 'keep settings');
		storage.setItem('heavy-rig:campaign:v4', 'older company');
		for (const invalid of [
			{ ...campaign, version: 8 }, { ...campaign, version: 10 }, { ...campaign, transports: undefined },
		]) {
			const token = JSON.stringify({ format: 'heavy-rig-company', version: 1, slot: 'campaign', company: invalid });
			expect(parseSavedCompany(invalid)).toBeUndefined();
			expect(importCompanyBackup(token)).toBeUndefined();
			storage.setItem(key, token);
			storage.setItem(key + ':backup', '');
			const session = createCompanySession(false);
			const reviewed = session.get('campaign');
			expect(reviewed.company).toBeUndefined();
			expect(reviewed.requiresReplacement).toBe(true);
			expect(await session.open(reviewed, function () { return true; })).toBe('stale');
			expect(await session.open(reviewed, function () { return false; }, 'replace')).toBe('cancelled');
			expect(session.write(campaign)).toBe(false);
			expect(saveCampaign(campaign)).toBe(false);
			expect(readLegacyCompanies().campaign).toBeNull();
			expect(storage.getItem(key)).toBe(token);
			expect(storage.getItem(key + ':backup')).toBe('');
			const reopened = createCompanySession(false);
			const rejected = reopened.get('campaign');
			storage.setItem(key + ':backup', '{changed');
			expect(await reopened.open(rejected, function () { return true; }, 'replace')).toBe('stale');
			expect(storage.getItem(key)).toBe(token);
			reopened.refresh('campaign');
			expect(await reopened.open(reopened.get('campaign'), function () { return true; }, 'replace')).toBe('opened');
			try { expect(reopened.write(campaign)).toBe(true); } finally { reopened.close(); }
			expect(readCampaign()).toEqual(campaign);
			expect(importCompanyBackup(storage.getItem(key + ':backup'))?.company).toEqual(campaign);
			expect(storage.getItem(otherKey)).toBe(career);
			expect(storage.getItem(otherKey + ':backup')).toBe(career);
			expect(storage.getItem('heavy-rig:profile:v1')).toBe('keep settings');
			expect(storage.getItem('heavy-rig:campaign:v4')).toBe('older company');
		}
	});
});

test('single-slot saves are recognized for consent without migrating them or clearing other data', function () {
	return withStorage(function (storage) {
		const career = createCampaign(77, 'career');
		const raw = JSON.stringify({ ...career, version: 8 });
		storage.setItem(CAMPAIGN_STORAGE_KEY, raw);
		expect(readCompanySlot('career').company).toBeUndefined();
		expect(readLegacyCompanies()).toEqual({ campaign: null, career: null });
		expect(saveCampaign(createCampaign(84, 'campaign'))).toBe(true);
		expect(saveCampaign(career)).toBe(false);
		expect(storage.getItem(CAMPAIGN_STORAGE_KEY)).toBe(raw);
		const stale = readCompanySlot('career');
		storage.setItem(CAMPAIGN_STORAGE_KEY, JSON.stringify({ version: 8, mode: 'career' }));
		expect(writeCompanySlot(stale, career, 'replace').status).toBe('conflict');
		expect(writeCompanySlot(readCompanySlot('career'), career, 'replace').status).toBe('saved');
		expect(readCampaign()).toEqual(career);
	});
});

test('a zero-length autosave or backup is occupied and a corrupt backup survives normal autosave rotation', function () {
	return withStorage(function (storage) {
		const company = createCampaign(77, 'career');
		const key = companySlotKey('career');
		for (const occupied of [key, key + ':backup']) {
			storage.clear();
			storage.setItem(occupied, '');
			storage.setItem('heavy-rig:company:last-slot', 'career');
			expect(saveCampaign(readCampaign())).toBe(false);
			expect(storage.getItem(companySlotKey('campaign'))).toBeNull();
			expect(saveCampaign(company)).toBe(false);
			expect(storage.getItem(occupied)).toBe('');
		}
		expect(writeCompanySlot(readCompanySlot('career'), company, 'replace').status).toBe('saved');
		storage.setItem(key + ':backup', '{corrupt');
		expect(saveCampaign({ ...company, credits: 1010 })).toBe(true);
		expect(readCampaign().credits).toBe(1010);
		expect(storage.getItem(key + ':backup')).toBe('{corrupt');
	});
});

test('in-flight saves restart with launch condition, keep committed crews and export without field state', function () {
	return withStorage(function (storage) {
		const fresh = createCampaign(318, 'career');
		const ready = withPilots(withRigs(withPods({ ...fresh, credits: 60_000 }, 3), 'kestrel-b', 'warden'), 'flint', 'kite');
		const [field, crew] = getContracts(ready);
		if (!field || !crew) throw new Error('Missing paired contracts');
		const company = { ...ready, fleet: ready.fleet.map(function (rig) {
			return rig.frameId === 'kestrel' ? { ...rig, integrity: 82 } : rig;
		}) };
		const staged = stageOperation(stageOperation(company, field.id), crew.id);
		const assigned = assignOperationSlot(assignOperationSlot(staged, field.id, 1, { pilotId: 'flint', frameId: 'kestrel-b' }),
			crew.id, 0, { pilotId: 'kite', frameId: 'warden' });
		const launched = commitOperations(assigned);
		expect(launched.deployed?.wing).toHaveLength(1);
		expect(launched.committedCrew).toHaveLength(1);
		const interrupted = checkpointDeployment(launched, 0, 0, [{ frameId: 'kestrel-b', hp: 35 }]);
		const key = companySlotKey('career');
		const save = JSON.stringify({ format: 'heavy-rig-company', version: 1, slot: 'career', company: interrupted, checkpoint: { time: 51, outcome: 'lost' } });

		storage.setItem(key, save);
		const loaded = readCompanySlot('career');
		expect(loaded.company).toEqual(launched);
		expect(importCompanyBackup(save)?.company).toEqual(launched);
		const exported = exportCompanyBackup(loaded);
		if (!exported) throw new Error('Missing portable backup');
		expect(JSON.parse(exported)).not.toHaveProperty('checkpoint');

		storage.setItem(key + ':backup', save);
		storage.setItem(key, '{damaged');
		expect(slotChanged(loaded)).toBe(true);
		const recovered = readCompanySlot('career');
		expect(recovered.recovered).toBe(true);
		expect(recovered.company).toEqual(launched);
		expect(writeCompanySlot(recovered, launched).status).toBe('conflict');
		expect(storage.getItem(key)).toBe('{damaged');
		storage.removeItem(key + ':backup');
		expect(writeCompanySlot(recovered, launched, 'replace').status).toBe('conflict');
		storage.setItem(key + ':backup', save);
		expect(writeCompanySlot(readCompanySlot('career'), launched, 'replace').status).toBe('saved');
		expect(readCompanySlot('career').recovered).toBe(false);

		storage.clear();
		const restored = importCompanyBackup(exported);
		if (!restored) throw new Error('Missing restored company');
		expect(writeCompanySlot(readCompanySlot(restored.slot), restored.company).status).toBe('saved');
		expect(readCompanySlot('career').company).toEqual(launched);
		expect(readCompanySlot('campaign').company).toBeUndefined();
	});
});

test('an interrupted primary write preserves the previous company and allows the same transaction to retry', function () {
	return withStorage(function (storage) {
		const original = createCampaign(84, 'campaign');
		expect(saveCampaign(original)).toBe(true);
		const loaded = readCompanySlot('campaign');
		const next = { ...original, credits: 700 };
		const write = storage.setItem;
		storage.setItem = function (key, contents) {
			if (key === companySlotKey('campaign')) throw new Error('Storage quota');
			write(key, contents);
		};
		expect(writeCompanySlot(loaded, next).status).toBe('unavailable');
		expect(readCompanySlot('campaign').company).toEqual(original);
		storage.setItem = write;
		expect(writeCompanySlot(loaded, next).status).toBe('saved');
		expect(readCompanySlot('campaign').company).toEqual(next);
	});
});
