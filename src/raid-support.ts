import type { MissionRuntime } from './campaign-types';
import type { MissionSpawn } from './missions';
import { RAID_BREACH_FRACTION } from './raid';
import type { CombatStateView, Unit } from './simulation';

const RESPONSE_SECONDS = 16;

const depotPatrols = function (tier: number) {
	if (tier === 1) return { vehicles: ['helicopter', 'helicopter'], description: 'two air patrols' } as const;
	if (tier <= 3) return { vehicles: ['helicopter', 'tank'], description: 'a helicopter, then a tank' } as const;
	return { vehicles: ['tank', 'tank'], description: 'two tanks' } as const;
};

export const supplyLinesBriefing = function (tier: number) {
	const patrols = depotPatrols(tier);
	return `Destroy all four sites and extract. Hit the tank farm first to ground a reserve helicopter. The freight depot sends ${patrols.description}, one per site lost. The pump yard fuels the second patrol. The transfer station directs linked guns for ${RESPONSE_SECONDS} seconds after each loss. Shoot red stripes for ${Math.round(RAID_BREACH_FRACTION * 100)}% site damage.`;
};

export interface RaidSupport {
	readonly battery: readonly number[];
	response?: {
		readonly time: number;
		readonly lost: readonly number[];
		readonly effects: ReadonlyMap<number, string>;
		readonly messages: readonly string[];
	};
}

// Split the surveyed guns between the station network and independent crews.
// Killing a linked gun never transfers its duties to a different emplacement.
export const raidSupport = function (enemies: readonly Unit[]): RaidSupport {
	const guns = enemies.filter(function (enemy) { return enemy.kind === 'artillery'; });
	return { battery: guns.filter(function (_, i) { return i % 2 === 0; }).map(function (gun) { return gun.id; }) };
};

export const batteryReady = function (mission: MissionRuntime | undefined, gun: Unit, time: number) {
	const support = mission?.raidSupport;
	if (!support?.battery.includes(gun.id)) return true;
	return !gun.batteryOffline && support.response !== undefined && time < support.response.time + RESPONSE_SECONDS;
};

export const raidSiteRole = function (mission: MissionRuntime, index: number) {
	if (!mission.raidSupport) return;
	const [, depot, , pumps] = mission.raidTargets ?? [];
	switch (index) {
		case 0: return mission.progress === 0 ? 'Air reserve' : 'Tank farm';
		case 1: return mission.progress === 0 || mission.progress === 1 && pumps?.hp ? 'Patrols' : 'Depot';
		case 2: return 'Battery';
		case 3: return mission.progress < 2 && depot?.hp ? 'Patrol fuel' : 'Pumps';
		default: return;
	}
};

// Resolve losses together after all impacts for this tick. A site destroyed
// alongside another cannot answer that alarm. Committed forces stay in play.
export const respondToRaid = function (state: CombatStateView, dispatch: (spawn: MissionSpawn) => boolean) {
	const mission = state.mission;
	const support = mission?.raidSupport;
	if (!mission?.raidTargets || !support) return;
	const [farm, depot, station, pumps] = mission.raidTargets;
	if (!farm || !depot || !station || !pumps) return;
	const previous = support.response?.lost ?? [];
	const lost = mission.raidTargets.flatMap(function (site, index) { return site.hp <= 0 ? [index] : []; });
	const effects = new Map<number, string>();
	if (!previous.length && !farm.hp) effects.set(0, 'Farm reserve grounded');
	if (previous.length < 2 && !previous.includes(1) && !previous.includes(3)) {
		if (!depot.hp) effects.set(1, 'Depot patrols stopped');
		else if (!pumps.hp) effects.set(3, 'Second patrol cancelled');
	}
	if (!station.hp && !previous.includes(2)) {
		for (const gun of state.enemies) {
			if (!support.battery.includes(gun.id)) continue;
			gun.batteryOffline = true;
			delete gun.artilleryAim;
		}
		effects.set(2, 'Battery offline');
	}
	const messages = [...effects.values()];
	if (!previous.length && farm.hp && dispatch({ x: farm.x, y: farm.y, kind: 'helicopter' })) messages.push('Farm reserve inbound');
	for (const [loss, kind] of depotPatrols(mission.contract.tier).vehicles.entries()) {
		if (!depot.hp || loss >= lost.length || loss === 1 && !pumps.hp) break;
		if (loss < previous.length) continue;
		if (dispatch({ x: depot.x, y: depot.y, kind })) messages.push(kind === 'tank' ? 'Depot tank inbound' : 'Depot air patrol inbound');
	}
	support.response = { time: state.time, lost, effects, messages };
};
