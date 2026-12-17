import type { CompanySlot } from './company-saves';

export type SteamCompanyRead = { status: 'ready'; token: string | null } | { status: 'rejected'; revision: string } | { status: 'unavailable' };
export type SteamCompanyWrite = 'saved' | 'conflict' | 'unavailable';
export type LegacyCompanies = Readonly<Record<CompanySlot, string | null>>;

export interface SteamCompanySaves {
	readonly read: (slot: CompanySlot) => SteamCompanyRead;
	readonly write: (slot: CompanySlot, expected: string | null, next: string, replaceRejected?: string) => SteamCompanyWrite;
	readonly needsMigration: () => boolean;
	readonly migrate: (legacy: LegacyCompanies) => void;
}
