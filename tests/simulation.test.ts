import { acquireMissileTarget, GUIDED_TEST_RANGE } from './missile-fixture';
import { describe, expect, test } from 'bun:test';
import { getEnemyDefense, angleDelta, createState, ENEMY_STATS, step, type Controls, type EnemyKind, type State } from '../src/simulation';
import { getWaveDefinition, WAVES, type Difficulty } from '../src/operation';
import { frameWeight } from '../src/combat-resources';
import { createMount, getWeapon } from '../src/arsenal';
// Warden combat fixtures equip only weapons accepted by their physical hardpoints.
const createCombatState = function (options: { difficulty?: Difficulty } = {}) {
	const state = createState(options);
	state.loadout = [createMount('autocannon'), createMount('machine-gun'), createMount('cluster-missiles')];
	return state;
};
const idle: Controls = { drive: 0, stop: false, turn: 0, aim: { x: 900, y: 200 }, fire: [false, false, false, false], coolant: false };
const run = function (state: State, seconds: number, input = idle) { for (let i = 0; i < seconds * 60; i++) step(state, input, 1 / 60); };
const target = function (state: State, x = 900, y = 580) { state.enemies.push({ id: state.nextId++, x, y, angle: 0, cooldown: 100, hp: 100, maxHp: 100, heavy: false, kind: 'striker' }); };
describe('Heavy Rig combat', function () {
	test('heavy drive accelerates gradually and turning uses the shortest angle', function () {
		const state = createCombatState(); run(state, 0.1, { ...idle, drive: 1 });
		expect(state.player.speed).toBeGreaterThan(0); expect(state.player.speed).toBeLessThan(20);
		expect(Math.abs(angleDelta(Math.PI - 0.1, -Math.PI + 0.1) - 0.2)).toBeLessThan(0.001);
	});
	test('throttle persists after release and clamps in both directions', function () {
		const state = createCombatState(); run(state, 1, { ...idle, drive: 1 });
		expect(state.player.throttle).toBeCloseTo(0.75);
		const speed = state.player.speed; run(state, 0.5);
		expect(state.player.throttle).toBeCloseTo(0.75); expect(state.player.speed).toBeGreaterThan(speed);
		run(state, 2, { ...idle, drive: 1 }); expect(state.player.throttle).toBe(1);
		run(state, 4, { ...idle, drive: -1 }); expect(state.player.throttle).toBe(-1);
		run(state, 2); const reverseLimit = 48 * frameWeight(state.frame, state.loadout).modifier;
		expect(state.player.speed).toBeLessThan(-reverseLimit * 0.95); expect(state.player.speed).toBeGreaterThanOrEqual(-reverseLimit);
	});
	test('neutral stops engine demand immediately while momentum decays', function () {
		const state = createCombatState(); run(state, 1.5, { ...idle, drive: 1 });
		const speed = state.player.speed;
		step(state, { ...idle, stop: true, drive: 1 }, 1 / 60);
		expect(state.player.throttle).toBe(0); expect(state.player.speed).toBeGreaterThan(0); expect(state.player.speed).toBeLessThan(speed);
		run(state, 4); expect(state.player.throttle).toBe(0); expect(Math.abs(state.player.speed)).toBeLessThan(0.2);
		expect(createState().player.throttle).toBe(0);
	});
	test('cannon shell damages a target and has a reload interval', function () {
		const state = createCombatState(); target(state); run(state, 0.4, { ...idle, targetId: 1, fire: [true, false, false, false] });
		expect(state.enemies[0]?.hp).toBe(62); expect(state.cannonIn).toBeGreaterThan(0);
	});
	test('laser hits the nearest target and overheats under sustained fire', function () {
		const state = createState({ frame: 'longbow', starter: 'laser' }); target(state); target(state, 900, 500);
		run(state, 0.7, { ...idle, targetId: 1, fire: [true, false, false, false] });
		expect(state.enemies[0]?.hp).toBeLessThan(100); expect(state.enemies[1]?.hp).toBe(100);
		for (let tick = 0; tick < 30 * 60 && !state.player.overheated; tick++) step(state, { ...idle, targetId: 1, fire: [true, false, false, false] }, 1 / 60);
		expect(state.player.overheated).toBe(true);
		const heat = state.player.heat; run(state, 0.2, { ...idle, targetId: 1, fire: [true, false, false, false] });
		expect(state.cannonIn).toBe(0); expect(state.player.heat).toBeLessThan(heat);
		run(state, 7); expect(state.player.overheated).toBe(false);
	});
	test('missiles lock the selected target and salvo cannot spam', function () {
		const state = createCombatState(); Object.assign(state.player, { x: 100, angle: 0, turret: 0 });
		const aim = { x: state.player.x + GUIDED_TEST_RANGE, y: state.player.y };
		target(state, 300, 600); target(state, aim.x, aim.y); acquireMissileTarget(state, 2);
		step(state, { ...idle, targetId: 2, fire: [false, false, true, false], aim }, 1 / 60);
		expect(state.shots).toHaveLength(2); expect(state.shots.every(function (shot) { return shot.target === 2; })).toBe(true);
		step(state, { ...idle, targetId: 2, fire: [false, false, true, false] }, 1 / 60); expect(state.shots).toHaveLength(2);
	});
	test('relay destruction loses and terminal states freeze', function () {
		const state = createCombatState(); state.relay = 0; step(state, idle, 1 / 60);
		expect(state.outcome).toBe('lost'); const time = state.time; run(state, 1); expect(state.time).toBe(time);
	});
	test('cleared waves advance without repairing or resupplying and the final clear wins', function () {
		const state = createCombatState(); state.player.hp = 50; state.spawned = 5; run(state, 4.1);
		expect(state.phase).toBe('combat'); expect(state.wave).toBe(2); expect(state.player.hp).toBe(50);
		expect(state.coolantCharges).toBe(2); expect(state.loadout.map(function (mount) { return getWeapon(mount.weapon).tier; })).toEqual([0, 0, 0]);
		state.wave = WAVES.length; state.spawned = getWaveDefinition(state.wave).enemies.length; state.enemies = []; state.shots = []; state.intermission = 0; run(state, 4.1);
		expect(state.outcome).toBe('won');
	});
	test('ignoring the assault eventually loses the relay', function () {
		const state = createCombatState(); run(state, 160); expect(state.outcome).toBe('lost');
	});
	test('spawn warnings precede units and block wave completion', function () {
		const state = createCombatState(); state.spawned = 4; state.spawnIn = 0;
		step(state, idle, 1 / 60);
		const inbound = state.warnings[0];
		if (!inbound?.drop) throw new Error('Expected a transport carrying the last rig');
		run(state, inbound.life - .1);
		expect(state.enemies).toHaveLength(0); expect(state.intermission).toBe(0);
		run(state, .15);
		expect(state.warnings).toHaveLength(0); expect(state.enemies).toHaveLength(1);
		const rig = state.enemies[0];
		if (!rig) throw new Error('Expected the last rig to disembark');
		expect(Math.hypot(rig.x - inbound.x, rig.y - inbound.y)).toBeLessThan(5);
	});
	test('enemy roles have different movement speeds, engagement ranges and durability', function () {
		const positions = new Map<EnemyKind, number>();
		for (const kind of ['scout', 'striker', 'siege'] satisfies EnemyKind[]) {
			const state = createCombatState(); state.spawnIn = 100;
			state.enemies.push({ id: 1, x: 100, y: 600, hp: ENEMY_STATS[kind].hp, maxHp: ENEMY_STATS[kind].hp, angle: 0, cooldown: 0, heavy: kind === 'siege', kind });
			run(state, 1); positions.set(kind, state.enemies[0]?.x ?? 0);
		}
		expect(positions.get('scout') ?? 0).toBeGreaterThan(positions.get('striker') ?? 0);
		expect(positions.get('striker') ?? 0).toBeGreaterThan(positions.get('siege') ?? 0);
		expect(ENEMY_STATS.siege.hp).toBeGreaterThan(ENEMY_STATS.striker.hp);
		expect(ENEMY_STATS.striker.hp).toBeGreaterThan(ENEMY_STATS.scout.hp);
		expect(ENEMY_STATS.siege.range).toBeGreaterThan(ENEMY_STATS.striker.range);
		expect(ENEMY_STATS.striker.range).toBeGreaterThan(ENEMY_STATS.scout.range);
	});
	test('coolant is edge-triggered, bounded and clears a cooled lockout', function () {
		const state = createCombatState(); state.player.heat = 90; state.player.overheated = true;
		step(state, { ...idle, coolant: true }, 1 / 60);
		expect(state.player.heat).toBeLessThan(35); expect(state.player.overheated).toBe(false);
		expect(state.coolantCharges).toBe(1); expect(state.events).toContain('coolant');
		state.player.heat = 90; run(state, 0.2, { ...idle, coolant: true }); expect(state.coolantCharges).toBe(1);
		step(state, idle, 1 / 60); step(state, { ...idle, coolant: true }, 1 / 60); expect(state.coolantCharges).toBe(0);
		step(state, idle, 1 / 60); step(state, { ...idle, coolant: true }, 1 / 60); expect(state.coolantCharges).toBe(0);
	});

	test('kills leave wrecks without powerups, and events do not replay after terminal state', function () {
		const state = createCombatState(); target(state); target(state, 1200, 300);
		for (const enemy of state.enemies) enemy.hp = 0;
		step(state, idle, 1 / 60); expect(state.kills).toBe(2); expect(state.wrecks).toHaveLength(2);
		expect(state.events).toContain('explosion');
		state.relay = 0; step(state, idle, 1 / 60); expect(state.events).toContain('defeat');
		step(state, idle, 1 / 60); expect(state.events).toHaveLength(0);
	});
	test('cannon uses the nearest swept hit and does not propel a neutral mech backward', function () {
		const state = createCombatState(); state.spawnIn = 100;
		target(state, 900, 580); target(state, 900, 590);
		state.shots.push({ x: 900, y: 650, vx: 0, vy: -4000, life: 1, kind: 'cannon', target: undefined, damage: 38 });
		step(state, { ...idle, fire: [true, false, false, false] }, 0.04);
		expect(state.enemies[0]?.hp).toBe(100); expect(state.enemies[1]?.hp).toBe(62); expect(state.player.speed).toBe(0);
	});

	test('artillery announces a fixed impact point and gives a neutral mech time to escape', function () {
		const state = createState(); state.spawnIn = 100;
		state.enemies.push({ id: 1, x: 850, y: 800, hp: 125, maxHp: 125, angle: Math.atan2(-20, 50), cooldown: 0, heavy: true, kind: 'siege' });
		step(state, idle, 1 / 60);
		const strike = state.strikes[0]; if (!strike) throw new Error('Missing artillery warning');
		expect(strike.x).toBe(900); expect(strike.y).toBe(780); expect(state.player.hp).toBe(100);
		run(state, 0.3); // Reaction time before raising throttle.
		run(state, 3.3, { ...idle, drive: 1 });
		expect(state.strikes).toHaveLength(0); expect(state.player.hp).toBe(100);
		const stationary = createState(); stationary.spawnIn = 100;
		stationary.enemies.push({ id: 1, x: 850, y: 800, hp: 125, maxHp: 125, angle: Math.atan2(-20, 50), cooldown: 0, heavy: true, kind: 'siege' });
		run(stationary, 2.9);
		expect(stationary.player.hp).toBe(94); expect(stationary.stats.damageTaken).toBe(6);
	});

	test('siege armor rewards side hits and its cooling window exposes the front', function () {
		const hit = function (rear: boolean, recovering: boolean) {
			const state = createCombatState(); state.spawnIn = 100;
			const enemy = { id: 1, x: 900, y: 580, hp: 125, maxHp: 125, angle: Math.PI / 2, cooldown: 100, heavy: true, kind: 'siege' as const,
				...(recovering ? { attack: { phase: 'recovery' as const, remaining: 3, cycle: 1 } } : {}) };
			state.enemies.push(enemy);
			state.shots.push({ x: 900, y: rear ? 530 : 630, vx: 0, vy: rear ? 4000 : -4000, life: 1, kind: 'cannon', target: undefined, damage: 38 });
			step(state, idle, 0.04);
			return 125 - enemy.hp;
		};
		expect(hit(false, false)).toBeCloseTo(38 * 0.6);
		expect(hit(true, false)).toBeCloseTo(38);
		expect(hit(false, true)).toBeCloseTo(38 * 1.35);
	});

	test('barrage commitment fixes facing and impact positions, and ordnance survives its shooter', function () {
		const state = createCombatState(); state.spawnIn = 100; state.player.y = 600;
		state.enemies.push({ id: 1, x: 400, y: 600, hp: 420, maxHp: 420, angle: 0, cooldown: 0, heavy: true, kind: 'siege', commander: true });
		step(state, idle, 1 / 60);
		const enemy = state.enemies[0]; if (!enemy) throw new Error('Missing commander');
		const positions = state.strikes.map(function (strike) { return { x: strike.x, y: strike.y }; });
		expect(positions.length).toBeGreaterThan(1);
		expect(state.effects.filter(function (effect) { return effect.feedback?.type === 'fire'; }).map(function (effect) { return effect.feedback; }))
			.toMatchObject([{ type: 'fire', family: 'artillery', shooter: enemy.id, slot: 4, heavy: true }]);
		state.player.x = 500; state.player.y = 200;
		run(state, 1);
		expect(enemy.angle).toBe(0); expect(enemy.x).toBe(400); expect(enemy.y).toBe(600);
		expect(state.strikes.map(function (strike) { return { x: strike.x, y: strike.y }; })).toEqual(positions);
		enemy.hp = 0; step(state, idle, 1 / 60);
		expect(state.enemies).toHaveLength(0); expect(state.strikes).toHaveLength(positions.length);
	});

	test('both commander patterns allow a neutral frame to escape after reaction time and then expose armor', function () {
		for (const enraged of [false, true]) for (let direction = 0; direction < 8; direction++) {
			const state = createState(); state.spawnIn = 100; state.player.y = 600; state.player.angle = direction * Math.PI / 4;
			state.enemies.push({ id: 1, x: 400, y: 600, hp: enraged ? 200 : 420, maxHp: 420, angle: 0, cooldown: 0, heavy: true, kind: 'siege', commander: true });
			step(state, idle, 1 / 60);
			const enemy = state.enemies[0]; if (!enemy) throw new Error('Missing commander');
			expect(getEnemyDefense(state, enemy).enraged).toBe(enraged); expect(getEnemyDefense(state, enemy).exposed).toBe(false);
			run(state, 0.3); // Leave time to notice the committed pattern.
			run(state, 4.7, { ...idle, drive: 1 });
			expect(state.player.hp).toBe(100); expect(state.strikes).toHaveLength(0);
			expect(enemy.attack?.phase).toBe('recovery'); expect(getEnemyDefense(state, enemy).exposed).toBe(true);
			expect(enemy.attack?.remaining).toBeGreaterThan(3);
		}
	});

	test('incoming artillery prevents wave advancement and can still lose the relay', function () {
		const state = createCombatState(); state.spawned = 5; state.intermission = 3.9; state.relay = 5;
		state.strikes.push({ id: 1, x: 900, y: 600, life: 0.5, duration: 2.8, radius: 62, damage: 10 });
		run(state, 0.3); expect(state.phase).toBe('combat'); expect(state.outcome).toBe('playing');
		run(state, 0.3); expect(state.outcome).toBe('lost'); expect(state.phase).toBe('combat');
	});

	test('difficulty changes actual hostile armor and damage while keeping the same operation', function () {
		const story = createState({ difficulty: 'story' }); const veteran = createState({ difficulty: 'veteran' });
		for (const state of [story, veteran]) {
			state.spawnIn = 100;
			state.warnings.push({ kind: 'siege', x: 850, y: 800, life: 0.01 });
			step(state, idle, 1 / 60);
			const enemy = state.enemies[0]; if (!enemy) throw new Error('Missing hostile'); enemy.cooldown = 0; enemy.angle = Math.atan2(state.player.y - enemy.y, state.player.x - enemy.x);
			run(state, 2.9);
		}
		expect(story.enemies[0]?.hp).toBeLessThan(veteran.enemies[0]?.hp ?? 0);
		expect(story.player.hp).toBeGreaterThan(veteran.player.hp);
		expect(story.stats.damageTaken).toBeCloseTo(3.3); expect(veteran.stats.damageTaken).toBeCloseTo(7.8);
	});

});

test('hostile guns and launchers fire only compatible fitted slots without multiplying attack damage', function () {
	for (const kind of ['scout', 'striker'] as const) {
		const state = createState(); state.spawnIn = 3600;
		state.warnings.push({ kind, x: state.player.x - ENEMY_STATS[kind].range * 0.85, y: state.player.y, life: 0.001 });
		run(state, 1.05); // Acquire before overriding the deployment cooldown.
		const enemy = state.enemies[0]; if (!enemy?.loadout) throw new Error('Missing equipped enemy');
		// Isolate weapon sequencing from the now rate-limited torso traverse.
		enemy.angle = enemy.hullAngle = Math.atan2(state.player.y - enemy.y, state.player.x - enemy.x);
		const expected = kind === 'scout' ? ['machine-gun', 'machine-gun'] as const : ['autocannon', 'autocannon', 'stream-missiles', 'stream-missiles'] as const;
		for (const [slot, weapon] of expected.entries()) {
			state.shots = []; enemy.cooldown = 0;
			step(state, idle, 1 / 60);
			expect(state.shots).toHaveLength(1);
			expect(state.shots[0]?.owner).toBe(enemy.id);
			expect(state.shots[0]?.weapon).toBe(weapon);
			expect(state.shots[0]?.slot).toBe(slot);
			expect(state.shots[0]?.damage).toBe(ENEMY_STATS[kind].damage / getWeapon(weapon).projectiles);
		}
		enemy.loadout = [{ ...createMount('laser'), slot: 0 }, { ...createMount('machine-gun'), slot: 2 }];
		state.shots = []; enemy.cooldown = 0;
		step(state, idle, 1 / 60);
		expect(state.shots).toHaveLength(0);
	}
});

test('siege and commander barrages require their equipped dorsal cannon and preserve warning timing', function () {
	for (const commander of [false, true]) {
		const state = createState(); state.spawnIn = 3600;
		state.warnings.push({ kind: 'siege', commander, x: state.player.x - 150, y: state.player.y, life: 0.001 });
		step(state, idle, 1 / 60);
		const enemy = state.enemies[0]; if (!enemy?.loadout) throw new Error('Missing equipped siege');
		enemy.cooldown = 0; enemy.angle = 0;
		step(state, idle, 1 / 60);
		expect(state.strikes.length).toBeGreaterThan(0);
		for (const strike of state.strikes) {
			expect(strike.owner).toBe(enemy.id); expect(strike.slot).toBe(4); expect(strike.weapon).toBe('autocannon');
			expect(strike.duration).toBeGreaterThanOrEqual(commander ? 3.2 : 2.8);
		}
		state.strikes = []; delete enemy.attack; enemy.cooldown = 0;
		enemy.loadout = [{ ...createMount('machine-gun'), slot: 4 }, { ...createMount('autocannon'), slot: 2 }];
		step(state, idle, 1 / 60);
		expect(state.strikes).toHaveLength(0); expect(state.shots).toHaveLength(0);
	}
});
