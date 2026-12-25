import type { Campaign } from './campaign';
import { claimCompanySlot, emptyCompanySlot, lastCompanySlot, readCompanySlot, readLegacyCompanies, rememberCompanySlot, slotChanged, steamCompanyStore, writeCompanySlot, type CompanySlot, type SlotSave } from './company-saves';
import type { SteamCompanySaves } from './steam-company-saves';

export const companySlots = ['campaign', 'career'] as const;
export const slotName = function (slot: CompanySlot): string { return slot === 'career' ? 'Career' : 'Campaign'; };

export const createCompanySession = function (isolated: boolean, bridge?: SteamCompanySaves) {
	const steam = !isolated && bridge ? steamCompanyStore(bridge) : undefined;
	if (steam && bridge) {
		try { if (bridge.needsMigration()) bridge.migrate(readLegacyCompanies()); }
		catch { /* Do not mark unreadable localStorage as migrated. Existing Steam saves can still load. */ }
	}
	const read = isolated ? emptyCompanySlot : steam?.read ?? readCompanySlot;
	const saves: Record<CompanySlot, SlotSave> = { campaign: read('campaign'), career: read('career') };
	const sessionOnly = new Set<CompanySlot>();
	let slot: CompanySlot = isolated ? 'campaign' : lastCompanySlot(saves);
	let release: (() => void) | undefined;
	let replacement: SlotSave | undefined;
	let acquiring = false;

	const close = function () { release?.(); release = undefined; replacement = undefined; };
	const isSaved = function (key: CompanySlot) { return Boolean(saves[key].company) && !sessionOnly.has(key) && !isolated; };
	const changed = function (save: SlotSave) { return !isolated && (steam?.changed ?? slotChanged)(save); };
	return {
		get current() { return saves[slot]; },
		get openForPlay() { return release !== undefined; },
		get saved() { return isSaved(slot); },
		isSaved,
		get: function (key: CompanySlot) { return saves[key]; },
		changed,
		refresh: function (key: CompanySlot) { saves[key] = read(key); sessionOnly.delete(key); },
		close,
		open: async function (expected: SlotSave, stillWanted: () => boolean, confirmed?: 'replace') {
			if (acquiring || release) return 'busy';
			if (expected.requiresReplacement && confirmed !== 'replace') return 'stale';
			acquiring = true;
			try {
				const unlock = isolated ? function () {} : await claimCompanySlot(expected.slot);
				if (!stillWanted()) { unlock?.(); return 'cancelled'; }
				if (!unlock) return 'busy';
				if (changed(expected) || expected !== saves[expected.slot]) {
					unlock();
					return 'stale';
				}
				release = unlock;
				slot = expected.slot;
				replacement = confirmed === 'replace' ? expected : undefined;
				if (!isolated) rememberCompanySlot(slot);
				return 'opened';
			} finally { acquiring = false; }
		},
		write: function (company: Campaign) {
			if (!release) return false;
			const previous = saves[slot];
			const consent = replacement === previous ? 'replace' : undefined;
			const result = isolated ? undefined : (steam?.write ?? writeCompanySlot)(previous, company, consent);
			if (result?.status === 'conflict') return false;
			if (result?.status === 'saved') {
				saves[slot] = result.save;
				replacement = undefined;
				sessionOnly.delete(slot);
			} else {
				saves[slot] = { ...previous, company };
				if (consent) replacement = saves[slot];
				sessionOnly.add(slot);
			}
			return true;
		},
	};
};
