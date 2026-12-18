import { definePlugin } from 'ecspresso';
import type { TriggerInputs } from './arsenal';
import type { GroupControls, GroupIndex } from './fire-groups';

export const groupFire = function (pressed: (index: GroupIndex) => boolean): TriggerInputs {
	return [pressed(0), pressed(1), pressed(2), pressed(3)];
};

// DOM adapters keep physical KeyboardEvent.code bindings, independent touch
// pointers, and controller ownership. This bridge owns their fixed-step handoff.
export const createRuntimeInput = function () {
	let fire: TriggerInputs = [false, false, false, false];
	let coolant = false;
	let stop = false;
	const clear = function () {
		fire = [false, false, false, false]; coolant = false; stop = false;
	};
	const sample = function (controls: GroupControls) {
		fire = groupFire(function (index) { return fire[index] || controls.fire[index]; });
		coolant ||= controls.coolant;
		stop ||= controls.stop;
	};
	const consume = function (controls: GroupControls): GroupControls {
		sample(controls);
		const result = { ...controls, fire, coolant, stop };
		clear();
		return result;
	};
	const input = { clear, sample, consume };
	const plugin = definePlugin('heavy-rig-input')
		.withResourceTypes<{ combatInput: typeof input }>()
		.install(function (world, onCleanup) {
			world.addResource('combatInput', input);
			onCleanup(clear);
		});
	return { ...input, plugin };
};
