import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { HEAT_LOCK, HEAT_RECOVERY } from '../src/combat-resources';
import { createCombatRuntime } from '../src/combat-runtime';
import { createBayLesson, createEscapeBay, type BayStep } from '../src/escape-bay';
import { createEscape } from '../src/intro';
import { angleDelta, distance, playerCombatTargets, type Controls } from '../src/simulation';

const scenarios = [
	{ frame: 'kestrel', cooling: 'vent during lockout' },
	{ frame: 'specter', cooling: 'vent after cooling off' },
	{ frame: 'kestrel', cooling: 'recover with no coolant left' },
] as const;
for (const { frame, cooling } of scenarios) test(`${frame} qualifies in the Rig Bay and can ${cooling}`, async function () {
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	await world.initialize();
	try {
		const state = combat.attach(createEscapeBay(frame));
		const lesson = createBayLesson();
		const mission = state.mission;
		if (!mission) throw new Error('The authored tutorial needs a start pad and bay exit');
		const start = mission.map.drop, exit = mission.map.extraction;
		const neutral: Controls = { aim: { x: 100, y: 100 }, drive: 0, turn: 0, stop: false, fire: [false, false, false, false], coolant: false };
		let crossed = false;
		const step = function (input: Partial<Controls> = {}, aimX = 0) {
			const raw = { ...neutral, ...input };
			const before: BayStep = { time: state.time, turret: state.player.turret, shots: state.stats.shotsFired, damage: state.stats.damageDealt, drive: raw, aimX, manualAim: aimX !== 0, device: 'gamepad' };
			combat.setControls(function () { return lesson.prepare(raw); });
			world.update(1 / 60);
			crossed ||= lesson.finishStep(state, before);
		};
		const walk = function (at: { x: number; y: number }): Partial<Controls> {
			return { aim: at, throttleTarget: 1, heading: Math.atan2(at.y - state.player.y, at.x - state.player.x) };
		};
		const hold = function (input: Partial<Controls>, ticks = 60, aimX = 0) {
			for (let tick = 0; tick < ticks; tick++) step(input, aimX);
		};
		const practice = function () { return lesson.practice(state, 'gamepad'); };
		const park = function (offset = 0) {
			state.player.x = start.x + offset;
			state.player.y = start.y;
			state.player.speed = 0;
			state.player.motorSpeed = 0;
			state.player.throttle = 0;
		};
		combat.setEnabled(true);
		expect(lesson.legs('tank')).toBe('arcade');
		expect(playerCombatTargets(state)).toHaveLength(0);
		step({ fire: [true, false, false, false] });
		expect(state.stats.shotsFired).toBe(0);
		const arcade = { ...walk({ x: 660, y: 400 }), drive: 1, turn: 1 };
		hold(arcade, 50);
		step();
		hold(arcade, 59);
		expect(practice()?.direction?.action).toBe('forward');
		step(arcade);
		expect(practice()?.direction?.action).toBe('back');
		// The diagonal holds must not bank credit for later turns.
		hold({ ...walk({ x: 400, y: 500 }), drive: -1, turn: -1 });
		expect(practice()?.direction).toMatchObject({ action: 'left', number: 3, total: 4, progress: 0 });
		hold({ ...walk({ x: 400, y: 420 }), turn: -1 });
		expect(practice()?.direction?.action).toBe('right');
		hold({ ...walk({ x: 660, y: 420 }), turn: 1 });
		expect(practice()?.ready).toBe(true);
		expect(mission.bayReturnToPad).toBe(true);
		expect(lesson.legs('tank')).toBe('arcade');
		park(90);
		expect(lesson.continueTrial(state, 'gamepad')).toBe(false);
		park();
		hold({ stop: true, throttleTarget: 0 }, 90);
		expect(lesson.stage).toBe('arcade');
		expect(practice()?.canContinue).toBe(true);
		expect(lesson.continueTrial(state, 'gamepad')).toBe(true);
		expect(lesson.stage).toBe('tank');
		expect(mission.bayReturnToPad).toBeUndefined();
		expect(lesson.legs('arcade')).toBe('tank');
		hold({ drive: 1, turn: 1 });
		const throttle = state.player.throttle;
		step();
		expect(state.player.throttle).toBe(throttle);
		hold({ drive: -1, turn: -1 });
		hold({ turn: -1 });
		hold({ turn: 1 });
		expect(practice()?.ready).toBe(true);
		park();
		expect(lesson.continueTrial(state, 'gamepad')).toBe(false);
		step({ stop: true });
		expect(lesson.stage).toBe('tank');
		expect(lesson.continueTrial(state, 'gamepad')).toBe(true);
		expect(lesson.choice).toBe('legs');
		lesson.choose();
		expect(lesson.torso('rotate')).toBe('point');
		const aimAngle = state.player.angle - Math.PI / 3;
		const aim = { x: state.player.x + 300 * Math.cos(aimAngle), y: state.player.y + 300 * Math.sin(aimAngle) };
		hold({ aim, faceAim: true }, 60, -.9);
		hold({ aim, faceAim: true }, 35, .9);
		lesson.interrupt();
		hold({ aim, faceAim: true }, 35, .9);
		expect(practice()?.ready).toBe(false);
		hold({ aim, faceAim: true }, 25, .9);
		expect(practice()?.canContinue).toBe(true);
		expect(lesson.torso('rotate')).toBe('point');
		// A mouse click on Continue must retain the controller comparison that just qualified.
		expect(lesson.continueTrial(state, 'keyboard')).toBe(true);
		expect(lesson.stage).toBe('rotate');
		expect(lesson.torso('point')).toBe('rotate');
		hold({ turretTurn: 1, aim }, 60, 1);
		expect(practice()?.direction).toMatchObject({ action: 'left', progress: 0 });
		hold({ turretTurn: -1, aim }, 60, -1);
		expect(practice()?.ready).toBe(false);
		hold({ turretTurn: 1, aim }, 60, 1);
		expect(lesson.stage).toBe('rotate');
		expect(lesson.continueTrial(state, 'gamepad')).toBe(true);
		expect(lesson.choice).toBe('torso');
		lesson.choose();
		const firing = { aim, fire: [true, false, false, false] } satisfies Partial<Controls>;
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
		expect(lesson.stage).toBe('sprint');
		expect(mission.bayExitOpen).toBeUndefined();
		expect(state.stats.damageDealt).toBeGreaterThan(0);
		expect(tank.hp).toBeLessThan(tank.maxHp);
		if (cooling === 'recover with no coolant left') state.coolantCharges = 0;
		step({ stop: true, throttleTarget: 0, sprint: true });
		expect(state.player.sprinting).toBe(false);
		expect(lesson.stage).toBe('sprint');
		const sprinting = { ...walk({ x: 840, y: 630 }), sprint: true, fire: firing.fire };
		const beforeSprint = { x: state.player.x, y: state.player.y, shots: state.stats.shotsFired };
		let firedBeam = false;
		for (let tick = 0; tick < 360 && lesson.stage === 'sprint'; tick++) {
			step(sprinting);
			firedBeam ||= state.beam !== undefined;
		}
		expect(lesson.stage).toBe('coolant');
		expect(state.player.heat).toBe(HEAT_LOCK);
		expect(state.player.overheated).toBe(true);
		expect(distance(state.player, beforeSprint)).toBeGreaterThan(100);
		expect(state.stats.shotsFired).toBe(beforeSprint.shots);
		expect(firedBeam).toBe(false);
		step(sprinting);
		expect(state.player.sprinting).toBe(false);
		expect(state.stats.shotsFired).toBe(beforeSprint.shots);
		expect(state.beam).toBeUndefined();
		expect(mission.bayExitOpen).toBeUndefined();
		if (cooling === 'vent after cooling off') {
			hold({ stop: true }, 660);
			expect(state.player.heat).toBe(0);
			expect(lesson.stage).toBe('coolant');
			step({ stop: true, coolant: true });
			expect(state.coolantCharges).toBe(2);
			hold({ ...sprinting, fire: neutral.fire }, 60);
			expect(state.player.heat).toBeGreaterThan(0);
			step({ stop: true, coolant: true });
			expect(state.coolantCharges).toBe(1);
		} else {
			if (cooling === 'vent during lockout') {
				step({ stop: true, coolant: true });
				expect(state.coolantCharges).toBe(1);
				expect(state.player.heat).toBeLessThan(HEAT_LOCK / 2);
			}
			expect(lesson.stage).toBe('recover');
			expect(state.player.overheated).toBe(true);
			expect(mission.bayExitOpen).toBeUndefined();
			for (let tick = 0; tick < 430 && lesson.stage === 'recover'; tick++) step({ stop: true });
		}
		expect(lesson.stage).toBe('exit');
		expect(state.player.overheated).toBe(false);
		expect(state.player.heat).toBeLessThanOrEqual(HEAT_RECOVERY);
		expect(mission.bayExitOpen).toBe(true);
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
