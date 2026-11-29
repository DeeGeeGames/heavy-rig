import { weaponsStep, type CombatStateView, type Controls } from '../src/simulation';

export const holdTriggers = function (state: CombatStateView, controls: Controls, ticks: number) {
	for (let tick = 0; tick < ticks; tick++) weaponsStep(state, controls, 1 / 60);
};
