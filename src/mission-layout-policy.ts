import type { Contract, MissionKind } from './campaign-types';

export const spreadDistrictCount = function (kind: MissionKind) {
	return kind === 'clearance' || kind === 'acquisition' ? 5 : 3;
};

export const newFieldLayout = function (kind: MissionKind): NonNullable<Contract['fieldLayout']> {
	return kind === 'defend' ? 'staged-defense' : 'spread-sites';
};

export const isSavedFieldLayout = function (kind: MissionKind, layout: unknown): boolean {
	return layout === newFieldLayout(kind) || kind === 'defend' && layout === 'extended-defense';
};

export const ACQUISITION_SECONDS = 4 * 60;
export const acquisitionSeconds = function (contract: Pick<Contract, 'fieldLayout'>): number {
	return contract.fieldLayout === 'spread-sites' ? 8 * 60 : ACQUISITION_SECONDS;
};
