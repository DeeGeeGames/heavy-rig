import type { GamepadSnapshot, PadInput } from './gamepad';

interface InputContext {
	screen: string;
	focused: boolean;
	hidden: boolean;
	contextLost: boolean;
	pollFailed: boolean;
	prompts: string;
	aim: string;
}

const rounded = function (value: number) { return Number.isFinite(value) ? Math.round(value * 100) / 100 : null; };
const ANALOG_INTERVAL_MS = 200;

export const createControllerDiagnostics = function (send: (line: string) => void) {
	let lastSample: string | undefined;
	let lastEdge: string | undefined;
	let lastSentAt = -Infinity;
	return function (now: number, pads: readonly (GamepadSnapshot | null)[], pad: PadInput, context: InputContext) {
		const devices = pads.filter(function (device): device is GamepadSnapshot { return device !== null && device.connected; }).slice(0, 8).map(function (device) {
			return {
				slot: device.index, id: device.id.slice(0, 96), mapping: device.mapping,
				axes: device.axes.slice(0, 8).map(rounded),
				buttons: device.buttons.slice(0, 20).flatMap(function (button, index) {
					return button.pressed || button.value > .05 ? [{ index, value: rounded(button.value), pressed: button.pressed }] : [];
				}),
			};
		});
		const ownership = {
			owner: pad.index ?? null, claimed: pad.claimed, lost: pad.lost,
			ready: pad.ready, takeoverAvailable: pad.takeoverAvailable, tookOver: pad.tookOver,
		};
		const actions = {
			confirm: pad.confirm, back: pad.back, pause: pad.pause, direction: pad.direction, department: pad.department, page: pad.page,
			fire: pad.fire, stop: pad.stop, coolant: pad.coolant, zoom: pad.zoom,
			targetNearest: pad.targetNearest, targetNext: pad.targetNext,
		};
		const edge = JSON.stringify({
			...context, ...ownership, ...actions, direction: context.screen === 'playing' ? undefined : pad.direction,
			devices: devices.map(function ({ slot, id, mapping, buttons }) {
				return [slot, id, mapping, buttons.flatMap(function ({ index, pressed, value }) {
					return pressed || (value ?? 0) > .35 ? [index] : [];
				})];
			}),
		});
		const elapsed = now - lastSentAt;
		// Stick and trigger noise must not consume the log before dock/undock.
		if (edge === lastEdge && elapsed < ANALOG_INTERVAL_MS) return;
		const sample = JSON.stringify({
			...context, devices, ...ownership,
			output: {
				...actions,
				drive: rounded(pad.drive), turn: rounded(pad.turn), aimX: rounded(pad.aimX), aimY: rounded(pad.aimY),
			},
		});
		if (sample === lastSample && elapsed < 1000) return;
		lastSample = sample; lastEdge = edge; lastSentAt = now;
		send(`{"atMs":${Math.round(now)},${sample.slice(1)}`);
	};
};
