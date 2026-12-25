import type { Campaign } from './campaign';
import { getSystemIntel } from './universe';

const STANDING_BANDS = [
	{ minimum: 100, label: 'INNER CIRCLE', payPercent: 200, pricePercent: 50 },
	{ minimum: 80, label: 'CLOSE ALLY', payPercent: 180, pricePercent: 60 },
	{ minimum: 60, label: 'ALLIED', payPercent: 160, pricePercent: 70 },
	{ minimum: 40, label: 'PREFERRED', payPercent: 140, pricePercent: 80 },
	{ minimum: 20, label: 'TRUSTED', payPercent: 120, pricePercent: 90 },
	{ minimum: -19, label: 'NEUTRAL', payPercent: 100, pricePercent: 100 },
	{ minimum: -39, label: 'DISTRUSTED', payPercent: 80, pricePercent: 125 },
	{ minimum: -59, label: 'SHUNNED', payPercent: 60, pricePercent: 150 },
	{ minimum: -79, label: 'HOSTILE', payPercent: 40, pricePercent: 175 },
	{ minimum: -99, label: 'DESPISED', payPercent: 20, pricePercent: null },
	{ minimum: -100, label: 'PARIAH', payPercent: 10, pricePercent: null },
] as const;

type StandingBand = typeof STANDING_BANDS[number];
export type StandingPayPercent = StandingBand['payPercent'];

export const factionStanding = function (score: number): StandingBand {
	return STANDING_BANDS.find(function (band) { return score >= band.minimum; }) ?? STANDING_BANDS[10];
};

export const isStandingPayPercent = function (value: unknown): value is StandingPayPercent {
	return STANDING_BANDS.some(function (band) { return band.payPercent === value; });
};

export const localRepairPercent = function (campaign: Campaign, pricePercent: number): number {
	return campaign.planetId === 'meridian' && campaign.meridian?.verdict === 'freeholds' ? pricePercent * .8 : pricePercent;
};

export const localCommerce = function (campaign: Campaign) {
	const faction = getSystemIntel(campaign, campaign.planetId).owner;
	const score = campaign.reputation[faction];
	const band = factionStanding(score);
	const trade = campaign.universe.war?.relations.some(function (pair) {
		return pair.agreement?.kind === 'trade' && (pair.a === faction || pair.b === faction);
	}) ?? false;
	const pricePercent = band.pricePercent === null ? null : Math.max(50, band.pricePercent - (trade ? 5 : 0));
	const repairPercent = pricePercent === null ? null : localRepairPercent(campaign, pricePercent);
	return { faction, score, ...band, trade, pricePercent, repairPercent };
};

export const priceAtPercent = function (price: number, percent: number): number {
	return Math.round(price * percent / 100);
};
