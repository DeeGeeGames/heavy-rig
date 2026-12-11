import type { Campaign, CampaignResult } from './campaign';
import { type PlanetId } from './campaign-types';
import { isPlanetId } from './universe';

export const distinctions = {
	solo: 'Solo extraction',
	wing: 'Brought a wing home',
	lead: 'Crew-led victory',
	double: 'Two victories on one world in a day',
	front: 'Helped change control of a system',
	fleet: 'Victories on different worlds in a day',
};
export type Distinction = keyof typeof distinctions;
export interface CompanyFirst {
	readonly kind: Distinction;
	readonly day: number;
	readonly planetId: PlanetId;
}

export const isCompanyHistory = function (value: unknown, day: number): value is readonly CompanyFirst[] {
	if (!Array.isArray(value) || value.length > Object.keys(distinctions).length) return false;
	const seen = new Set<string>();
	return value.every(function (record: unknown) {
		if (!record || typeof record !== 'object' || !('kind' in record) || typeof record.kind !== 'string' || !Object.hasOwn(distinctions, record.kind)
			|| seen.has(record.kind) || !('day' in record) || typeof record.day !== 'number' || !Number.isInteger(record.day) || record.day < 1 || record.day > day
			|| !('planetId' in record) || !isPlanetId(record.planetId)) return false;
		seen.add(record.kind);
		return true;
	});
};

export const awardDistinctions = function (campaign: Campaign, reports: readonly CampaignResult[]): Campaign {
	const history = [...(campaign.history ?? [])];
	const won = reports.filter(function (report) { return report.won; });
	for (const { contract, day, squad, crew } of won) {
		const { planetId } = contract;
		const add = function (kind: Distinction) {
			if (!history.some(function (record) { return record.kind === kind; })) history.push({ day, planetId, kind });
		};
		if (crew) add('lead');
		else if (squad) add(squad.length > 1 ? 'wing' : 'solo');
		if (won.filter(function (report) { return report.contract.planetId === planetId; }).length > 1) add('double');
		if (won.some(function (report) { return report.contract.planetId !== planetId; })) add('fleet');
		if (reports.some(function (report) {
			const change = report.front;
			return report.contract.planetId === planetId && change && change.ownerBefore !== change.ownerAfter && change.ownerAfter === contract.employer;
		})) add('front');
	}
	return history.length === (campaign.history?.length ?? 0) ? campaign : { ...campaign, history };
};
