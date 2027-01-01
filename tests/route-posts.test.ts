import { expect, test } from 'bun:test';
import { createRoutePost, operateRoutePost } from '../src/route-posts';
import { coneTarget, mouseAim, playerCombatTargets, step, type Controls, type Point } from '../src/simulation';
import { createSituationMission } from '../src/situation-sim';

const idle: Controls = { drive: 0, turn: 0, stop: false, aim: { x: 1500, y: 1000 }, fire: [false, false, false, false], coolant: false };
const approach = function () {
	const state = createSituationMission({ kind: 'assassination', planetId: 'meridian', tier: 1, frame: 'warden', wing: [] }, 176, 'standard');
	const mission = state.mission;
	if (!mission) throw new Error('Missing Priority Target mission');
	delete mission.map.terrain;
	Object.assign(state.player, { x: 1000, y: 1000, angle: 0, turret: 0 });
	// Put the command helicopter closest to the post but outside normal awareness.
	for (const [index, enemy] of state.enemies.entries()) Object.assign(enemy, { x: 2400 + 400 * index, y: 1000 });
	return { state, mission };
};

test('a radio needs uninterrupted sight and can divert just one idle vehicle without drawing out the command target', function () {
	const { state, mission } = approach();
	const radio = createRoutePost(state.nextId++, { x: 1300, y: 1000, kind: 'radio', facing: Math.PI });
	mission.routePosts = [radio];
	const advance = function (ticks: number) {
		for (let i = 0; i < ticks; i++) step(state, idle, 1 / 60);
	};
	const roster = state.enemies.length;
	advance(180);
	expect(radio.alarm).toBeGreaterThan(0);
	mission.map.terrain = { roads: [], obstacles: [{ x: 1150, y: 1000, width: 40, depth: 180, height: 90, kind: 'shed' }] };
	advance(120);
	expect(radio.alarm).toBe(0);
	delete mission.map.terrain;
	advance(239);
	expect(state.enemies.some(function (enemy) { return enemy.engaged; })).toBe(false);
	advance(241);
	const engaged = state.enemies.filter(function (enemy) { return enemy.engaged; });
	expect(engaged).toHaveLength(1);
	expect(engaged[0]?.id).not.toBe(mission.targetId);
	expect(state.enemies).toHaveLength(roster);
});

test('a Raid lookout needs sight to alert its own guard and cannot shoot at spotting range or call replacements', function () {
	const state = createSituationMission({ kind: 'raid', planetId: 'meridian', tier: 2, frame: 'kestrel', wing: [], timeOfDay: 'day' }, 317, 'standard');
	const mission = state.mission;
	const post = mission?.routePosts?.find(function (p) { return p.supportId !== undefined; });
	const guard = state.enemies.find(function (unit) { return unit.id === post?.supportId; });
	if (!mission || !post || !guard) throw new Error('Missing Raid lookout or garrison vehicle');
	const rig = { x: post.x + 1000, y: post.y, elevation: 45, halfHeight: 45, radius: 30 };
	const watch = function () {
		return operateRoutePost(post, { mission, rigs: [rig], enemies: state.enemies, time: 1, dt: 1 / 60, damageScale: 1 });
	};
	mission.map.terrain = { roads: [], obstacles: [{ x: post.x + 500, y: post.y, width: 40, depth: 180, height: 90, kind: 'shed' }] };
	expect(watch()).toBeUndefined();
	expect(guard.engaged).toBeFalsy();
	delete mission.map.terrain;
	expect(watch()).toBeUndefined();
	expect(guard.engaged).toBe(true);
	guard.hp = 0;
	watch();
	expect(state.enemies.filter(function (unit) { return unit.engaged && unit.hp > 0; })).toHaveLength(0);
});

test('automatic aim favors the garrison while direct fire can detonate a guarded fuel dump', function () {
	const { state, mission } = approach();
	const command = state.enemies.find(function (enemy) { return enemy.id === mission.targetId; });
	if (!command) throw new Error('Missing command vehicle');
	Object.assign(command, { x: 1550, y: 1010 });
	const fuel = createRoutePost(state.nextId++, { kind: 'fuel', x: 1300, y: 1000, facing: Math.PI });
	const guard = createRoutePost(state.nextId++, { kind: 'nest', x: 1300, y: 1075, facing: Math.PI });
	const outside = createRoutePost(state.nextId++, { kind: 'infantry', x: 1300, y: 1150, facing: Math.PI });
	mission.routePosts = [fuel, guard, outside];
	const inRange = function (_point: Point, range: number) { return range < 850; };
	expect(coneTarget(state, inRange)).toBe(command.id);
	const sight = mouseAim(state, { start: { x: fuel.x, y: fuel.y, elevation: 200 }, end: { x: fuel.x, y: fuel.y, elevation: 0 } }, inRange);
	expect(sight.id).toBe(fuel.id);
	for (let i = 0; i < 30; i++) step(state, { ...idle, aim: sight.aim, targetId: fuel.id, fire: [true, false, false, false] }, 1 / 60);
	expect(fuel.hp).toBe(0);
	expect(guard.hp).toBe(0);
	expect(outside.hp).toBe(outside.maxHp);
	expect(playerCombatTargets(state).some(function (target) { return target.body === guard; })).toBe(false);
	expect(mission.stage).toBe('active');
	expect(state.kills).toBe(0);
});

test('yard equipment accepts direct fire and overrun without taking aim priority or awarding combat credit', function () {
	const { state, mission } = approach();
	const fuel = createRoutePost(state.nextId++, { kind: 'cistern', x: 1300, y: 1000, facing: 0 });
	const crates = createRoutePost(state.nextId++, { kind: 'crates', x: 1300, y: 1080, facing: 0 });
	const tower = createRoutePost(state.nextId++, { kind: 'tower', x: 1450, y: 1050, facing: 0 });
	const truck = createRoutePost(state.nextId++, { kind: 'truck', x: 1600, y: 1020, facing: 0 });
	mission.routePosts = [truck, fuel, crates, tower];
	const near = function (_point: Point, range: number) { return range < 850; };
	expect(playerCombatTargets(state).filter(function (target) { return target.kind === 'post'; }).map(function (target) { return target.id; })).toEqual([truck.id]);
	expect(coneTarget(state, near)).toBe(truck.id);
	const sight = mouseAim(state, { start: { x: fuel.x, y: fuel.y, elevation: 200 }, end: { x: fuel.x, y: fuel.y, elevation: 0 } }, near);
	expect(sight.id).toBe(fuel.id);
	for (let i = 0; i < 30 && fuel.hp > 0; i++) step(state, { ...idle, aim: sight.aim, targetId: fuel.id, fire: [true, false, false, false] }, 1 / 60);
	expect(fuel.hp).toBe(0);
	expect(crates.hp).toBe(0);
	expect(tower.hp).toBe(tower.maxHp);
	Object.assign(state.player, { x: tower.x, y: tower.y });
	step(state, idle, 1 / 60);
	expect(tower.hp).toBe(0);
	expect(state.stats.damageDealt).toBe(0);
	expect(state.stats.killScore).toBe(0);
	expect(state.kills).toBe(0);
});
