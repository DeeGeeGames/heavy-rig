import { expect, test } from 'bun:test';
import { RIG_RADIUS } from '../src/combat-spatial';
import { terrainPointClear } from '../src/field-terrain';
import { duelBoost } from '../src/duel-maneuver';
import { createSituationMission } from '../src/situation-sim';
import { coolingStep, createState, distance, movementStep, spawningStep, step, type Controls } from '../src/simulation';

const dt = 1 / 60;
const lane = function (frame: 'kestrel' | 'warden' | 'blackstep') {
	const state = createSituationMission({ kind: 'clearance', duel: true, frame, tier: 5, wing: [], planetId: 'meridian' }, 34, 'standard');
	const rival = state.enemies[0];
	const mission = state.mission;
	if (!rival || !mission) throw new Error('Missing duel');
	mission.map.terrain = { roads: [], obstacles: [] };
	const player = state.player;
	player.x = player.y = 1000;
	player.angle = player.turret = 0;
	rival.x = 1800; rival.y = 1000;
	rival.angle = rival.hullAngle = Math.PI;
	const idle: Controls = { drive: 0, turn: 0, stop: false, aim: rival, fire: [false, false, false, false], coolant: false };
	const drive = function (commands: Partial<Controls>, ticks = 1) {
		const input = { ...idle, ...commands };
		for (let i = 0; i < ticks; i++) {
			coolingStep(state, input, dt);
			movementStep(state, input, dt);
		}
	};
	return { state, player, rival, mission, idle, drive };
};

test('ordinary Tank cruise stops at a live ground rig and resumes when the path clears', function () {
	const state = createState();
	const player = state.player;
	player.angle = 0; player.throttle = 1;
	const target = { id: 1, kind: 'striker' as const, heavy: false, x: player.x + 160, y: player.y, hp: 100, maxHp: 100, angle: 0, cooldown: 0 };
	state.enemies = [target, { ...target, id: 2, kind: 'tank', x: player.x + 80 }];
	const cruise: Controls = { drive: 0, turn: 0, stop: false, aim: target, fire: [false, false, false, false], coolant: false };
	for (let tick = 0; tick < 180; tick++) movementStep(state, cruise, dt);
	expect(distance(player, target)).toBeCloseTo(2 * RIG_RADIUS);
	expect(player.speed).toBeCloseTo(0);
	expect(player.throttle).toBe(1);
	target.hp = 0;
	for (let tick = 0; tick < 90; tick++) movementStep(state, cruise, dt);
	expect(player.x).toBeGreaterThan(target.x);
});

test('grazing a rival during a dash slides along it without converting thrust to cruise', function () {
	for (const frame of ['kestrel', 'warden', 'blackstep'] as const) {
		const { state, player, rival, drive } = lane(frame);
		const boost = duelBoost(state);
		if (!boost) throw new Error('Missing dash');
		rival.x = player.x + 65; rival.y = player.y + 50;
		for (let tick = 0; tick < Math.round(boost.duration / dt); tick++) {
			drive(tick === 0 ? { throttleTarget: 1, heading: 0, boost: true } : { throttleTarget: 0 });
			expect(distance(player, rival)).toBeGreaterThanOrEqual(2 * RIG_RADIUS - 1e-6);
		}
		expect(player.x).toBeGreaterThan(rival.x);
		expect(player.y).toBeLessThan(1000);
		const landing = { x: player.x, y: player.y };
		drive({ throttleTarget: 0 }, 60);
		expect(distance(player, landing)).toBeCloseTo(0);
		expect(player.speed).toBe(0);
	}
});

test('a rival dashing into a rig against a wall stops at contact', function () {
	const { state, player, rival, mission, idle } = lane('warden');
	mission.map.terrain = { roads: [], obstacles: [{ kind: 'wall', x: 952, y: 1000, width: 40, depth: 500, height: 120 }] };
	rival.x = player.x + 100;
	rival.boostMotion = { x: -80, y: 0, duration: .3 };
	rival.boostUntil = .3;
	for (let tick = 0; tick < 18; tick++) step(state, idle, dt);
	expect(player.x).toBe(1000);
	expect(player.speed).toBe(0);
	expect(distance(player, rival)).toBeCloseTo(2 * RIG_RADIUS);
});

test('switching drives preserves reverse through a dash, accepts forward, and keeps Stop neutral', function () {
	const { player, drive } = lane('warden');
	drive({ throttleTarget: 1, heading: Math.PI }, 150);
	expect(player.arcadeBacking).toBe(true);
	drive({ boost: true, boostHeading: Math.PI });
	drive({}, 59);
	expect(player.angle).toBeCloseTo(0);
	expect(player.speed).toBeLessThan(0);
	expect(player.throttle).toBeLessThan(0);
	const retreat = player.x;
	drive({ throttleTarget: 1, heading: 0 }, 60);
	expect(player.x).toBeGreaterThan(retreat);
	drive({ throttleTarget: 0, stop: true });
	drive({}, 120);
	expect(player.throttle).toBe(0);
	expect(player.speed).toBeLessThan(5);
});

test('a rig occupying a reinforcement landing spot stays clear of the incoming rig', function () {
	const state = createSituationMission({ kind: 'defend', planetId: 'meridian', tier: 3, frame: 'warden', wing: [] }, 123, 'story');
	const map = state.mission?.map;
	if (!map?.terrain) throw new Error('Missing defense field');
	Object.assign(state.player, map.objective);
	spawningStep(state, dt);
	state.spawnIn = 0;
	spawningStep(state, dt);
	const drop = state.warnings[0];
	if (!drop?.drop) throw new Error('Missing reinforcement');
	state.player.x = drop.x; state.player.y = drop.y;
	spawningStep(state, drop.life);
	const rig = state.enemies[0];
	if (!rig) throw new Error('Missing deployed rig');
	expect(distance(state.player, drop)).toBe(0);
	expect(distance(state.player, rig)).toBeGreaterThanOrEqual(2 * RIG_RADIUS - 1e-6);
	expect(terrainPointClear(map.terrain, rig, RIG_RADIUS)).toBe(true);
});
