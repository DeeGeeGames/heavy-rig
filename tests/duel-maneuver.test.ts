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
