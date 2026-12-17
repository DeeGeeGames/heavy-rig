import { acquireMissileTarget, GUIDED_TEST_RANGE } from './missile-fixture';
import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createMount, type WeaponId } from '../src/arsenal';
import { createCombatRuntime } from '../src/combat-runtime';
import { getFrame, FRAMES } from '../src/frames';
import { angleDelta, createState, enemiesStep, movementStep, weaponsStep, type Controls, type PresetEnemyKind, type Unit } from '../src/simulation';
import { TORSO_LIMIT } from '../src/torso-arc';
import { holdTriggers } from './weapon-ticks';

const dt = 1 / 60;
const idle: Controls = { drive: 0, stop: false, turn: 0, aim: { x: 1500, y: 780 }, fire: [false, false, false, false], coolant: false };
const point = function (body: { x: number; y: number }, angle: number, range = 150) { return { x: body.x + Math.cos(angle) * range, y: body.y + Math.sin(angle) * range }; };
const enemy = function (id: number, kind: PresetEnemyKind, x = 1100, y = 780): Unit {
	return { id, kind, x, y, angle: 0, hullAngle: 0, hp: 1000, maxHp: 1000, cooldown: 0, heavy: kind === 'siege' };
};

test('every player chassis takes the short route across the rear without steering its legs', function () {
	for (const frame of FRAMES) for (const heading of [0, Math.PI - .01, -Math.PI + .01, Math.PI * 8]) for (const side of [-1, 1]) {
		const state = createState({ frame: frame.id }); const p = state.player;
		p.angle = heading; p.turret = heading + side * (Math.PI - .1);
		const destination = heading + side * (Math.PI + .1);
		for (let tick = 0; tick < 60; tick++) {
			const before = p.turret;
			movementStep(state, { ...idle, aim: point(p, destination) }, dt);
			expect((p.turret - before) * side).toBeGreaterThanOrEqual(-1e-9);
			expect(Math.abs(p.turret - before)).toBeLessThanOrEqual(frame.turretRate * dt + 1e-9);
		}
		expect(p.angle).toBe(heading);
		expect(angleDelta(p.turret, destination)).toBeCloseTo(0);
	}
});

test('manual rotation completes full turns and holds world heading while reversing and steering', function () {
	const state = createState(); const p = state.player; p.angle = 0; p.turret = 0;
	const frame = getFrame(state.frame);
	const ticks = Math.ceil(2 * Math.PI / (frame.turretRate * dt));
	for (const side of [1, -1]) {
		const before = p.turret;
		for (let tick = 0; tick < ticks; tick++) movementStep(state, { ...idle, turretTurn: side }, dt);
		expect(p.turret - before).toBeCloseTo(side * ticks * frame.turretRate * dt);
	}
	p.throttle = -1;
	for (let tick = 0; tick < 400; tick++) movementStep(state, { ...idle, turn: 1, turretTurn: 0 }, dt);
	expect(p.turret).toBeCloseTo(0);
	expect(p.angle).toBeGreaterThan(400 * dt * frame.turnRate);
	expect(p.speed).toBeLessThan(0); expect(p.throttle).toBe(-1);
});

test('unlocked touch aim recenters gradually to the current hull heading, even while steering', function () {
	const state = createState();
	const p = state.player;
	p.angle = 0; p.turret = 1;
	const controls = { ...idle, turn: 1, centerTorso: true, aim: point(p, 1) };
	movementStep(state, controls, dt);
	expect(p.angle).toBeGreaterThan(0);
	expect(p.turret).toBeLessThan(1);
	expect(p.turret).toBeGreaterThan(p.angle);
	for (let tick = 0; tick < 120; tick++) movementStep(state, controls, dt);
	expect(angleDelta(p.angle, p.turret)).toBeCloseTo(0);
});

test('all player weapon families can engage a target directly behind the legs', function () {
	const weapons: readonly WeaponId[] = ['autocannon', 'machine-gun', 'laser', 'ppc', 'stream-missiles', 'cluster-missiles', 'stream-rockets', 'cluster-rockets'];
	for (const starter of weapons) {
		const state = createState({ starter }); const p = state.player; p.angle = 0; p.turret = Math.PI;
		const range = starter === 'stream-missiles' || starter === 'cluster-missiles' ? GUIDED_TEST_RANGE : 300;
		const target = enemy(1, 'striker', p.x - range, p.y); state.enemies = [target];
		const controls: Controls = { ...idle, aim: target, targetId: 1, fire: [true, true, true, true] };
		acquireMissileTarget(state, 1);
		holdTriggers(state, controls, starter === 'laser' ? 31 : 1);
		expect(state.shots.length + state.beams.length).toBeGreaterThan(0); expect(p.heat).toBeGreaterThan(0);
	}
});

test('missiles still require explicit selected acquisition with full traverse', function () {
	const state = createState({ starter: 'stream-missiles' }); const p = state.player; p.angle = 0; p.turret = 0;
	const rear = enemy(1, 'scout', p.x - 100, p.y); const front = enemy(2, 'scout', p.x + GUIDED_TEST_RANGE, p.y);
	state.enemies = [rear, front];
	weaponsStep(state, { ...idle, aim: rear, fire: [true, true, true, true] }, dt);
	expect(state.shots).toHaveLength(0);
	weaponsStep(state, { ...idle, fire: [true, true, true, true] }, dt);
	expect(state.shots).toHaveLength(0);
	acquireMissileTarget(state, 2);
	weaponsStep(state, { ...idle, targetId: 2, fire: [true, true, true, true] }, dt);
	expect(state.shots[0]?.target).toBe(2);

});

test('turning the legs away does not interrupt a player salvo', function () {
	for (const starter of ['cluster-rockets', 'stream-missiles-4'] as const) {
		const state = createState({ starter }); const p = state.player; p.angle = 0; p.turret = 0;
		const range = starter === 'stream-missiles-4' ? GUIDED_TEST_RANGE : 300;
		const target = enemy(1, 'scout', p.x + range, p.y); state.enemies = [target]; acquireMissileTarget(state, 1);
		weaponsStep(state, { ...idle, targetId: 1, fire: [true, true, true, true] }, dt);
		const mount = state.loadout[0]; if (!mount?.rocketVolley) throw new Error('Missing salvo');
		const rounds = mount.rounds; const heat = p.heat; const launched = state.shots.length;
		p.angle = Math.PI;
		weaponsStep(state, { ...idle, targetId: 1 }, 0.5);
		expect(mount.rounds).toBeLessThan(rounds); expect(p.heat).toBeGreaterThanOrEqual(heat); expect(state.shots.length).toBeGreaterThan(launched);
	}
});

test('enemy mechs hold their rear side, refuse guns, missiles and artillery, and resume inside the arc', function () {
	for (const kind of ['scout', 'striker', 'siege'] as const) {
		const state = createState(); const unit = enemy(1, kind, 900, 780); state.enemies = [unit];
		// Isolate the firing arc from mobile enemies choosing to turn their legs.
		unit.stationary = true;
		unit.angle = TORSO_LIMIT;
		for (const behind of [3.13, -3.13]) {
			Object.assign(state.player, point(unit, behind, 100));
			for (let tick = 0; tick < 60; tick++) enemiesStep(state, dt);
			expect(unit.hullAngle).toBe(0); expect(unit.angle).toBeCloseTo(TORSO_LIMIT);
			expect(state.shots).toHaveLength(0); expect(state.strikes).toHaveLength(0);
		}
		Object.assign(state.player, point(unit, -1, 100));
		for (let tick = 0; tick < 400; tick++) {
			enemiesStep(state, dt);
			expect(Math.abs(angleDelta(unit.hullAngle ?? unit.angle, unit.angle))).toBeLessThanOrEqual(TORSO_LIMIT + 1e-9);
		}
		expect(state.shots.length + state.strikes.length).toBeGreaterThan(0);
	}
});

test('enemy queued missiles cancel without spending supplies outside the leg-relative arc; vehicles retain full traverse', function () {
	for (const kind of ['striker', 'vtol'] as const) {
		const state = createState(); const unit = enemy(1, kind, 900, 780); state.enemies = [unit];
		Object.assign(state.player, point(unit, Math.PI, 100));
		const mount = { ...createMount('stream-missiles'), slot: kind === 'vtol' ? 0 : 2, rocketVolley: { remaining: 1, nextIn: 0 } };
		unit.loadout = [mount]; unit.cooldown = 100; const rounds = mount.rounds;
		enemiesStep(state, dt);
		if (kind === 'striker') {
			expect(state.shots).toHaveLength(0); expect(mount.rounds).toBe(rounds); expect(mount.rocketVolley).toBeUndefined();
		} else expect(state.shots).toHaveLength(1);
	}
});

test('ECS allows rear fire, freezes on pause and resets with a new state', async function () {
	const combat = createCombatRuntime(); const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(dt).build();
	try {
		await world.initialize(); const initial = createState(); initial.spawnIn = Infinity;
		initial.player.angle = 0; initial.player.turret = Math.PI;
		initial.enemies = [enemy(1, 'scout', initial.player.x - 100, initial.player.y)];
		const state = combat.attach(initial); combat.setEnabled(true);
		combat.setControls(function () { return { ...idle, targetId: 1, turretTurn: 1, fire: [true, true, true, true] }; });
		world.update(dt); expect(state.player.turret).toBeGreaterThan(Math.PI); expect(state.stats.shotsFired).toBeGreaterThan(0);
		combat.setEnabled(false); const paused = JSON.stringify(state); world.update(0.1); expect(JSON.stringify(state)).toBe(paused);
		const next = combat.attach(createState()); expect(next.player.turret).toBe(next.player.angle); expect(next.player.targetId).toBeUndefined();
	} finally { await world.dispose(); }
});
