import { CONVOY_SITES } from './convoy';
import type { Contract, MissionMap, MissionRuntime } from './campaign-types';
import { FACILITY_TARGET_ID } from './missions';

export const missionSiteName = function (map: MissionMap | undefined, index: number, contract?: Contract) {
	if (!map) return undefined;
	if (contract?.duel) return 'Rival deployment';
	if (map.commanderRoute && index === 0) return 'Departure motor pool';
	if (map.commanderRoute && index === 2) return 'Receiving garrison';
	if (map.convoyRoute) return CONVOY_SITES[index];
	if (contract?.reserveFlight) {
		if (index === 0) return 'Transmitter';
		const site = map.sites[index];
		if (site && site.x === map.objective.x && site.y === map.objective.y) return 'Data cache';
	}
	return map.terrain?.compounds?.find(function (compound) { return compound.siteIndex === index; })?.name;
};

export const missionFacilityName = function (mission: MissionRuntime | undefined, targetId: number) {
	if (!mission) return undefined;
	const part = mission.raidWeakPoints?.find(function (point) { return point.id === targetId; });
	if (part) return part.component;
	const { map, contract } = mission;
	if (contract.reserveFlight && targetId === FACILITY_TARGET_ID) return 'Transmitter';
	const index = targetId === FACILITY_TARGET_ID
		? map.sites.findIndex(function (site) { return site.x === map.objective.x && site.y === map.objective.y; })
		: -2 - targetId;
	return missionSiteName(map, index);
};

export const isOptionalOutpost = function (contract: Pick<Contract, 'kind' | 'fieldLayout' | 'warzone' | 'commanderTransfer'>, index: number) {
	if (contract.commanderTransfer) return index === 1;
	if (contract.warzone) return true;
	return contract.fieldLayout === 'spread-sites' && index < 2
		&& (contract.kind === 'recovery' || contract.kind === 'assassination' || contract.kind === 'demolition');
};
