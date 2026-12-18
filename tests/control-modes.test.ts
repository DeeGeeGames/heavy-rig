import { describe, expect, test } from 'bun:test';
import { createState, movementStep, step, type Controls } from '../src/simulation';
import { getFrame, type FrameId } from '../src/frames';
import { frameWeight } from '../src/combat-resources';
import { parseProfile } from '../src/profile';
import { inFiringArc, PLAYER_TORSO_LIMIT } from '../src/torso-arc';
import { SPRINT_SPEED_MULTIPLIER } from '../src/sprint';

const idle: Controls = { drive: 0, turn: 0, stop: false, aim: { x: 900, y: 0 }, fire: [false, false, false, false], coolant: false };

describe('control modes', function () {
	test('legacy Arcade and invalid settings keep default controls while valid split choices survive reload', function () {
		expect(parseProfile(null).settings).toMatchObject({ legControls: 'arcade', torsoAim: 'point' });
		for (const controlMode of [undefined, 'arcade', 'invalid', null]) {
			expect(parseProfile(JSON.stringify({ settings: { controlMode, legControls: 'invalid', torsoAim: [] } })).settings)
				.toMatchObject({ legControls: 'arcade', torsoAim: 'point' });
		}
		for (const settings of [{ legControls: 'tank', torsoAim: 'point' }, { legControls: 'arcade', torsoAim: 'rotate' }]) {
			const profile = parseProfile(JSON.stringify({ settings: { controlMode: 'simulation', ...settings } }));
			expect(parseProfile(JSON.stringify(profile)).settings).toMatchObject(settings);
		}
	});
	test('rate aiming holds on release and uses each chassis turret speed', function () {
		for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
			const state = createState({ frame }); const angle = state.player.turret;
			step(state, { ...idle, turretTurn: 0.5 }, 1 / 60);
			expect(state.player.turret - angle).toBeCloseTo(getFrame(frame).turretRate / 120);
			const released = state.player.turret;
			step(state, { ...idle, turretTurn: 0 }, 1 / 60);
			expect(state.player.turret).toBe(released);
			step(state, { ...idle, turretTurn: -1 }, 1 / 60);
			expect(state.player.turret - released).toBeCloseTo(-getFrame(frame).turretRate / 60);
		}
	});
	test('Arcade pivots faster at rest and stops at the requested heading', function () {
		for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
			const state = createState({ frame }); state.player.angle = Math.PI - 0.1;
			step(state, { ...idle, heading: -Math.PI + 0.1, throttleTarget: 1 }, 1 / 60);
			expect(state.player.angle - (Math.PI - 0.1)).toBeCloseTo(3.6 * getFrame(frame).turnRate / 60);
			const heading = state.player.angle + 0.001;
			step(state, { ...idle, heading, throttleTarget: 1 }, 1 / 60);
			expect(state.player.angle).toBeCloseTo(heading);
		}
	});
	test('Arcade slows lateral travel without steering it or slowing forward sprint', function () {
		const measure = function (frame: FrameId, heading: number, sprint: boolean) {
			const state = createState({ frame });
			const p = state.player;
			const cruise = frameWeight(frame, state.loadout).speed;
			p.angle = p.turret = 0;
			for (let tick = 0; tick < 210; tick++) {
				const aim = { x: p.x + 500, y: p.y };
				movementStep(state, { ...idle, aim, arcadeMouseAim: aim, heading, throttleTarget: 1, sprint }, 1 / 60);
			}
			expect(p.travelAngle).toBeCloseTo(heading, 8);
			expect(p.angle).toBeCloseTo(0, 8);
			expect(Math.abs(p.turret)).toBeLessThan(.01);
			return p.speed / cruise;
		};
		const side = Math.PI / 2;
		const forwardSprint = measure('kestrel', 0, true);
		const diagonalSprint = measure('kestrel', side / 2, true);
		expect(forwardSprint).toBeCloseTo(SPRINT_SPEED_MULTIPLIER, 2);
		expect(diagonalSprint).toBeGreaterThan(measure('kestrel', side / 2, false));
		expect(diagonalSprint).toBeLessThan(forwardSprint);
		expect(measure('kestrel', side, true)).toBeCloseTo(measure('kestrel', side, false), 7);
		const light = measure('kestrel-b', -side, true);
		const heavy = measure('warden', side, true);
		expect(light).toBeLessThan(1);
		expect(heavy).toBeGreaterThan(0);
		expect(heavy).toBeLessThan(light);
	});
	test('Arcade starts sideways on the first tick and coasts on that line when released mid-turn', function () {
		const state = createState(); const p = state.player;
		const start = { x: p.x, y: p.y };
		const right = { ...idle, heading: 0, throttleTarget: 0.5 };
		movementStep(state, right, 1 / 60);
		expect(p.x).toBeGreaterThan(start.x);
		expect(p.y).toBe(start.y);
		expect(p.angle).toBeLessThan(-Math.PI / 3);
		for (let tick = 0; tick < 20; tick++) movementStep(state, right, 1 / 60);
		const released = p.x; const speed = p.speed;
		for (let tick = 0; tick < 180; tick++) movementStep(state, { ...idle, throttleTarget: 0 }, 1 / 60);
		expect(p.x).toBeGreaterThan(released);
		expect(p.y).toBe(start.y);
		expect(p.speed).toBeLessThan(speed * 0.05);
	});
	test('reversing Arcade input brakes through zero without turning the legs', function () {
		const state = createState(); const p = state.player;
		p.angle = 0;
		const y = p.y;
		for (let tick = 0; tick < 240; tick++) movementStep(state, { ...idle, heading: 0, throttleTarget: 1 }, 1 / 60);
		const atFullSpeed = p.x; const fullSpeed = p.speed;
		const left = { ...idle, heading: Math.PI, throttleTarget: 1 };
		movementStep(state, left, 1 / 60);
		expect(p.x).toBeGreaterThan(atFullSpeed);
		expect(p.speed).toBeLessThan(fullSpeed);
		for (let tick = 0; tick < 60; tick++) movementStep(state, left, 1 / 60);
		const turning = p.x; const buildingSpeed = p.speed;
		movementStep(state, left, 1 / 60);
		expect(p.x).toBeLessThan(turning);
		expect(p.speed).toBeGreaterThan(buildingSpeed);
		expect(p.y).toBeCloseTo(y, 8);
		expect(p.angle).toBeCloseTo(0);
		expect(p.arcadeBacking).toBe(true);
	});
	test('aiming behind the feet preserves forward Arcade travel and speed', function () {
		const state = createState();
		const p = state.player;
		p.y = 420; p.angle = Math.PI / 2; p.turret = p.angle;
		const input: Controls = { ...idle, heading: Math.PI / 2, throttleTarget: 1, faceAim: true, aim: { x: p.x, y: 250 }, fire: [true, false, false, false] };
		const x = p.x;
		step(state, input, 1 / 60);
		expect(p.y).toBeGreaterThan(420);
		expect(Math.abs(p.angle - Math.PI / 2)).toBeLessThanOrEqual(getFrame(state.frame).turnRate / 60 + 1e-9);
		expect(p.angle).toBe(Math.PI / 2);
		for (let tick = 0; tick < 300; tick++) step(state, input, 1 / 60);
		expect(p.y).toBeGreaterThan(520);
		expect(p.x).toBeCloseTo(x);
		expect(p.angle).toBeCloseTo(Math.PI / 2);
		expect(p.speed).toBeCloseTo(frameWeight(state.frame, state.loadout).speed, 0);
		expect(inFiringArc(p, p.angle, input.aim)).toBe(false);
		expect(state.stats.shotsFired).toBe(0);
		movementStep(state, { ...input, heading: -Math.PI / 2 }, 1 / 60);
		expect(p.angle).toBeCloseTo(Math.PI / 2);
		expect(p.arcadeBacking).toBe(true);
		expect(p.speed).toBeGreaterThan(0);
	});
	test('stationary Arcade aim stops at the limit without moving the feet', function () {
		const state = createState();
		const p = state.player;
		const start = { x: p.x, y: p.y };
		const input = { ...idle, faceAim: true, throttleTarget: 0, aim: { x: p.x, y: p.y + 100 } };
		const heading = p.angle;
		for (let tick = 0; tick < 240; tick++) movementStep(state, input, 1 / 60);
		expect(inFiringArc(p, p.angle, input.aim)).toBe(false);
		expect(p.angle).toBe(heading);
		expect(Math.abs(p.turret - heading)).toBeCloseTo(PLAYER_TORSO_LIMIT);
		expect(p.x).toBe(start.x);
		expect(p.y).toBe(start.y);
	});
	test('Arcade mouse centering turns a stationary hull at chassis speed and holds it under the cursor', function () {
		const state = createState(); const p = state.player;
		const start = { x: p.x, y: p.y }; const angle = p.angle;
		const aim = { x: p.x + 120, y: p.y };
		const input = { ...idle, aim, arcadeMouseAim: aim, throttleTarget: 0 };
		movementStep(state, input, 1 / 60);
		expect(p.angle - angle).toBeCloseTo(getFrame(state.frame).turnRate / 60);
		expect(p.turret).toBeGreaterThan(angle);
		for (let tick = 0; tick < 240; tick++) movementStep(state, input, 1 / 60);
		expect(p.angle).toBeCloseTo(0);
		expect(p.turret).toBeCloseTo(0);
		expect(p).toMatchObject(start);
		// Even a snapped aim point on the far side should not pull the hull across the dead zone.
		movementStep(state, { ...input, aim: { x: p.x - 120, y: p.y }, arcadeMouseAim: { x: p.x - 1, y: p.y }, heading: Math.PI / 2, throttleTarget: 1 }, 1 / 60);
		expect(p.angle).toBeCloseTo(0);
		expect(p.x).toBe(start.x);
		expect(p.y).toBeGreaterThan(start.y);
	});
	test('Arcade mouse centering strafes at reduced speed and backpedals at the weighted reverse speed without steering travel', function () {
		for (const backing of [false, true]) {
			const state = createState(); const p = state.player; p.angle = p.turret = 0;
			const start = { x: p.x, y: p.y };
			const aim = { x: p.x + 850, y: backing ? p.y : p.y - 220 };
			const input = { ...idle, aim, arcadeMouseAim: aim, heading: backing ? Math.PI : -Math.PI / 2, throttleTarget: 1 };
			for (let tick = 0; tick < 420; tick++) movementStep(state, input, 1 / 60);
			const weight = frameWeight(state.frame, state.loadout);
			expect(p.arcadeBacking).toBe(backing);
			if (backing) {
				expect(p.speed).toBeCloseTo(getFrame(state.frame).reverseSpeed * weight.modifier, 0);
				expect(p.y).toBeCloseTo(start.y, 8);
				expect(p.x).toBeLessThan(start.x);
				expect(p.angle).toBeCloseTo(0);
			} else {
				expect(p.speed).toBeGreaterThan(0);
				expect(p.speed).toBeLessThan(weight.speed);
				expect(p.x).toBeCloseTo(start.x, 8);
				expect(p.y).toBeLessThan(start.y);
				expect(p.angle).toBeGreaterThan(0);
			}
		}
	});
	test('switching from Simulation reverse into Arcade and back preserves the signed hull motion', function () {
		const state = createState(); const p = state.player;
		p.angle = 0; p.throttle = -1; p.speed = -40;
		const start = { x: p.x, y: p.y };
		movementStep(state, { ...idle, heading: Math.PI / 2, throttleTarget: 1 }, 1 / 60);
		expect(p.x).toBeLessThan(start.x);
		expect(p.y).toBeGreaterThan(start.y);
		const changed = { x: p.x, y: p.y };
		movementStep(state, { ...idle, stop: true }, 1 / 60);
		expect(p.speed).toBeLessThan(0);
		expect(p.x).toBeLessThan(changed.x);
		expect((p.y - changed.y) / (p.x - changed.x)).toBeCloseTo(Math.tan(p.angle), 8);
	});
	test('a neutral Arcade input during Simulation reverse cruise keeps the latched throttle in reverse', function () {
		const state = createState(); const p = state.player;
		p.angle = 0; p.throttle = -1; p.speed = -40;
		movementStep(state, { ...idle, throttleTarget: 0 }, 1 / 60);
		const x = p.x; const throttle = p.throttle;
		expect(p.arcadeBacking).toBe(true);
		for (let tick = 0; tick < 90; tick++) movementStep(state, idle, 1 / 60);
		expect(p.throttle).toBe(-throttle);
		expect(p.throttle).toBeLessThan(0);
		expect(p.speed).toBeLessThan(0);
		expect(p.x).toBeLessThan(x);
	});
	test('Arcade throttle ramps to demand, decays on release, and stop takes priority', function () {
		const state = createState();
		for (let tick = 0; tick < 100; tick++) step(state, { ...idle, throttleTarget: 0.5 }, 1 / 60);
		expect(state.player.throttle).toBe(0.5);
		step(state, { ...idle, throttleTarget: 0 }, 1 / 60);
		expect(state.player.throttle).toBeCloseTo(0.47);
		for (let tick = 0; tick < 100; tick++) step(state, { ...idle, throttleTarget: 0 }, 1 / 60);
		expect(state.player.throttle).toBe(0);
		step(state, { ...idle, throttleTarget: 1, stop: true }, 1 / 60);
		expect(state.player.throttle).toBe(0);
	});
});
