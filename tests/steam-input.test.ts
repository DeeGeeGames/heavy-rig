import { expect, test } from 'bun:test';
import { createSteamInputSampler, steamLaunchAppId } from '../desktop/steam-input';
import { defaultController } from '../src/bindings';
import { createGamepadInput, type GamepadSnapshot } from '../src/gamepad';

const fixture = function () {
	const ids = new Map<string, bigint>();
	const sets = new Map<bigint, bigint>();
	const id = function (name: string) {
		const stored = ids.get(name);
		if (stored !== undefined) return stored;
		const next = BigInt(ids.size + 1);
		ids.set(name, next);
		return next;
	};
	let connected = [42n, 44n];
	let available = true;
	const held = new Set<bigint>();
	const inactive = new Set<bigint>();
	const sticks = new Map<bigint, { x: number; y: number }>();
	const origins = new Map<bigint, number>();
	const sdk: Parameters<typeof createSteamInputSampler>[0] = {
		getActionSetHandle: function (name) { return available ? id(name) : 0n; }, getDigitalActionHandle: id, getAnalogActionHandle: id,
		getConnectedControllers: function () { return connected; },
		getGamepadIndexForController: function (handle) { return handle === 44n ? 0 : -1; },
		getInputTypeForHandle: function () { return 14; },
		activateActionSet: function (handle, set) { sets.set(handle, set); },
		getCurrentActionSet: function (handle) { return sets.get(handle) ?? 0n; },
		getDigitalActionData: function (_handle, action) { return { active: !inactive.has(action), state: held.has(action) }; },
		getAnalogActionData: function (_handle, action) { return { mode: 6, x: 0, y: 0, ...sticks.get(action), active: !inactive.has(action) }; },
		getDigitalActionOrigins: function (_handle, _set, action) { return [origins.get(action) ?? Number(action)]; },
		getAnalogActionOrigins: function (_handle, _set, action) { return [Number(action)]; },
		getStringForActionOrigin: function (origin) { return `Binding ${origin}`; },
		getGlyphPNGForActionOrigin: function () { return ''; },
		runFrame: function () {},
	};
	return {
		id, held, inactive, sticks, origins, sampler: createSteamInputSampler(sdk),
		disconnect: function () { connected = [44n]; },
		reconnect: function () { connected = [42n, 44n]; },
		available: function (value: boolean) { available = value; },
	};
};

const browserPad = function (...held: number[]): GamepadSnapshot {
	return { id: 'Browser Xbox', connected: true, mapping: 'standard', index: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, function (_, index) {
		const pressed = held.includes(index);
		return { pressed, touched: pressed, value: Number(pressed) };
	}) };
};

test('Steam launches must match the app stamped into the depot, including when the Deck flag is set', function () {
	expect(steamLaunchAppId('42', { SteamDeck: '1' })).toBeUndefined();
	expect(steamLaunchAppId('42', { SteamAppId: '7', SteamGameId: '42' })).toBeUndefined();
	expect(steamLaunchAppId('', {})).toBeUndefined();
	expect(steamLaunchAppId('42', { SteamGameId: '42' })).toBe(42);
});

test('Steam action-set transitions hold controller identity but never carry a held trigger into combat', function () {
	const f = fixture();
	const controls = createGamepadInput();
	const bindings = { ...defaultController(), 'mount-0': 3 };
	const read = function (context: 'menu' | 'gameplay', now: number) {
		return controls.read([browserPad(), ...f.sampler.sample(context, true, now)], now, bindings);
	};
	read('menu', 0);
	f.held.add(f.id('menu_select'));
	const claimed = read('menu', 16);
	expect(claimed.steamInput?.context).toBe('menu');
	expect(claimed.confirm).toBe(false);
	f.held.clear(); read('menu', 32);
	f.held.add(f.id('menu_select'));
	expect(read('menu', 48).confirm).toBe(true);
	controls.requireNeutral();
	f.held.clear(); f.held.add(f.id('game_fire_one'));
	const entering = read('gameplay', 64);
	expect(entering.id).toBe(claimed.id);
	expect(entering.ready).toBe(false);
	expect(entering.fire).toEqual([false, false, false, false]);
	f.held.clear(); read('gameplay', 80);
	f.inactive.add(f.id('game_lights'));
	f.sticks.set(f.id('game_drive'), { x: -.40, y: .65 });
	f.sticks.set(f.id('game_aim'), { x: .85, y: -.50 });
	f.held.add(f.id('game_fire_one')); f.held.add(f.id('game_fire_three'));
	const combat = read('gameplay', 96);
	expect(combat.fire).toEqual([true, false, true, false]);
	expect(combat.drive).toBeGreaterThan(.5); expect(combat.turn).toBeLessThan(0);
	expect(combat.aimX).toBeGreaterThan(.8); expect(combat.aimY).toBeGreaterThan(0);

	f.origins.set(f.id('game_fire_one'), 128);
	expect(read('gameplay', 400).steamInput?.glyphs[7]?.label).toBe('Binding 128');
	f.disconnect();
	const lost = read('gameplay', 416);
	expect(lost.lost).toBe(true); expect(lost.fire.every(function (pressed) { return !pressed; })).toBe(true);
	f.reconnect();
	expect(read('gameplay', 432).connected).toBe(false);
});

test('the existing browser controller remains available during Steam handle startup and keeps its saved bindings', function () {
	const f = fixture();
	f.available(false);
	const controls = createGamepadInput();
	const bindings = { ...defaultController(), 'mount-0': 14 };
	const read = function (now: number, ...held: number[]) {
		return controls.read([browserPad(...held), ...f.sampler.sample('gameplay', true, now)], now, bindings);
	};
	read(0); read(16, 0); read(32);
	expect(read(48, 14).fire[0]).toBe(true);
	f.available(true);
	expect(f.sampler.sample('gameplay', true, 110)).toHaveLength(1);
	expect(read(128, 14).id).toBe('Browser Xbox');
	expect(read(144, 14).fire[0]).toBe(true);
});

test('a late Steam action cannot fire on an existing hold and does not block an independent weapon', function () {
	const f = fixture();
	const controls = createGamepadInput();
	const read = function (context: 'menu' | 'gameplay', now: number) { return controls.read(f.sampler.sample(context, true, now), now); };
	read('menu', 0);
	f.held.add(f.id('menu_select')); read('menu', 16);
	f.held.clear(); read('menu', 32);
	controls.requireNeutral();
	const fire = f.id('game_fire_one');
	f.held.add(fire); f.inactive.add(fire);
	expect(read('gameplay', 48).fire[0]).toBe(false);
	f.inactive.clear(); f.held.add(f.id('game_fire_three'));
	expect(read('gameplay', 64).fire).toEqual([false, false, true, false]);
	f.held.clear(); read('gameplay', 80);
	f.held.add(fire);
	expect(read('gameplay', 96).fire).toEqual([true, false, false, false]);
});
