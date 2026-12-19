import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { HEAT_LOCK, HEAT_RECOVERY, usableMount } from '../src/combat-resources';
import { createCombatRuntime } from '../src/combat-runtime';
import { BAY_PARKING, bayTanksRemaining, createAcceptanceTest, createBayLesson, createEscapeBay, type BayStep } from '../src/escape-bay';
import { createFireGroups, type GroupControls } from '../src/fire-groups';
import { createEscape } from '../src/intro';
import { angleDelta, distance, playerCombatTargets, playerFiringSolution, type Controls } from '../src/simulation';

test('B-17 requires both firing circuits, live target practice and a stopped handover on the service lift', async function () {
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	await world.initialize();
	try {
		const state = combat.attach(createAcceptanceTest());
		const mission = state.mission;
		if (!mission) throw new Error('The proving ground needs a lift');
		const lift = mission.map.drop, range = mission.map.objective;
		const lesson = createBayLesson('acceptance');
		const groups = createFireGroups(state.frame, state.loadout);
		const neutral: GroupControls = { aim: range, drive: 0, turn: 0, stop: false, throttleTarget: 0, fire: [false, false, false, false], coolant: false };
		let raw = neutral, before: BayStep | undefined, handedOver = false;
		combat.setControls(function () {
			const input = groups.resolve(state, raw, playerFiringSolution);
			before = { time: state.time, turret: state.player.turret, fire: input.fire, sprint: Boolean(input.sprint), drive: input, aimX: 0, manualAim: true, device: 'touch' };
			return lesson.prepare(input);
		});
		combat.setHooks({ afterStep: function () {
			if (!before) return;
			const result = lesson.finishStep(state, before);
			if (result === 'overheat') lesson.resumeAfterOverheat();
			if (result === 'leave-bay') handedOver = true;
		} });
		combat.setEnabled(true);
		const hold = function (input: Partial<GroupControls>, ticks = 1) {
			raw = { ...neutral, ...input };
			for (let i = 0; i < ticks; i++) world.update(1 / 60);
		};
		for (const [drive, turn] of [[1, 0], [-1, 0], [0, -1], [0, 1]] as const) {
			hold({ drive, turn, throttleTarget: .65, heading: Math.atan2(-drive, turn) }, 60);
		}
		hold({ stop: true }, 120);
		expect(lesson.continueTrial(state, 'touch')).toBe(true);
		hold({ aim: { x: lift.x - 230, y: lift.y } }, 240);
		expect(lesson.continueTrial(state, 'touch')).toBe(true);
		expect(lesson.stage).toBe('fire');
		hold({ aim: range, faceAim: true }, 180);
		hold({ fire: [false, false, true, true] }, 125);
		expect(lesson.stage).toBe('fire');
		hold({ fire: [true, false, false, false] });
		expect(lesson.testedCannons).toEqual(['left']);
		expect(state.enemies).toHaveLength(0);
		hold({ fire: [false, true, false, false], coolant: true });
		expect(lesson.stage).toBe('nearest');
		expect(bayTanksRemaining(state)).toBe(3);
		const [first, second] = state.enemies;
		lesson.target('nearest', first?.id); lesson.target('cycle', second?.id);
		expect(lesson.stage).toBe('destroy');
		for (let tick = 0; tick < 60 * 40 && bayTanksRemaining(state); tick++) {
			const tank = state.enemies[0];
			if (!tank) break;
			const bearing = Math.atan2(tank.y - state.player.y, tank.x - state.player.x);
			const linedUp = Math.abs(angleDelta(state.player.turret, bearing)) < .05;
			hold({ aim: tank, faceAim: true, targetId: tank.id, fire: [linedUp, linedUp, false, false] });
		}
		hold({ stop: true }, 180);
		expect(bayTanksRemaining(state)).toBe(0);
		expect(lesson.stage).toBe('sprint');
		hold({ sprint: true, heading: 0, throttleTarget: 1 }, 135);
		expect(lesson.stage).toBe('exit');
		expect(mission.bayReturnToPad).toBe(true);
		hold({ stop: true }, 120);
		expect(handedOver).toBe(false);
		for (let tick = 0; tick < 60 * 12 && !handedOver; tick++) {
			const heading = Math.atan2(lift.y - state.player.y, lift.x - state.player.x);
			hold({ heading, throttleTarget: 1, stop: distance(lift, state.player) < 45 });
		}
		expect(handedOver).toBe(true);
		expect(state.player.speed).toBeLessThan(5);
		expect(state.outcome).toBe('playing');
	} finally { await world.dispose(); }
});

const scenarios = [
	{ frame: 'kestrel', weaponOverheat: false, hasCoolant: true, targeting: 'gamepad' },
	{ frame: 'specter', weaponOverheat: true, hasCoolant: true, targeting: 'mouse' },
	{ frame: 'kestrel', weaponOverheat: false, hasCoolant: false, targeting: 'handoff' },
] as const;
for (const { frame, weaponOverheat, hasCoolant, targeting } of scenarios) test(`${frame} qualifies with ${targeting} targeting through ${weaponOverheat ? 'weapon' : 'sprint'} lockout ${hasCoolant ? 'with' : 'without'} coolant`, async function () {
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
		let interruptions = 0;
		let raw = neutral, stickAim = 0;
		let mouse = false;
		let before: BayStep | undefined;
		combat.setControls(function () {
			before = { time: state.time, turret: state.player.turret, fire: raw.fire, sprint: Boolean(raw.sprint), drive: raw, aimX: stickAim, manualAim: mouse || stickAim !== 0, device: mouse ? 'keyboard' : 'gamepad' };
			return lesson.prepare(raw);
		});
		combat.setHooks({ afterStep: function () {
			if (!before) return;
			const result = lesson.finishStep(state, before);
			if (result === 'leave-bay') crossed = true;
			if (result === 'overheat') {
				interruptions++;
				combat.setEnabled(false);
			}
		} });
		const step = function (input: Partial<Controls> = {}, aimX = 0) {
			raw = { ...neutral, ...input };
			stickAim = aimX;
			world.update(1 / 60);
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
		const downrange = { x: state.player.x + Math.cos(state.player.angle) * 300, y: state.player.y + Math.sin(state.player.angle) * 300 };
		const firing = { aim: downrange, fire: [true, false, false, false] } satisfies Partial<Controls>;
		const secondTrigger = { aim: downrange, fire: [false, true, false, false] } satisfies Partial<Controls>;
		hold({ aim: downrange, fire: [false, false, true, false] }, 120);
		expect(lesson.holdProgress).toBe(0);
		hold(firing, 60);
		hold(secondTrigger, 60);
		expect(lesson.stage).toBe('fire');
		expect(bayTanksRemaining(state)).toBe(0);
		step();
		expect(lesson.holdProgress).toBe(0);
		if (frame === 'kestrel' && hasCoolant) {
			const secondMount = state.loadout[1];
			if (!secondMount) throw new Error('Hold attribution needs two equipped mounts');
			secondMount.cooldown = 3;
			hold(secondTrigger, 119);
			const shots = state.stats.shotsFired;
			step({ aim: downrange, fire: [true, true, false, false] });
			expect(state.stats.shotsFired).toBeGreaterThan(shots);
			expect(lesson.stage).toBe('fire');
			secondMount.cooldown = 0;
			step();
		}
		hold(firing, 119);
		expect(lesson.stage).toBe('fire');
		expect(bayTanksRemaining(state)).toBe(0);
		step(firing);
		expect(lesson.stage).toBe('nearest');
		expect(bayTanksRemaining(state)).toBe(BAY_PARKING.length);
		expect(state.shots).toHaveLength(0);
		const [first, second] = playerCombatTargets(state);
		if (first?.kind !== 'enemy' || second?.kind !== 'enemy') throw new Error('Target selection needs multiple real combat contacts');
		lesson.target('cycle', second.id);
		step({ aim: first.body, targetId: first.id });
		expect(lesson.stage).toBe('nearest');
		mouse = targeting === 'mouse';
		step({ aim: first.body, targetId: first.id }, mouse ? 0 : .9);
		expect(lesson.stage).toBe('next');
		mouse = targeting !== 'gamepad';
		if (mouse) {
			step();
			step({ aim: first.body, targetId: first.id });
			expect(lesson.stage).toBe('next');
			step({ aim: second.body, targetId: second.id });
		} else {
			step({ aim: first.body, targetId: first.id }, .9);
			expect(lesson.stage).toBe('next');
			step({ aim: second.body, targetId: second.id }, -.9);
		}
		expect(lesson.stage).toBe('destroy');
		if (frame === 'kestrel' && hasCoolant) {
			const tanks = state.enemies.map(function (tank) { return { id: tank.id, hp: tank.hp }; });
			for (const mount of state.loadout) mount.rounds = 0;
			step();
			expect(state.loadout.every(usableMount)).toBe(true);
			expect(lesson.stage).toBe('destroy');
			expect(state.enemies.map(function (tank) { return { id: tank.id, hp: tank.hp }; })).toEqual(tanks);
		}
		const handleLockout = function () {
			expect(interruptions).toBe(1);
			expect(state.player.overheated).toBe(true);
			expect(state.player.heat).toBe(HEAT_LOCK);
			expect(mission.bayExitOpen).toBeUndefined();
			const frozenTime = state.time;
			const frozenDamage = state.stats.damageDealt;
			world.update(.24);
			expect(state.time).toBe(frozenTime);
			expect(state.stats.damageDealt).toBe(frozenDamage);
			expect(state.player.heat).toBe(HEAT_LOCK);
			lesson.resumeAfterOverheat();
			expect(lesson.stage).toBe('recover');
			combat.setEnabled(true);
			if (hasCoolant) {
				step({ stop: true, coolant: true });
				expect(state.coolantCharges).toBe(2);
				expect(state.player.heat).toBeGreaterThan(HEAT_LOCK / 2);
				expect(lesson.stage).toBe('recover');
			}
			expect(state.player.overheated).toBe(true);
			expect(mission.bayExitOpen).toBeUndefined();
			for (let tick = 0; tick < 430 && state.player.overheated; tick++) step({ stop: true });
			expect(state.player.overheated).toBe(false);
			expect(state.player.heat).toBeLessThanOrEqual(HEAT_RECOVERY);
		};
		let sawPartialDestruction = false;
		const drillStage = function () { return lesson.stage; };
		for (let tick = 0; tick < 3000 && drillStage() === 'destroy'; tick++) {
			const [tank] = state.enemies.slice().sort(function (a, b) { return distance(a, state.player) - distance(b, state.player); });
			if (!tank) throw new Error('The destruction drill needs a live tank');
			const separation = { x: tank.x - state.player.x, y: tank.y - state.player.y };
			// Steer sideways to bring a rear tank into the arc without engaging reverse.
			const delta = angleDelta(state.player.angle, Math.atan2(separation.y, separation.x));
			if (Math.abs(delta) > Math.PI / 2) {
				step({ aim: tank, throttleTarget: 1, heading: state.player.angle + Math.sign(delta) * Math.PI / 2 });
				continue;
			}
			step({ aim: tank, targetId: tank.id, throttleTarget: 0, heading: Math.atan2(separation.y, separation.x), fire: [true, true, false, false] });
			if (drillStage() === 'overheat') {
				expect(weaponOverheat).toBe(true);
				const remaining = bayTanksRemaining(state);
				handleLockout();
				expect(lesson.stage).toBe('destroy');
				// Once the card is dismissed, rounds already in flight can still land.
				expect(bayTanksRemaining(state)).toBeLessThanOrEqual(remaining);
			}
			const remaining = bayTanksRemaining(state);
			if (remaining > 0 && remaining < BAY_PARKING.length) {
				expect(lesson.stage).toBe('destroy');
				sawPartialDestruction = true;
			}
		}
		expect(lesson.stage).toBe('sprint');
		expect(mission.bayExitOpen).toBeUndefined();
		expect(sawPartialDestruction).toBe(true);
		expect(bayTanksRemaining(state)).toBe(0);
		expect(state.wrecks.filter(function (wreck) { return wreck.kind === 'tank'; })).toHaveLength(BAY_PARKING.length);
		expect(interruptions).toBe(weaponOverheat ? 1 : 0);
		if (weaponOverheat) expect(state.stats.overheats).toBeGreaterThan(1);
		if (!hasCoolant) state.coolantCharges = 0;
		// Let a hot rig build two uninterrupted seconds of sprint without a second lockout.
		for (let tick = 0; tick < 430 && state.player.heat > HEAT_RECOVERY; tick++) step({ stop: true });
		step({ stop: true, throttleTarget: 0, sprint: true });
		expect(state.player.sprinting).toBe(false);
		expect(lesson.stage).toBe('sprint');
		const sprinting = { ...walk({ x: 840, y: 630 }), sprint: true, fire: firing.fire };
		const beforeSprint = { x: state.player.x, y: state.player.y, shots: state.stats.shotsFired };
		let firedBeam = false;
		// At a net 5 heat per second, a cold Kestrel needs about 20 seconds to lock out.
		const sprintLimitSeconds = weaponOverheat ? 6 : 21;
		for (let tick = 0; tick < sprintLimitSeconds * 60 && lesson.stage === 'sprint'; tick++) {
			step(sprinting);
			firedBeam ||= state.beam !== undefined;
		}
		expect(distance(state.player, beforeSprint)).toBeGreaterThan(100);
		expect(state.stats.shotsFired).toBe(beforeSprint.shots);
		expect(firedBeam).toBe(false);
		if (!weaponOverheat) {
			expect(lesson.stage).toBe('overheat');
			handleLockout();
		}
		expect(interruptions).toBe(1);
		expect(lesson.stage).toBe('exit');
		expect(state.player.overheated).toBe(false);
		expect(mission.bayExitOpen).toBe(true);
		for (let tick = 0; tick < 240; tick++) step({ stop: true });
		expect(state.stats.damageTaken).toBe(0);
		expect(state.shots.some(function (shot) { return shot.owner !== undefined; })).toBe(false);
		expect(crossed).toBe(false);
		// The exit can be behind the legs, requiring a slower reverse walk.
		for (let tick = 0; tick < 900 && !crossed; tick++) step(walk(exit));
		expect(crossed).toBe(true);
		expect(state.outcome).toBe('playing');
		const outdoor = combat.attach(createEscape(frame));
		expect(outdoor.mission?.stage).toBe('extract');
		expect(outdoor.stats.shotsFired).toBe(0);
		expect(outdoor.coolantCharges).toBe(2);
		expect(outdoor.enemies.every(function (enemy) { return !enemy.unmanned; })).toBe(true);
	} finally { await world.dispose(); }
});
