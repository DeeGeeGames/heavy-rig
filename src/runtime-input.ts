import { definePlugin } from 'ecspresso';
import type { FrameId } from './frames';
import { weaponSlots, type WeaponIndex } from './hardpoints';
import type { Controls } from './simulation';

export const hardpointFire = function (frame: FrameId, pressed: (weapon: WeaponIndex, slot: WeaponIndex) => boolean): Controls['fire'] {
	const [first, second, third, fourth] = weaponSlots(frame);
	const fire: [...Controls['fire']] = [false, false, false, false];
	fire[first] = pressed(0, first);
	fire[second] = pressed(1, second);
	fire[third] = pressed(2, third);
	fire[fourth] = pressed(3, fourth);
	return fire;
};

// DOM adapters keep physical KeyboardEvent.code bindings, independent touch
// pointers, and controller ownership. This bridge owns their fixed-step handoff.
export const createRuntimeInput = function () {
	let fire: Controls['fire'] = [false, false, false, false];
	let coolant = false;
	let stop = false;
	const clear = function () {
		fire = [false, false, false, false]; coolant = false; stop = false;
	};
	const sample = function (controls: Controls) {
		fire = [fire[0] || controls.fire[0], fire[1] || controls.fire[1], fire[2] || controls.fire[2], fire[3] || controls.fire[3]];
		coolant ||= controls.coolant;
		stop ||= controls.stop;
	};
	const consume = function (controls: Controls): Controls {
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
