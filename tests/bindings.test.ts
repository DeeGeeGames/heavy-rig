import { expect, test } from 'bun:test';
import { defaultController, defaultKeyboard } from '../src/bindings';
import { parseProfile } from '../src/profile';
import { createGamepadInput, type GamepadSnapshot } from '../src/gamepad';

test('retired desktop targeting shortcuts cannot return through a saved key or mouse binding', function () {
	const settings = parseProfile(JSON.stringify({ settings: {
		keyboard: { 'target-nearest': ['Mouse4'], 'target-next': ['KeyT', 'Tab'], stop: ['KeyZ'] },
		controller: { 'target-nearest': 3, 'target-next': 11 },
	} })).settings;
	expect(settings.keyboard).toEqual({ ...defaultKeyboard(), stop: ['KeyZ'] });
	expect(settings.keyboard).not.toHaveProperty('target-nearest');
	expect(settings.keyboard).not.toHaveProperty('target-next');
	expect(settings.controller).toEqual(defaultController());
});

test('device mappings survive reload independently and invalid storage retains usable defaults', function () {
	const settings = parseProfile(null).settings;
	settings.keyboard.forward = ['KeyI']; settings.controller['mount-0'] = 3;
	const restored = parseProfile(JSON.stringify({ settings })).settings;
	expect(restored.keyboard.forward).toEqual(['KeyI']); expect(restored.controller['mount-0']).toBe(3);
	expect(restored.keyboard['indicator-info']).toEqual([]);
	expect(restored.keyboard['mount-0']).toEqual(defaultKeyboard()['mount-0']);
	const oldKeyboard = parseProfile(JSON.stringify({ settings: { keyboard: { sprint: ['KeyL'] } } })).settings.keyboard;
	expect(oldKeyboard.sprint).toEqual(['KeyL']); expect(oldKeyboard.headlights).toEqual([]);
	const corrupt = parseProfile(JSON.stringify({ settings: { keyboard: { forward: ['Escape'], stop: ['Mouse9'] }, controller: { 'mount-0': 9, coolant: -1 } } })).settings;
	expect(corrupt.keyboard).toEqual(defaultKeyboard()); expect(corrupt.controller).toEqual(defaultController());
});

test('legacy profiles pick up the default A/X swap without overwriting a custom X binding', function () {
	const legacy = function (controller: Record<string, number>) {
		return parseProfile(JSON.stringify({ settings: { controller } })).settings.controller;
	};
	expect(legacy({ stop: 2, 'mount-0': 10 })).toMatchObject({ stop: 0, zoom: 2, 'mount-0': 10 });
	expect(legacy({ stop: 7, 'mount-0': 2 })).toMatchObject({ stop: 7, zoom: 0, 'mount-0': 2 });
	const restored = legacy({ stop: 2, zoom: 0 });
	expect(restored).toMatchObject({ stop: 2, zoom: 0 });
	expect(legacy(restored)).toEqual(restored);
});

test('stock controllers move vent to Y while custom controls keep their assignments across reloads', function () {
	const previous = { stop: 0, sprint: 10, zoom: 2, 'mount-0': 7, 'mount-1': 6, 'mount-2': 5, 'mount-3': 4, coolant: 1 };
	const restore = function (controller: Record<string, number>) {
		return parseProfile(JSON.stringify({ settings: { controller } })).settings.controller;
	};
	expect(restore(previous)).toMatchObject({ dash: 1, coolant: 3 });
	const custom = restore({ ...previous, sprint: 3 });
	expect(custom).toMatchObject({ sprint: 3, coolant: 1, dash: 10 });
	expect(Object.values(custom)).toHaveLength(new Set(Object.values(custom)).size);
	expect(restore({ ...previous, dash: 3 })).toMatchObject({ dash: 3, coolant: 1 });
});

test('Sprint migration preserves custom controls and independent activation modes', function () {
	const old = { stop: 0, zoom: 2, 'mount-0': 10, 'mount-1': 6, 'mount-2': 5, 'mount-3': 4, coolant: 1 };
	const restored = parseProfile(JSON.stringify({ settings: { controller: old } })).settings.controller;
	expect(restored).toMatchObject(old);
	expect(restored.sprint).toBe(7);
	const migrated = parseProfile(JSON.stringify({ settings: {
		controller: { zoom: 2, cruise: 16 }, keyboard: { 'indicator-info': ['ShiftLeft'] },
		keyboardSprintMode: 'toggle', controllerSprintMode: 'hold',
	} })).settings;
	expect(migrated.controller.sprint).toBe(16);
	expect(migrated.keyboard.sprint).toEqual([]);
	expect(migrated.keyboard['indicator-info']).toEqual(['ShiftLeft']);
	expect(parseProfile(JSON.stringify({ settings: migrated })).settings).toEqual(migrated);
	expect(parseProfile(JSON.stringify({ settings: { controller: restored } })).settings.controller).toEqual(restored);
});

test('remapped fire requires neutral after a transition and remains separate from default trigger', function () {
	const input = createGamepadInput(); const bindings = { ...defaultController(), 'mount-0': 3 };
	const pad = function (buttons: number[]): GamepadSnapshot { return { connected: true, mapping: 'standard', index: 0, id: 'test', axes: [0, 0, 0, 0], buttons: Array.from({ length: 18 }, function (_, index) { return { pressed: buttons.includes(index), value: buttons.includes(index) ? 1 : 0, touched: false }; }) }; };
	input.read([pad([])], 0, bindings); input.read([pad([0])], 1, bindings); input.read([pad([])], 2, bindings);
	expect(input.read([pad([3])], 3, bindings).fire[0]).toBe(true);
	input.requireNeutral(); expect(input.read([pad([3])], 4, bindings).fire[0]).toBe(false);
	input.read([pad([])], 5, bindings); expect(input.read([pad([7])], 6, bindings).fire[0]).toBe(false);
	expect(input.read([pad([3])], 7, bindings).fire[0]).toBe(true);
});
