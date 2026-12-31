import { acquireMissileTarget, GUIDED_TEST_RANGE } from './missile-fixture';
import { holdTriggers } from './weapon-ticks';
import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createMount, weaponIdForTier } from '../src/arsenal';
import { createCombatRuntime } from '../src/combat-runtime';
import { coolingStep, createState, weaponsStep, projectilesStep, type Controls, type PresetEnemyKind, type Unit } from '../src/simulation';
import { enemyVolume } from '../src/combat-spatial';
import { getPlayerMuzzle } from '../src/weapon-rig';

const idle: Controls = { drive: 0, turn: 0, stop: false, aim: { x: 1300, y: 780 }, fire: [false, false, false, false], coolant: false };
const enemy = function (id: number, x: number, kind: PresetEnemyKind): Unit { return { id, x, y: 780, kind, hp: 1000, maxHp: 1000, angle: 0, cooldown: 999, heavy: false }; };
const setup = function () { const state = createState(); state.spawnIn = 999; state.player.turret = 0; return state; };

test('frontal armor takes the same glancing hit at the old and new ballistic speeds', function () {
	for (const [kind, damage, oldSpeed] of [['cannon', 38, 650], ['bullet', 4, 1000]] as const) {
		for (const speed of [oldSpeed, oldSpeed * 4]) {
			const state = setup();
			const siege = { ...enemy(1, 660, 'siege'), angle: Math.PI / 2 }; state.enemies = [siege];
			state.shots.push({ kind, x: 400, y: siege.y + 18, elevation: 55.5, vx: speed, vy: 0, life: 2, damage, target: undefined });
			while (state.shots.length) projectilesStep(state, 1 / 60);
			expect(siege.hp).toBeCloseTo(1000 - damage * 0.6);
		}
	}
});

test('acquired aircraft fire starts at the articulated muzzle and stays straight after the target and shooter move', function () {
	const state = setup(); const target = enemy(1, 1300, 'vtol'); state.enemies = [target];
	weaponsStep(state, { ...idle, targetId: target.id, fire: [true, false, false, false] }, 1 / 60);
	const shot = state.shots[0]; if (!shot || shot.elevation === undefined || shot.vElevation === undefined) throw new Error('Missing spatial shot');
	const expected = getPlayerMuzzle(state.frame, 0, state.player, 0, undefined, enemyVolume(target));
	expect(shot.x).toBeCloseTo(expected.x); expect(shot.y).toBeCloseTo(expected.y); expect(shot.elevation).toBeCloseTo(expected.elevation);
	expect(shot.vElevation).toBeGreaterThan(0);
	const velocity = [shot.vx, shot.vy, shot.vElevation]; const origin = { ...shot };
	target.x += 100; target.y += 200; state.player.x -= 200; state.player.turret = 2;
	projectilesStep(state, 0.1);
	expect([shot.vx, shot.vy, shot.vElevation]).toEqual(velocity);
	expect(shot.x).toBeCloseTo(origin.x + shot.vx * 0.1); expect(shot.elevation).toBeCloseTo(expected.elevation + shot.vElevation * 0.1);
});

test('free fire remains horizontal and cannot hit aircraft sharing its ground-plane path', function () {
	const state = setup(); const target = enemy(1, 1200, 'helicopter'); state.enemies = [target];
	weaponsStep(state, { ...idle, fire: [true, false, false, false] }, 1 / 60);
	const shot = state.shots[0]; if (!shot) throw new Error('Missing shot');
	expect(shot.vElevation).toBe(0); const elevation = shot.elevation;
	projectilesStep(state, 0.7);
	expect(target.hp).toBe(1000); expect(shot.elevation).toBe(elevation);
});

test('3D swept collision hits fast acquired rounds and intercepts a closer unit at the same altitude', function () {
	for (const blocked of [false, true]) {
		const state = setup(); const target = enemy(1, 1300, 'helicopter'); const blocker = enemy(2, 1200, 'helicopter');
		state.enemies = blocked ? [target, blocker] : [target];
		weaponsStep(state, { ...idle, targetId: 1, fire: [true, false, false, false] }, 1 / 60);
		projectilesStep(state, 0.8);
		expect(target.hp < 1000).toBe(!blocked); expect(blocker.hp < 1000).toBe(blocked); expect(state.shots.length).toBe(0);
		expect(state.effects.some(function (effect) { return effect.source !== 'muzzle' && (effect.elevation ?? 0) > 80; })).toBe(true);
	}
});

test('simultaneous grazing hits resolve by target ID for ordinary and piercing rounds', function () {
	const state = setup();
	// Both hulls touch the shot at x=1000, with the larger target listed first.
	const scout = { ...enemy(1, 1000, 'scout'), y: 805 };
	const gun = { ...enemy(2, 1000, 'artillery'), y: 733 };
	state.enemies = [gun, scout];
	const shot = { x: 960, y: 780, elevation: 36, vx: 4800, vy: 0, life: 1, target: undefined, damage: 10 };
	const hitIds: number[] = [];
	state.shots = [{ ...shot, kind: 'bullet' }, { ...shot, kind: 'ppc', hitIds }];
	projectilesStep(state, 1 / 60);
	expect(scout.hp).toBe(980);
	expect(gun.hp).toBe(990);
	expect(hitIds).toEqual([1, 2]);
});

test('a later round passes through a scout killed earlier in the same tick and excludes it from splash', function () {
	const state = setup();
	const front = enemy(1, 1000, 'scout'), rear = enemy(2, 1060, 'scout');
	front.hp = 10;
	state.enemies = [front, rear];
	const shot = { x: 970, y: front.y, elevation: 36, vx: 4800, vy: 0, life: 1, target: undefined, damage: 10 };
	state.shots = [{ ...shot, kind: 'bullet' }, { ...shot, kind: 'rocket', splash: 110 }];
	projectilesStep(state, 1 / 60);
	expect(front.hp).toBe(0);
	expect(rear.hp).toBe(990);
});

test('target elevation preserves turret traverse and dead acquisition returns to horizontal fire', function () {
	const state = setup(); const target = enemy(1, 500, 'vtol'); state.enemies = [target];
	acquireMissileTarget(state, 1);
	weaponsStep(state, { ...idle, targetId: 1, fire: [true, false, false, false] }, 1 / 60);
	expect(state.shots[0]?.vx).toBeGreaterThan(0);
	target.hp = 0; state.loadout = [createMount('autocannon')];
	weaponsStep(state, { ...idle, targetId: 1, fire: [true, false, false, false] }, 1 / 60);
	expect(state.player.targetId).toBeUndefined(); expect(state.shots[1]?.vElevation).toBe(0);
});

test('guided missiles steer vertically while beams stop at the first 3D contact', function () {
	const state = createState({ frame: 'morrow' }); state.player.turret = 0; const target = enemy(1, state.player.x + GUIDED_TEST_RANGE, 'vtol'); state.enemies = [target];
	acquireMissileTarget(state, 1);
	weaponsStep(state, { ...idle, targetId: 1, fire: [true, false, false, false] }, 1 / 60);
	const missile = state.shots[0]; if (!missile) throw new Error('Missing missile'); const before = missile.vElevation;
	target.kind = 'tank'; projectilesStep(state, 0.05); expect(missile.vElevation).toBeLessThan(before ?? 0);
	const beamState = createState({ frame: 'longbow', starter: 'laser' }); beamState.player.turret = 0;
	const air = enemy(1, 1300, 'vtol'); beamState.enemies = [air];
	holdTriggers(beamState, { ...idle, targetId: 1, fire: [true, false, false, false] }, 31);
	expect(air.hp).toBeLessThan(1000); expect(beamState.beams[0]?.origin).toBeDefined(); expect(beamState.beams[0]?.elevation).toBeGreaterThan(120);
});

test('a held laser sweeps from a ground target to aircraft before damaging it, while a new trigger starts on aim', function () {
	const state = createState({ frame: 'longbow', starter: 'laser' });
	state.player.angle = state.player.turret = 0;
	const tank = enemy(1, state.player.x + 210, 'tank');
	const air = enemy(2, state.player.x + 310, 'vtol');
	state.enemies = [tank, air];
	const dt = 1 / 60;
	const fire: Controls = { ...idle, aim: air, fire: [true, false, false, false] };
	holdTriggers(state, { ...fire, targetId: tank.id }, 31);
	const low = state.beams[0]?.aim?.direction.elevation ?? 0;
	expect(tank.hp).toBeLessThan(1000);
	weaponsStep(state, { ...fire, targetId: air.id }, dt);
	const rising = state.beams[0]?.aim?.direction.elevation ?? 0;
	expect(rising).toBeGreaterThan(low);
	expect(air.hp).toBe(1000);
	for (let tick = 0; tick < 30; tick++) weaponsStep(state, { ...fire, targetId: air.id }, dt);
	expect(state.beams[0]?.elevation).toBeGreaterThan(120);
	expect(air.hp).toBeLessThan(1000);

	const tankHp = tank.hp;
	weaponsStep(state, idle, dt);
	expect(state.beams).toHaveLength(0);
	holdTriggers(state, { ...fire, targetId: tank.id }, 31);
	expect(tank.hp).toBeLessThan(tankHp);
});

test('standard and exceptional ARC beams damage distant targets and stop at their tier limit on a miss', function () {
	for (const [tier, range] of [[0, 1740], [5, 2050]] as const) {
		const state = createState({ frame: 'longbow', starter: weaponIdForTier('laser', tier) });
		state.player.x = 40; state.player.angle = 0; state.player.turret = 0;
		const target = enemy(1, state.player.x + range, 'vtol'); state.enemies = [target];
		const controls: Controls = { ...idle, aim: target, targetId: target.id, fire: [true, false, false, false] };
		holdTriggers(state, controls, 31);
		expect(state.beam?.contact).toBe(true); expect(target.hp).toBeLessThan(1000);
		const hp = target.hp;
		target.x += 180;
		weaponsStep(state, controls, 1 / 60);
		const beam = state.beams[0];
		if (!beam?.origin || beam.elevation === undefined) throw new Error('Missing spatial beam');
		expect(beam.contact).toBe(false); expect(target.hp).toBe(hp);
		expect(Math.hypot(beam.x - beam.origin.x, beam.y - beam.origin.y, beam.elevation - beam.origin.elevation)).toBeCloseTo(range, 6);
	}
});

test('RATTLER still hits beyond its old range but loses accuracy as the same rounds travel farther', function () {
	const burstHits = function (range: number): number {
		const state = createState({ frame: 'kestrel', starter: 'machine-gun' });
		Object.assign(state.player, { x: 100, angle: 0, turret: 0 });
		const target = enemy(1, state.player.x + range, 'scout');
		state.enemies = [target];
		const controls: Controls = { ...idle, aim: target, targetId: target.id, fire: [true, false, false, false] };
		for (let tick = 0; tick < 30 * 60 && state.stats.shotsFired < 64; tick++) {
			coolingStep(state, controls, 1 / 60);
			weaponsStep(state, controls, 1 / 60);
			while (state.shots.length) projectilesStep(state, 1 / 60);
		}
		expect(state.stats.shotsFired).toBe(64);
		return state.stats.shotsHit;
	};
	const close = burstHits(200);
	const distant = burstHits(1_000);
	expect(close).toBe(64);
	expect(distant).toBeGreaterThan(0);
	expect(distant).toBeLessThan(close);
	expect(burstHits(1_400)).toBe(0);
});

test('ECS owns acquired identity through firing, pause and state replacement', async function () {
	const combat = createCombatRuntime(); const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	try {
		await world.initialize(); const initial = setup(); initial.enemies = [enemy(1, 1300, 'vtol')];
		const state = combat.attach(initial); combat.setControls(function () { return { ...idle, targetId: 1, fire: [true, false, false, false] }; }); combat.setEnabled(true);
		world.update(1 / 60); expect(state.player.targetId).toBe(1); expect(world.getResource('combatControls').current.targetId).toBe(1); expect(state.shots[0]?.vElevation).toBeGreaterThan(0);
		combat.setEnabled(false); const snapshot = JSON.stringify(state); world.update(0.1); expect(JSON.stringify(state)).toBe(snapshot);
		expect(combat.attach(createState()).player.targetId).toBeUndefined();
	} finally { await world.dispose(); }
});

test('missiles can turn around and ground contact still resolves on the final lifetime step', function () {
	const state = setup(); state.enemies = [enemy(1, 800, 'striker')];
	const missile = { x: 900, y: 780, elevation: 45, vx: 100, vy: 0, vElevation: 0, life: 5, kind: 'missile' as const, target: 1, damage: 1 };
	state.shots = [missile];
	for (let tick = 0; tick < 70; tick++) projectilesStep(state, 1 / 60);
	expect(missile.vx).toBeLessThan(0); expect(Math.hypot(missile.vx, missile.vy, missile.vElevation)).toBeCloseTo(100);
	state.enemies = [enemy(2, 900, 'tank')];
	state.shots = [{ x: 940, y: 780, elevation: 1, vx: 0, vy: 0, vElevation: -120, life: 1 / 60, kind: 'rocket', target: undefined, damage: 30, splash: 80 }];
	projectilesStep(state, 1 / 60);
	expect(state.enemies[0]?.hp).toBeLessThan(1000); expect(state.events).toContain('impact'); expect(state.effects.at(-1)?.elevation).toBe(0);
	const laserState = createState({ frame: 'longbow', starter: 'laser' }); laserState.player.turret = 0; laserState.enemies = [enemy(1, 800, 'tank')];
	holdTriggers(laserState, { ...idle, targetId: 1, fire: [true, false, false, false] }, 31);
	expect(laserState.beam).toMatchObject({ elevation: 0, contact: true });
});

test('close acquired aircraft remain hittable without a global convergence distance', function () {
	const state = setup(); const target = enemy(1, state.player.x + 60, 'helicopter'); state.enemies = [target];
	acquireMissileTarget(state, 1);
	weaponsStep(state, { ...idle, targetId: 1, fire: [true, false, false, false] }, 1 / 60);
	for (let tick = 0; tick < 20; tick++) projectilesStep(state, 1 / 60);
	expect(target.hp).toBeLessThan(1000);
});
