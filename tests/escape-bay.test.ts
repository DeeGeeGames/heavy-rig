import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createCombatRuntime } from '../src/combat-runtime';
import { createBayLesson, createEscapeBay, type BayStep } from '../src/escape-bay';
import { createEscape, INTRO_FRAMES } from '../src/intro';
import { angleDelta, distance, playerCombatTargets, type Controls } from '../src/simulation';

for (const frame of INTRO_FRAMES) test(`${frame} can fire its first mount, hit an inert tank, and exit the bay without settling a mission`, async function () {
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	await world.initialize();
	try {
		const state = combat.attach(createEscapeBay(frame));
		const lesson = createBayLesson();
		const exit = state.mission?.map.extraction;
		if (!exit) throw new Error('The authored tutorial needs a bay exit');
		const neutral: Controls = { aim: { x: 100, y: 100 }, drive: 0, turn: 0, stop: false, fire: [false, false, false, false], coolant: false };
		let crossed = false;
		const step = function (input: Partial<Controls> = {}, manualAim = false) {
			const { x, y, angle, turret } = state.player;
			const before: BayStep = { before: { x, y, angle, turret }, shots: state.stats.shotsFired, damage: state.stats.damageDealt, stop: input.stop === true, manualAim, device: 'gamepad' };
			combat.setControls(function () { return lesson.prepare({ ...neutral, ...input }); });
			world.update(1 / 60);
			crossed ||= lesson.finishStep(state, before);
		};
		const walk = function (at: { x: number; y: number }): Partial<Controls> {
			return { aim: at, throttleTarget: 1, heading: Math.atan2(at.y - state.player.y, at.x - state.player.x) };
		};
		combat.setEnabled(true);
		expect(lesson.legs('tank')).toBe('arcade');
		expect(playerCombatTargets(state)).toHaveLength(0);
		step({ fire: [true, false, false, false] });
		expect(state.stats.shotsFired).toBe(0);
		for (let tick = 0; tick < 110 && lesson.stage === 'arcade'; tick++) step(walk({ x: 660, y: 400 }));
		expect(lesson.stage).toBe('tank');
		expect(lesson.legs('arcade')).toBe('tank');
		for (let tick = 0; tick < 160 && lesson.stage === 'tank'; tick++) step({ drive: 1, turn: 1 });
		expect(lesson.stage).toBe('stop');
		const throttle = state.player.throttle;
		step();
		expect(state.player.throttle).toBe(throttle);
		step({ stop: true });
		for (let tick = 0; tick < 160 && lesson.stage === 'stop'; tick++) step();
		expect(lesson.choice).toBe('legs');
		lesson.choose();
		expect(lesson.torso('rotate')).toBe('point');
		const aimAngle = state.player.angle - Math.PI / 3;
		const aim = { x: state.player.x + 300 * Math.cos(aimAngle), y: state.player.y + 300 * Math.sin(aimAngle) };
		for (let tick = 0; tick < 150 && lesson.stage === 'aim'; tick++) step({ aim, faceAim: true }, true);
		expect(lesson.stage).toBe('rotate');
		expect(lesson.torso('point')).toBe('rotate');
		for (let tick = 0; tick < 150 && lesson.stage === 'rotate'; tick++) step({ turretTurn: 1, aim }, true);
		expect(lesson.choice).toBe('torso');
		lesson.choose();
		const firing: Partial<Controls> = { aim, fire: [true, false, false, false] };
		for (let tick = 0; tick < 90 && lesson.stage === 'fire'; tick++) step(firing);
		expect(lesson.stage).toBe('nearest');
		const [first, second] = playerCombatTargets(state);
		if (first?.kind !== 'enemy' || second?.kind !== 'enemy') throw new Error('Target selection needs multiple real combat contacts');
		lesson.target('cycle', second.id);
		expect(lesson.stage).toBe('nearest');
		lesson.target('nearest', first.id);
		lesson.target('cycle', first.id);
		expect(lesson.stage).toBe('next');
		lesson.target('cycle', second.id);
		expect(lesson.stage).toBe('hit');
		const tank = second.body;
		const tankPosition = { x: tank.x, y: tank.y };
		const bearing = Math.atan2(tank.y - state.player.y, tank.x - state.player.x);
		for (let tick = 0; tick < 330 && lesson.stage === 'hit'; tick++) step({
			aim: tankPosition, targetId: tank.id, throttleTarget: 0, heading: bearing,
			turn: Math.sign(angleDelta(state.player.angle, bearing)), fire: [true, false, false, false],
		});
		expect(lesson.stage).toBe('exit');
		expect(state.mission?.bayExitOpen).toBe(true);
		expect(state.stats.damageDealt).toBeGreaterThan(0);
		expect(tank.hp).toBeLessThan(tank.maxHp);
		for (let tick = 0; tick < 240; tick++) step({ stop: true, aim: tankPosition });
		expect(distance(tank, tankPosition)).toBe(0);
		expect(tank.engaged).toBeUndefined();
		expect(state.stats.damageTaken).toBe(0);
		expect(state.shots.some(function (shot) { return shot.owner !== undefined; })).toBe(false);
		expect(crossed).toBe(false);
		for (let tick = 0; tick < 500 && !crossed; tick++) step(walk(exit));
		expect(crossed).toBe(true);
		expect(state.outcome).toBe('playing');
		const outdoor = combat.attach(createEscape(frame));
		expect(outdoor.mission?.stage).toBe('extract');
		expect(outdoor.stats.shotsFired).toBe(0);
		expect(outdoor.coolantCharges).toBe(2);
		expect(outdoor.enemies.every(function (enemy) { return !enemy.unmanned; })).toBe(true);
	} finally { await world.dispose(); }
});
