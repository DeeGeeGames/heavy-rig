import { randomUUID } from 'node:crypto';
import { closeSync, fstatSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { importCompanyBackup, isCompanySlot, type CompanySlot } from '../src/company-saves';
import type { LegacyCompanies, SteamCompanyRead, SteamCompanySaves } from '../src/steam-company-saves';

const maxCompanyBytes = 4 * 1024 * 1024;
const slots = ['campaign', 'career'] as const;
const saveDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const validSteamId = function (value: unknown): value is string { return typeof value === 'string' && /^[1-9]\d{16}$/.test(value); };
const validCompany = function (slot: CompanySlot, token: string) {
	return Buffer.byteLength(token) <= maxCompanyBytes && importCompanyBackup(token)?.slot === slot;
};
const missingFile = function (error: unknown) {
	return error instanceof Error && 'code' in error && error.code === 'ENOENT';
};

// An undefined result means present but not acceptable. Only null permits creation.
const readText = function (file: string, limit: number): string | null | undefined {
	let fd: number;
	try { fd = openSync(file, 'r'); } catch (error) { if (missingFile(error)) return null; throw error; }
	try {
		const stat = fstatSync(fd);
		if (!stat.isFile() || stat.size > limit) return undefined;
		const bytes = readFileSync(fd);
		if (bytes.length > limit) return undefined;
		try { return saveDecoder.decode(bytes); } catch { return undefined; }
	} finally { closeSync(fd); }
};

const atomicWrite = function (file: string, text: string) {
	mkdirSync(dirname(file), { recursive: true });
	const temporary = `${file}.${randomUUID()}.tmp`;
	try {
		const fd = openSync(temporary, 'wx', 0o600);
		try { writeFileSync(fd, text); fsyncSync(fd); } finally { closeSync(fd); }
		renameSync(temporary, file);
	} finally {
		try { unlinkSync(temporary); } catch { /* Replacement already removed it, or a leftover temp stays out of Cloud. */ }
	}
};

interface Migration { readonly steamId: string; readonly campaign: boolean; readonly career: boolean }
const readMigration = function (file: string): Migration | null {
	const token = readText(file, 4096);
	if (token === null) return null;
	if (token !== undefined) {
		const value: unknown = JSON.parse(token);
		if (value && typeof value === 'object' && 'version' in value && value.version === 1 && 'steamId' in value && validSteamId(value.steamId)
			&& 'campaign' in value && typeof value.campaign === 'boolean' && 'career' in value && typeof value.career === 'boolean') {
			return { steamId: value.steamId, campaign: value.campaign, career: value.career };
		}
	}
	throw new Error('Invalid Steam company migration record.');
};

export const isLegacyCompanies = function (value: unknown): value is LegacyCompanies {
	return Boolean(value && typeof value === 'object'
		&& 'campaign' in value && (value.campaign === null || typeof value.campaign === 'string')
		&& 'career' in value && (value.career === null || typeof value.career === 'string'));
};

export const createSteamCompanySaves = function (userData: string, steamId: unknown): SteamCompanySaves | undefined {
	if (!validSteamId(steamId)) return undefined;
	const folder = join(userData, 'steam-saves', steamId);
	const migrationFile = join(userData, 'steam-company-migration.json');
	const path = function (slot: CompanySlot) { return join(folder, `${slot}.json`); };
	const read = function (slot: CompanySlot): SteamCompanyRead {
		if (!isCompanySlot(slot)) return { status: 'unavailable' };
		try {
			const token = readText(path(slot), maxCompanyBytes);
			return token === null || token !== undefined && validCompany(slot, token) ? { status: 'ready', token } : { status: 'rejected' };
		} catch { return { status: 'unavailable' }; }
	};
	return {
		read,
		needsMigration: function () {
			const record = readMigration(migrationFile);
			return record === null || record.steamId === steamId && (!record.campaign || !record.career);
		},
		migrate: function (legacy) {
			const saveMigration = function (record: Migration) { atomicWrite(migrationFile, JSON.stringify({ version: 1, ...record })); };
			let record = readMigration(migrationFile);
			if (record === null) {
				record = { steamId, campaign: false, career: false };
				saveMigration(record);
			}
			if (record.steamId !== steamId) return;
			for (const slot of slots) {
				if (record[slot]) continue;
				const current = read(slot);
				if (current.status === 'unavailable') continue;
				const candidate = legacy[slot];
				if (current.status === 'ready' && current.token === null && candidate !== null) {
					if (!validCompany(slot, candidate)) continue;
					atomicWrite(path(slot), candidate);
				}
				record = { ...record, [slot]: true };
				saveMigration(record);
			}
		},
		write: function (slot, expected, next) {
			const current = read(slot);
			if (current.status === 'unavailable') return 'unavailable';
			if (current.status === 'rejected' || current.token !== expected) return 'conflict';
			if (!validCompany(slot, next)) return 'unavailable';
			try {
				if (expected === null) {
					const record = readMigration(migrationFile);
					if (!record || record.steamId === steamId && !record[slot]) return 'unavailable';
				}
				if (current.token !== next) atomicWrite(path(slot), next);
				return 'saved';
			} catch { return 'unavailable'; }
		},
	};
};
