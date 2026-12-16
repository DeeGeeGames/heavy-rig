import { expect, test } from 'bun:test';
import { createMount } from '../src/arsenal';
import { targetSolution } from '../src/overlay';
import { GUIDED_TEST_RANGE } from './missile-fixture';
import { createState, coneTarget, movementStep, coolingStep, weaponsStep, projectilesStep, missileTracking, missileLockLabel, MISSILE_MIN_RANGE, type Controls, type Unit } from '../src/simulation';

const dt = 1 / 60;
const target = function (id: number, x: number, y: number): Unit { return { id, x, y, kind: 'striker', hp: 1000, maxHp: 1000, angle: 0, cooldown: 999, heavy: false }; };
const setup = function () {
	const state = createState({ frame: 'morrow' }); Object.assign(state.player, { x: 80, angle: 0, turret: 0 });
	const first = target(101, state.player.x + GUIDED_TEST_RANGE, state.player.y); const second = target(102, first.x, state.player.y + 150);
	state.enemies = [first, second];
	const controls: Controls = { drive: 0, turn: 0, stop: false, aim: first, targetId: first.id, fire: [false, false, false, false], coolant: false };
	return { state, first, second, controls };
};
const track = function (state: ReturnType<typeof createState>, controls: Controls, ticks: number) { for (let tick = 0; tick < ticks; tick++) weaponsStep(state, controls, dt); };

test('controller missiles lock off center without steering, then drop acquisition when the torso turns away', function () {
	const { state, first, controls } = setup();
	state.enemies = [first];
	first.y += GUIDED_TEST_RANGE * Math.tan(16.75 * Math.PI / 180);
	const visible = function () { return true; };
	expect(coneTarget(state, visible)).toBe(first.id);
	const held: Controls = { ...controls, aim: { x: first.x, y: state.player.y, controller: true } };
	for (let tick = 0; tick < 90; tick++) {
		movementStep(state, held, dt);
		weaponsStep(state, held, dt);
	}
	expect(state.player.turret).toBeCloseTo(0);
	expect(missileLockLabel(state, first.id)).toBe('LOCKED 100%');
	weaponsStep(state, { ...held, fire: [true, false, false, false] }, dt);
	expect(state.shots.length).toBeGreaterThan(0);
	state.player.turret = -0.25 * Math.PI / 180;
	expect(coneTarget(state, visible)).toBeUndefined();
	weaponsStep(state, held, dt);
	expect(state.player.targetId).toBeUndefined();
	expect(state.player.missileLock).toBeUndefined();
});

test('dual Needle pods stream the Trident fan without skipping ahead when short on ammo', function () {
	const launch = function (weapon: 'stream-missiles-4' | 'cluster-missiles-4') {
		const { state, first, controls } = setup();
		state.loadout = [{ ...createMount(weapon), slot: 0 }, { ...createMount(weapon), slot: 1, rounds: 2 }];
		track(state, controls, 90);
		track(state, { ...controls, fire: [true, true, false, false] }, 1);
		return { state, first, controls };
	};
	const trident = launch('cluster-missiles-4');
	expect(trident.state.shots).toHaveLength(6);
	const needle = launch('stream-missiles-4');
	expect(needle.state.shots.map(function (shot) { return shot.slot; })).toEqual([0, 1]);
	track(needle.state, needle.controls, 5);
	expect(needle.state.shots).toHaveLength(2);
	track(needle.state, needle.controls, 1);
	expect(needle.state.shots.map(function (shot) { return shot.slot; })).toEqual([0, 1, 0, 1]);
	track(needle.state, needle.controls, 12);
	expect(needle.state.shots.map(function (shot) { return shot.slot; })).toEqual([0, 1, 0, 1, 0, 0]);
	for (const slot of [0, 1]) {
		const bearings = function (state: typeof needle.state) {
			return state.shots.filter(function (shot) { return shot.slot === slot; })
				.map(function (shot) { return Math.atan2(shot.vy, shot.vx); });
		};
		const expected = bearings(trident.state);
		const actual = bearings(needle.state);
		expect(actual).toHaveLength(expected.length);
		expected.forEach(function (bearing, index) { expect(actual[index]).toBeCloseTo(bearing, 10); });
	}
	expect(needle.state.shots.every(function (shot) { return shot.target === needle.first.id; })).toBe(true);
	expect(needle.state.loadout[1]?.rocketVolley).toBeUndefined();
	for (const [volley, speed] of [[needle, 2400], [trident, 2160]] as const) {
		for (const shot of volley.state.shots) expect(Math.hypot(shot.vx, shot.vy, shot.vElevation ?? 0)).toBeCloseTo(speed, 8);
	}
});

test('selected tracking gates spending, holds for grace, decays, and never transfers acquisition between targets', function () {
	const { state, first, second, controls } = setup();
	const supplies = JSON.stringify(state.loadout);
	track(state, { ...controls, fire: [true, false, false, false] }, 60);
	expect(state.shots).toHaveLength(0); expect(state.player.heat).toBe(0); expect(JSON.stringify(state.loadout)).toBe(supplies);
	expect(state.player.missileLock?.progress).toBeCloseTo(2 / 3);
	state.player.angle = Math.PI;
	const originalX = first.x; first.x += 2000;
	track(state, controls, 18); expect(state.player.missileLock?.progress).toBeCloseTo(2 / 3);
	track(state, controls, 9); expect(state.player.missileLock?.progress).toBeCloseTo(2 / 3 - 0.1);
	expect(missileTracking(state, first.id)).toBe('OUT OF RANGE');
	first.x = originalX;
	track(state, controls, 60); expect(missileLockLabel(state, first.id)).toContain('LOCKED');
	track(state, { ...controls, targetId: second.id }, 1); expect(state.player.missileLock?.targetId).toBe(second.id); expect(state.player.missileLock?.progress).toBeCloseTo(1 / 90);
	track(state, controls, 1); expect(state.player.missileLock?.progress).toBeCloseTo(1 / 90);
});

test('visibility and range interrupt acquisition, reload stays independent, and launched guidance survives selection loss', function () {
	const { state, first, second, controls } = setup();
	const blocker = target(103, state.player.x + 200, state.player.y); state.enemies.push(blocker);
	track(state, controls, 90); expect(missileTracking(state, first.id)).toBe('BLOCKED'); expect(state.player.missileLock?.progress).toBe(0);
	blocker.y += 200;
	first.x += 2000; track(state, controls, 90); expect(missileTracking(state, first.id)).toBe('OUT OF RANGE'); expect(state.player.missileLock?.progress).toBe(0);
	first.x -= 2000;
	const mount = state.loadout[0]; if (!mount) throw new Error('Missing mount'); mount.cooldown = 2;
	track(state, controls, 90); expect(state.player.missileLock?.progress).toBeCloseTo(1); expect(mount.cooldown).toBe(2);
	weaponsStep(state, { ...controls, fire: [true, false, false, false] }, dt); expect(state.shots).toHaveLength(0);
	coolingStep(state, controls, 2); weaponsStep(state, { ...controls, fire: [true, false, false, false] }, dt);
	const missile = state.shots[0]; if (!missile) throw new Error('Missing locked missile'); expect(missile.target).toBe(first.id);
	track(state, { ...controls, targetId: second.id }, 1); track(state, { drive: 0, turn: 0, stop: false, aim: first, fire: [false, false, false, false], coolant: false }, 1);
	first.y += 180; const before = missile.vy; projectilesStep(state, 0.05);
	expect(missile.target).toBe(first.id); expect(missile.vy).toBeGreaterThan(before); expect(state.player.missileLock).toBeUndefined();
});

test('a close contact keeps its lock but cannot spend a shot until the missile can loft', function () {
	const { state, first, controls } = setup();
	track(state, controls, 90);
	const trigger: Controls = { ...controls, fire: [true, false, false, false] };
	const supplies = JSON.stringify(state.loadout);
	first.x = state.player.x + MISSILE_MIN_RANGE - 1;
	track(state, trigger, 1);
	expect(targetSolution(state, first, first)).toEqual({ guided: false, inRange: false });
	expect(state.shots).toHaveLength(0);
	expect(state.player.heat).toBe(0);
	expect(JSON.stringify(state.loadout)).toBe(supplies);
	first.x++;
	track(state, trigger, 1);
	const missile = state.shots[0];
	if (!missile) throw new Error('Expected a missile at minimum range');
	const pitch = function () { return Math.atan2(missile.vElevation ?? 0, Math.hypot(missile.vx, missile.vy)); };
	expect(pitch()).toBeCloseTo(Math.PI / 6);
	const launchHeight = missile.elevation ?? 0;
	let peak = launchHeight;
	let previousPitch = pitch();
	let previousTurn = 0;
	let apexSamples = 0;
	for (let tick = 0; tick < 120 && state.shots.includes(missile); tick++) {
		projectilesStep(state, dt);
		peak = Math.max(peak, missile.elevation ?? 0);
		const current = pitch();
		const turn = current - previousPitch;
		if (Math.abs(current) < Math.PI / 18 && tick > 1) {
			expect(Math.abs(turn - previousTurn)).toBeLessThan(.01);
			apexSamples++;
		}
		previousPitch = current;
		previousTurn = turn;
	}
	expect(apexSamples).toBeGreaterThan(5);
	expect(peak).toBeGreaterThan(launchHeight + 15);
	expect(missile.elevation).toBeLessThan(peak);
	expect(first.hp).toBeLessThan(first.maxHp);
});

test.each([15, 30])('standard missiles lock and hit at 2,000 m on a %i° bearing while rockets fall short', function (degrees) {
	const bearing = degrees * Math.PI / 180;
	for (const [missile, rocket] of [['stream-missiles', 'stream-rockets'], ['cluster-missiles', 'cluster-rockets']] as const) {
		const state = createState({ frame: 'warden' });
		Object.assign(state.player, { x: 32, y: 80, angle: bearing, turret: bearing });
		state.loadout = [{ ...createMount(missile), slot: 2 }, { ...createMount(rocket), slot: 3 }];
		const contact = target(101, state.player.x + 2001 * Math.cos(bearing), state.player.y + 2001 * Math.sin(bearing));
		state.enemies = [contact];
		const controls: Controls = { drive: 0, turn: 0, stop: false, aim: contact, targetId: contact.id, fire: [false, false, false, false], coolant: false };
		expect(missileTracking(state, contact.id)).toBe('OUT OF RANGE');
		contact.x = state.player.x + 2000 * Math.cos(bearing);
		contact.y = state.player.y + 2000 * Math.sin(bearing);
		expect(missileTracking(state, contact.id)).toBe('TRACKING');
		weaponsStep(state, { ...controls, fire: [false, false, true, true] }, dt);
		expect(state.shots.map(function (shot) { return shot.kind; })).toEqual(['rocket']);
		const advance = function (ticks: number) {
			for (let tick = 0; tick < ticks; tick++) { weaponsStep(state, controls, dt); projectilesStep(state, dt); }
		};
		advance(90);
		expect(state.shots).toHaveLength(0); expect(contact.hp).toBe(contact.maxHp);
		expect(missileLockLabel(state, contact.id)).toContain('LOCKED');
		weaponsStep(state, { ...controls, fire: [false, false, true, false] }, dt);
		advance(120);
		expect(state.stats.shotsHit).toBe(2); expect(contact.hp).toBeLessThan(contact.maxHp);
	}
});
