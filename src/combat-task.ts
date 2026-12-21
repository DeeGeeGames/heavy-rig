import { getWeapon, withinWeaponRange, type WeaponDefinition } from './arsenal';
import { usableMount } from './combat-resources';
import { PICKUP_BOARD_AT, PICKUP_LIFT_AT } from './launch-surface';
import { missionObjective } from './missions';
import { distance, insideMissileMinimumRange, MISSILE_MIN_RANGE, playerCombatTargets, type CombatStateView } from './simulation';

interface CombatTask {
	title: string;
	detail: string;
}

interface TaskContext {
	pickupTime: number | undefined;
	escapeGuide: string | undefined;
	drill: { progress: string; title: string; instruction: string } | undefined;
	practice: boolean;
}

export const compactWeaponName = function (weapon: WeaponDefinition) {
	if (weapon.modelId === 'machine-gun') return 'MG';
	if (weapon.modelId === 'ppc') return 'PPC';
	return (weapon.name.split(' · ')[0] ?? weapon.name).replace('HAILSTORM/', 'HAIL/').replace('TRIDENT/', 'TRI/');
};

export const duelCue = function (state: CombatStateView, input: 'keyboard' | 'gamepad' | 'touch') {
	const { mission, player } = state;
	if (!mission?.contract.duel || mission.stage !== 'active' || player.hp <= 0) return '';
	// An unseen rival's position must never influence the advice.
	const rival = playerCombatTargets(state)[0];
	const weapons = state.loadout.filter(usableMount).map(function (mount) { return getWeapon(mount.weapon); });
	const missiles = weapons.some(function (weapon) { return weapon.kind === 'missile'; });
	if (!rival) {
		if (mission.map.timeOfDay !== 'night') return 'Scout the road from cover';
		if (!player.headlightsOn) return 'Turn on your headlights to search';
		return missiles ? `Move and sweep ahead · missiles need ${MISSILE_MIN_RANGE.toLocaleString()} m` : 'Move between sheds and sweep with your searchlight';
	}
	const range = distance(player, rival.body);
	if (missiles && insideMissileMinimumRange(range)) {
		const backup = weapons.find(function (weapon) { return weapon.kind !== 'missile' && withinWeaponRange(range, weapon.range); });
		if (!backup) return `Back off to ${MISSILE_MIN_RANGE.toLocaleString()} m for missiles`;
		return `Too close for missiles · use ${input === 'touch' ? compactWeaponName(backup) : backup.name.split(' · ')[0]}`;
	}
	if (player.targetId === rival.id) return '';
	return input === 'keyboard' ? 'Aim with the mouse' : input === 'touch' ? 'NEAREST to track' : 'Aim with the right stick';
};

export const combatTask = function (state: CombatStateView, { pickupTime, escapeGuide, drill, practice }: TaskContext): CombatTask {
	if (pickupTime !== undefined) {
		const escape = state.mission?.contract.id === 'intro-escape';
		const craft = escape ? 'Shuttle' : 'Dropship';
		const detail = pickupTime < PICKUP_BOARD_AT ? craft + ' inbound' : pickupTime < PICKUP_LIFT_AT ? escape ? 'Boarding' : 'Squad boarding' : craft + ' departing';
		return { title: 'Extraction', detail };
	}
	if (escapeGuide !== undefined) {
		const mission = state.mission;
		const title = mission && mission.extractTime > 0 ? `Evacuation in ${Math.ceil(3 - mission.extractTime)}s` : `Reach evacuation · ${Math.round(distance(state.player, mission?.map.extraction ?? state.player))} m`;
		return { title, detail: mission && mission.extractTime > 0 ? 'Hold position' : escapeGuide };
	}
	if (drill) return { title: `Drill ${drill.progress} · ${drill.title}`, detail: drill.instruction };
	if (practice) return { title: 'Practice range', detail: 'Pause to change loadout' };
	const [title, ...detail] = missionObjective(state).split(' · ');
	return { title: title ?? 'Protect Relay 09', detail: detail.join(' · ') };
};
