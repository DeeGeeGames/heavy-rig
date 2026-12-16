import { expect, test } from 'bun:test';
import { createFireGroups } from '../src/fire-groups';
import { playerFiringSolution, step, type Controls } from '../src/simulation';
import { createSituationMission } from '../src/situation-sim';

const duel = function (frame: 'kestrel' | 'warden' | 'blackstep') {
	const state = createSituationMission({ kind: 'clearance', duel: true, frame, tier: 10, wing: [], planetId: 'meridian' }, 34, 'standard');
	const enemy = state.enemies[0];
	if (!enemy || !state.mission) throw new Error('Missing duel opponent');
	enemy.stationary = true;
	enemy.engaged = true;
	state.mission.map.terrain = { roads: [], obstacles: [] };
	state.player.x = enemy.x + 480;
	state.player.y = enemy.y;
	state.player.angle = state.player.turret = Math.PI;
	enemy.angle = enemy.hullAngle = 0;
	const input: Controls = { drive: 0, turn: 0, stop: true, aim: enemy, targetId: enemy.id, fire: [false, false, false, false], coolant: false };
	return { state, enemy, input };
};

test('a timed dash clears the committed cannon shot that hits a stationary rig', function () {
	for (const frame of ['kestrel', 'warden', 'blackstep'] as const) {
		for (const dodge of [false, true]) {
			const { state, enemy, input } = duel(frame);
			let released = false;
			for (let tick = 0; tick < 180; tick++) {
				const cue = enemy.windup;
				const boost = dodge && cue?.kind === 'cannon' && cue.release - state.time < .19 && !state.player.boostUntil;
				step(state, boost ? { ...input, stop: false, heading: Math.PI / 2, throttleTarget: 1, boost: true } : input, 1 / 60);
				const shell = state.shots.some(function (shot) { return shot.kind === 'cannon'; });
				if (released && (!shell || state.player.hp < 100)) break;
				released = shell;
			}
			expect(released).toBe(true);
			expect(state.player.hp === 100).toBe(dodge);
		}
	}
});

test('a hot boost finishes through reactor lockout without losing the latched throttle', function () {
	const { state, input } = duel('warden');
	state.player.heat = 80;
	state.player.throttle = .5;
	const start = state.player.x;
	for (let tick = 0; tick < 20; tick++) step(state, { ...input, stop: false, boost: true }, 1 / 60);
	expect(state.stats.overheats).toBe(1);
	expect(state.player.overheated).toBe(true);
	expect(state.player.throttle).toBe(.5);
	expect(start - state.player.x).toBeGreaterThan(70);
	expect(start - state.player.x).toBeLessThan(95);
});

test('chained Blackstep particle cannons keep half-cycle spacing through preparation', function () {
	const { state, input } = duel('blackstep');
	const groups = createFireGroups(state.frame, state.loadout);
	groups.toggle(1, 2);
	groups.switchMode(1);
	const shots: number[] = [];
	for (let tick = 0; tick < 115; tick++) {
		step(state, groups.resolve(state, { ...input, fire: [false, true, false, false] }, playerFiringSolution), 1 / 60);
		if (state.loadout.some(function (mount) { return mount.firing; })) shots.push(state.time);
	}
	expect(shots).toHaveLength(2);
	expect((shots[1] ?? 0) - (shots[0] ?? 0)).toBeCloseTo(1.2);
});

test('a sideways dash redirects Tank cruise, including reverse, without dragging the old velocity into the burst', function () {
	for (const sign of [1, -1]) {
		const { state, input } = duel('warden');
		const p = state.player;
		const { x, y } = p;
		p.speed = sign * 25;
		p.motorSpeed = sign * 60;
		p.throttle = sign * .6;
		const cruise = { ...input, stop: false };
		step(state, { ...cruise, boost: true, boostHeading: Math.PI / 2 }, 1 / 60);
		expect(p.angle).not.toBe(Math.PI);
		expect(Math.abs(p.angle - Math.PI)).toBeLessThan(Math.PI / 2);
		for (let tick = 1; tick < 18; tick++) step(state, { ...cruise, turn: -1, drive: 1 }, 1 / 60);
		expect(p.x).toBeCloseTo(x);
		expect(p.y).toBeGreaterThan(y + 60);
		expect(Math.sin(p.angle)).toBeCloseTo(sign);
		expect(p.speed).toBe(sign * 25);
		expect(p.throttle).toBe(sign * .6);
		const landing = p.y;
		step(state, cruise, 1 / 60);
		expect(p.x).toBeCloseTo(x);
		expect(p.y - landing).toBeCloseTo(25 / 60, 1);
	}
});

test('Arcade dash holds the launch direction and speed through stick release, while a centered dash follows actual travel', function () {
	for (const centered of [false, true]) {
		const { state, input } = duel('warden');
		const p = state.player;
		const { x, y } = p;
		p.speed = 40; p.throttle = .7; p.travelAngle = 0;
		const coast = { ...input, stop: false, throttleTarget: 0 };
		step(state, { ...coast, boost: true, heading: Math.PI / 2, boostHeading: centered ? null : Math.PI / 2 }, 1 / 60);
		for (let tick = 1; tick < 18; tick++) step(state, coast, 1 / 60);
		expect(p.speed).toBe(40);
		expect(p.throttle).toBe(.7);
		expect(p.travelAngle).toBeCloseTo(centered ? 0 : Math.PI / 2);
		step(state, coast, 1 / 60);
		expect(centered ? p.y - y : p.x - x).toBeCloseTo(0);
		expect(centered ? p.x - x : p.y - y).toBeGreaterThan(60);
	}
});

test('centered dash at rest costs nothing and STOP during thrust cancels cruise', function () {
	const { state, input } = duel('warden');
	const cruise = { ...input, stop: false };
	step(state, { ...cruise, boost: true }, 1 / 60);
	expect(state.player.boostReadyAt).toBeUndefined();
	expect(state.player.heat).toBe(0);
	state.player.throttle = .5;
	step(state, { ...cruise, boost: true, boostHeading: 0 }, 1 / 60);
	step(state, input, 1 / 60);
	for (let tick = 2; tick < 19; tick++) step(state, cruise, 1 / 60);
	expect(state.player.boostReadyAt).toBeGreaterThan(state.time);
	expect(state.player.throttle).toBe(0);
});

test('dashing during a sprint keeps weapons locked until the sprint ends', function () {
	const { state, input } = duel('kestrel');
	state.player.throttle = .6;
	const fire: Controls = { ...input, stop: false, fire: [true, true, false, false] };
	for (let tick = 0; tick < 16; tick++) {
		step(state, { ...fire, sprint: true, boost: tick === 1, boostHeading: Math.PI / 2 }, 1 / 60);
	}
	expect(state.player.boostReadyAt).toBeGreaterThan(state.time);
	expect(state.stats.shotsFired).toBe(0);
	step(state, fire, 1 / 60);
	expect(state.stats.shotsFired).toBeGreaterThan(0);
});
