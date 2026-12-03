import type { MissionRuntime } from './campaign-types';
import { getMissionTier, type MissionTier } from './reputation';
import type { EnemyKind } from './simulation';

export const WARZONE_TITLE = 'Warzone';

export const warzoneQuota = function (tier: MissionTier): number {
	return getMissionTier(tier).assault;
};

const rates = [
	{ kind: 'helicopter', name: 'Helicopter', credits: 75 },
	{ kind: 'silo-turret', name: 'Silo turret', credits: 135 },
	{ kind: 'vtol', name: 'Missile VTOL', credits: 175 },
	{ kind: 'tank', name: 'Tank', credits: 220 },
	{ kind: 'artillery', name: 'Artillery', credits: 250 },
	{ kind: 'scout', name: 'Scout rig', credits: 350 },
	{ kind: 'striker', name: 'Striker rig', credits: 500 },
	{ kind: 'siege', name: 'Siege rig', credits: 800 },
] as const satisfies readonly { kind: EnemyKind; name: string; credits: number }[];

export const warzoneBriefing = function (tier: MissionTier): string {
	const examples = rates.filter(function ({ kind }) { return kind === 'helicopter' || kind === 'tank'; })
		.map(function ({ name, credits }) { return `${credits} CR per ${name.toLowerCase()}`; }).join(' and ');
	return `Destroy ${warzoneQuota(tier)} hostiles to open pickup. Extract for the posted pay, or stay for stronger reserves. Each further squad kill earns a bounty on extraction, including ${examples}. Crew-only teams withdraw at quota.`;
};

export type WarzoneKills = Readonly<Partial<Record<EnemyKind, number>>>;
export interface WarzoneState {
	extraKills: WarzoneKills;
	sections: number;
	bonusSections: number;
}
export interface WarzoneClaim {
	contractId: string;
	kills: WarzoneKills;
}
export interface WarzonePayment {
	kills: WarzoneKills;
	paid: number;
}

// Count at the lethal squad hit. Several targets can cross the quota in one
// fixed step, before the objective system gets its turn to open extraction.
export const creditWarzoneKill = function (mission: MissionRuntime, kind: EnemyKind) {
	const warzone = mission.warzone;
	if (!warzone) return;
	if (mission.progress < mission.required) {
		mission.progress++;
		return;
	}
	warzone.extraKills = { ...warzone.extraKills, [kind]: (warzone.extraKills[kind] ?? 0) + 1 };
};

export const warzoneBonus = function (kills: WarzoneKills): number {
	return rates.reduce(function (total, rate) { return total + (kills[rate.kind] ?? 0) * rate.credits; }, 0);
};

export const warzoneBreakdown = function (kills: WarzoneKills): string[] {
	return rates.flatMap(function ({ kind, name, credits }) {
		const count = kills[kind];
		return count ? [`${name} ×${count} · ${(credits * count).toLocaleString()} CR`] : [];
	});
};

export const isWarzoneKills = function (value: unknown): value is WarzoneKills {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
	let total = 0;
	const entries: [string, unknown][] = Object.entries(value);
	for (const [key, count] of entries) {
		const rate = rates.find(function (entry) { return entry.kind === key; });
		if (!rate || typeof count !== 'number' || !Number.isSafeInteger(count) || count <= 0) return false;
		total += rate.credits * count;
	}
	return Number.isSafeInteger(total);
};
