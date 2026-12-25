import { CAMPAIGN_STORAGE_KEY, createCampaign, parseSavedCompany, type Campaign } from './campaign';
import { rewindDeployment } from './company';
import type { LegacyCompanies, SteamCompanySaves } from './steam-company-saves';

export type CompanySlot = NonNullable<Campaign['mode']>;
export interface CompanyBackup {
	readonly slot: CompanySlot;
	readonly company: Campaign;
}
export interface SlotSave {
	readonly slot: CompanySlot;
	readonly company: Campaign | undefined;
	/** Exact primary observed when loading this company, including a damaged primary. */
	readonly token: string | null | undefined;
	/** A backup can change independently while a confirmation is on screen. */
	readonly backupToken?: string | null;
	/** Keep an unreadable backup intact during normal play on a healthy primary. */
	readonly preserveBackup?: boolean;
	readonly legacyToken?: string;
	readonly recovered: boolean;
	readonly requiresReplacement?: boolean;
	readonly rejectedRevision?: string;
	readonly steamStorage?: 'rejected' | 'unavailable';
}
type SlotWrite = { status: 'saved'; save: SlotSave } | { status: 'conflict' | 'unavailable' };
const LAST_SLOT_KEY = 'heavy-rig:company:last-slot';
export const companySlotKey = function (slot: CompanySlot): string { return `heavy-rig:company:${slot}:v1`; };
export const isCompanySlot = function (value: unknown): value is CompanySlot { return value === 'campaign' || value === 'career'; };
const slotOf = function (company: Campaign): CompanySlot { return company.mode ?? 'campaign'; };
export const emptyCompanySlot = function (slot: CompanySlot): SlotSave {
	return { slot, company: undefined, token: undefined, recovered: false };
};

const encode = function ({ slot, company }: CompanyBackup): string {
	return JSON.stringify({ format: 'heavy-rig-company', version: 1, slot, company,
		...(company.deployed ? { resumeFromLanding: true } : {}) });
};
const decode = function (text: string | null): CompanyBackup | undefined {
	if (!text) return undefined;
	try {
		const value: unknown = JSON.parse(text);
		if (typeof value !== 'object' || !value || !('format' in value) || value.format !== 'heavy-rig-company'
			|| !('version' in value) || value.version !== 1 || !('slot' in value) || !isCompanySlot(value.slot) || !('company' in value)) return undefined;
		const company = parseSavedCompany(value.company);
		if (!company || slotOf(company) !== value.slot) return undefined;
		return { slot: value.slot, company: rewindDeployment(company) };
	} catch { return undefined; }
};
export const exportCompanyBackup = function (save: SlotSave): string | undefined {
	return save.company && encode({ slot: save.slot, company: save.company });
};
export const importCompanyBackup = decode;

// Identify the old slot for the warning only. Never load or convert the company.
const legacySlotToken = function (slot: CompanySlot): string | undefined {
	const text = localStorage.getItem(CAMPAIGN_STORAGE_KEY);
	if (text === null) return undefined;
	let mode: CompanySlot = 'campaign';
	try {
		const value: unknown = JSON.parse(text);
		if (value && typeof value === 'object' && 'mode' in value && value.mode === 'career') mode = 'career';
	} catch { /* Unmarked and unreadable single-slot saves belonged to Campaign. */ }
	return mode === slot ? text : undefined;
};
const readLocalCompanySlot = function (slot: CompanySlot): SlotSave {
	const key = companySlotKey(slot);
	const token = localStorage.getItem(key);
	const backupToken = localStorage.getItem(key + ':backup');
	const primary = decode(token);
	const backup = backupToken === token ? primary : decode(backupToken);
	if (primary?.slot === slot) return { slot, company: primary.company, token, backupToken, recovered: false,
		preserveBackup: backupToken !== null && backup?.slot !== slot };
	if (backup?.slot === slot) return { slot, company: backup.company, token, backupToken, recovered: true, requiresReplacement: token !== null };
	const legacyToken = token === null && backupToken === null ? legacySlotToken(slot) : undefined;
	return { ...emptyCompanySlot(slot), token, backupToken, ...(legacyToken === undefined ? {} : { legacyToken }),
		requiresReplacement: token !== null || backupToken !== null || legacyToken !== undefined };
};

export const readCompanySlot = function (slot: CompanySlot): SlotSave {
	try { return readLocalCompanySlot(slot); } catch { return emptyCompanySlot(slot); }
};

export const readLegacyCompanies = function (): LegacyCompanies {
	const candidate = function (slot: CompanySlot) {
		const save = readLocalCompanySlot(slot);
		if (!save.company || save.requiresReplacement) return null;
		return (save.recovered ? save.backupToken : save.token) ?? null;
	};
	return { campaign: candidate('campaign'), career: candidate('career') };
};

export const steamCompanyStore = function (bridge: SteamCompanySaves) {
	const read = function (slot: CompanySlot): SlotSave {
		const current = bridge.read(slot);
		if (current.status === 'rejected') return { ...emptyCompanySlot(slot), steamStorage: current.status, rejectedRevision: current.revision, requiresReplacement: true };
		if (current.status !== 'ready') return { ...emptyCompanySlot(slot), steamStorage: current.status };
		if (current.token === null) return { ...emptyCompanySlot(slot), token: null };
		const saved = decode(current.token);
		return saved?.slot === slot ? { ...saved, token: current.token, recovered: false } : { ...emptyCompanySlot(slot), steamStorage: 'rejected' };
	};
	return {
		read,
		changed: function (previous: SlotSave) {
			const current = bridge.read(previous.slot);
			if (current.status === 'unavailable') return false;
			if (current.status === 'rejected') return previous.rejectedRevision !== current.revision;
			return previous.steamStorage !== undefined || current.token !== (previous.token ?? null);
		},
		write: function (previous: SlotSave, company: Campaign, consent?: 'replace'): SlotWrite {
			if (previous.requiresReplacement && consent !== 'replace') return { status: 'conflict' };
			if ((previous.steamStorage && !previous.rejectedRevision) || slotOf(company) !== previous.slot) return { status: 'unavailable' };
			const slot = previous.slot;
			const token = encode({ slot, company });
			const status = bridge.write(slot, previous.token ?? null, token, consent === 'replace' ? previous.rejectedRevision : undefined);
			return status === 'saved' ? { status, save: { slot, company, token, recovered: false } } : { status };
		},
	};
};

let lastSelected: CompanySlot | undefined;
export const rememberCompanySlot = function (slot: CompanySlot): void {
	lastSelected = slot;
	try { localStorage.setItem(LAST_SLOT_KEY, slot); } catch { /* Session-only selection. */ }
};
export const lastCompanySlot = function (slots?: Readonly<Record<CompanySlot, SlotSave>>): CompanySlot {
	let preferred = lastSelected;
	try {
		const stored = localStorage.getItem(LAST_SLOT_KEY);
		if (isCompanySlot(stored)) preferred = stored;
	} catch { return preferred ?? 'campaign'; }
	const first = preferred ?? 'campaign';
	const other = first === 'career' ? 'campaign' : 'career';
	const saved = function (slot: CompanySlot) { return slots ? slots[slot].company : readCompanySlot(slot).company; };
	return !saved(first) && saved(other) ? other : first;
};

const changed = function (previous: SlotSave): boolean {
	const key = companySlotKey(previous.slot);
	if (localStorage.getItem(key) !== (previous.token ?? null)) return true;
	if (localStorage.getItem(key + ':backup') !== (previous.backupToken ?? null)) return true;
	return previous.token == null && previous.backupToken == null && legacySlotToken(previous.slot) !== previous.legacyToken;
};
export const slotChanged = function (previous: SlotSave): boolean {
	try { return changed(previous); } catch { return false; }
};

const noop = function () {};
/** Keep a single writer per company while still allowing simultaneous play in the other slot. */
export const claimCompanySlot = async function (slot: CompanySlot): Promise<(() => void) | undefined> {
	try {
		if (typeof navigator === 'undefined' || !navigator.locks) return noop;
		return await new Promise<(() => void) | undefined>(function (claimed) {
			void navigator.locks.request(companySlotKey(slot), { ifAvailable: true }, function (lock) {
				if (!lock) { claimed(undefined); return; }
				return new Promise<void>(function (release) { claimed(release); });
			}).catch(function () { claimed(noop); });
		});
	} catch { return noop; }
};

export const writeCompanySlot = function (previous: SlotSave, company: Campaign, consent?: 'replace'): SlotWrite {
	if (previous.requiresReplacement && consent !== 'replace') return { status: 'conflict' };
	if (slotOf(company) !== previous.slot) return { status: 'unavailable' };
	try {
		if (changed(previous)) return { status: 'conflict' };
		const slot = previous.slot;
		const key = companySlotKey(slot);
		const backupKey = key + ':backup';
		const token = encode({ slot, company });
		let backupToken = previous.backupToken ?? null;
		let preserveBackup = previous.preserveBackup ?? false;
		if (token !== previous.token) {
			localStorage.setItem(key, token);
			// A failed primary replacement leaves both copies intact. Only rotate a
			// healthy primary, and never promote a rejected file into the backup.
			if (!preserveBackup && !previous.recovered) {
				try {
					const archive = previous.requiresReplacement ? token : previous.token ?? token;
					localStorage.setItem(backupKey, archive);
					backupToken = archive;
				} catch { preserveBackup = previous.requiresReplacement === true && backupToken !== null; }
			}
		}
		rememberCompanySlot(slot);
		return { status: 'saved', save: { slot, company, token, backupToken, preserveBackup, recovered: false } };
	} catch { return { status: 'unavailable' }; }
};

// Domain callers which only need the current company retain the original synchronous interface.
export const readCampaign = function (): Campaign {
	const slot = lastCompanySlot();
	return readCompanySlot(slot).company ?? createCampaign(undefined, slot);
};
export const saveCampaign = function (company: Campaign): boolean {
	return writeCompanySlot(readCompanySlot(slotOf(company)), company).status === 'saved';
};
