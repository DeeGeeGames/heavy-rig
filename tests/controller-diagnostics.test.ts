import { expect, test } from 'bun:test';
import { createControllerDiagnostics } from '../src/controller-diagnostics';
import { createGamepadInput, type GamepadSnapshot } from '../src/gamepad';

test('analog activity cannot crowd out button and ownership edges in a Deck diagnostic capture', function () {
	const input = createGamepadInput();
	const lines: string[] = [];
	const report = createControllerDiagnostics(function (line) { lines.push(line); });
	const context = { screen: 'playing', focused: true, hidden: false, contextLost: false, pollFailed: false, prompts: 'steamdeck', aim: 'gamepad' };
	const sample = function (now: number, axis = 0, fire = false, connected = true) {
		const buttons = Array.from({ length: 17 }, function (_, index) {
			const pressed = fire && index === 7;
			return { pressed, touched: pressed, value: Number(pressed) };
		});
		const device: GamepadSnapshot = { axes: [axis, 0, 0, 0], buttons, connected, index: 0, id: 'Steam Deck', mapping: 'standard' };
		report(now, [device], input.read([device], now), context);
	};
	sample(0, 0, true);
	sample(16);
	for (let now = 32; now < 30000; now += 16) sample(now, (now % 400) / 500);
	expect(lines.length).toBeLessThanOrEqual(152);
	const beforePress = lines.length;
	sample(30000, .7, true);
	expect(lines).toHaveLength(beforePress + 1);
	expect(lines.at(-1)).toContain('"fire":[true,false,false,false]');
	sample(30016, 0, false, false);
	expect(lines).toHaveLength(beforePress + 2);
	expect(lines.at(-1)).toContain('"lost":true');
});
