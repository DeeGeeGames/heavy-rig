import type { Contract, MissionMap } from './campaign-types';
import { FACILITY_TARGET_ID } from './missions';

export const missionSiteName = function (map: MissionMap | undefined, index: number) {
	return map?.terrain?.compounds?.find(function (compound) { return compound.siteIndex === index; })?.name;
};

export const missionFacilityName = function (map: MissionMap | undefined, targetId: number) {
	if (!map) return undefined;
	const index = targetId === FACILITY_TARGET_ID
		? map.sites.findIndex(function (site) { return site.x === map.objective.x && site.y === map.objective.y; })
		: -2 - targetId;
	return missionSiteName(map, index);
};

export const isOptionalOutpost = function (contract: Pick<Contract, 'kind' | 'fieldLayout'>, index: number) {
	return contract.fieldLayout === 'spread-sites' && index < 2
		&& (contract.kind === 'recovery' || contract.kind === 'assassination' || contract.kind === 'demolition');
};
