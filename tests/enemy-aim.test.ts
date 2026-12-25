import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import type { Contract, MissionMap } from '../src/campaign-types';
import { loadedMounts } from '../src/combat-resources';
import { createCombatRuntime } from '../src/combat-runtime';
import { observeTarget, type EnemyRank, type EnemyTrack } from '../src/enemy-aim';
import { rigFrame } from '../src/rig-stats';
import type { Difficulty } from '../src/operation';
import { ARENA, createMissionState, createState, enemiesStep, enemyAimPoint, projectilesStep, spawningStep, weaponsStep } from '../src/simulation';

const dt = 1 / 60;
const contract: Contract = { id: 'aim-test', seed: 27, planetId: 'meridian', kind: 'clearance', tier: 5,
	employer: 'freeholds', opponent: 'combine', title: 'Field test', briefing: '', reward: 100, favor: 1, hostility: 1, requiredReputation: 0 };
const map: MissionMap = { seed: 27, biome: 'badlands', width: 4000, height: 3000, drop: { x: 1800, y: 1500 },
	objective: { x: 1100, y: 1500 }, extraction: { x: 1000, y: 1800 }, sites: [], landmarks: [] };
const cover = { roads: [], obstacles: [{ kind: 'shed' as const, x: 1450, y: 1500, width: 60, depth: 130, height: 160 }] };
const duel = function (tier: Contract['tier'], seed = contract.seed, difficulty: Difficulty = 'standard') {
	const state = createMissionState({ ...contract, duel: true, tier, seed }, { frame: 'warden', map: { ...map }, difficulty });
	const enemy = state.enemies[0];
	if (!enemy?.catalog || !enemy.crew || !state.mission) throw new Error('Missing duel pilot');
	enemy.stationary = true;
	enemy.engaged = true;
	return { state, enemy, crew: enemy.crew, field: state.mission.map };
};

test('duel ranks change the first shot on top of deployment, independently of global difficulty', function () {
	for (const [tier, rank, ticks] of [[1, 'recruit', 192], [5, 'regular', 132], [8, 'veteran', 96]] as const) {
		for (const difficulty of ['story', 'veteran'] as const) {
			const { state, enemy, crew } = duel(tier, 27, difficulty);
			expect(crew.rank).toBe(rank);
			state.player.x = enemy.x + 500;
			for (let i = 1; i < ticks; i++) enemiesStep(state, dt);
			expect(state.shots).toHaveLength(0);
			enemiesStep(state, dt);
			expect(state.shots[0]?.owner).toBe(enemy.id);
		}
	}
});

test('a dueling Kestrel keeps full torso speed under sustained Rattler fire when its target crosses', function () {
	const { state, enemy } = duel(1);
	for (let tick = 0; tick < 210 && !state.shots.length; tick++) enemiesStep(state, dt);
	expect(state.shots).toHaveLength(2);
	for (let tick = 0; tick < 15; tick++) enemiesStep(state, dt);
	const before = enemy.angle;
	state.player.y += 500;
	enemiesStep(state, dt);
	expect(enemy.angle - before).toBeCloseTo(rigFrame('kestrel', enemy.build).turretRate * dt, 8);
});

test('firing before a reinforcement wave cannot reroll its crews', function () {
	const arrivals = function (fire: boolean) {
		const state = createMissionState({ ...contract, kind: 'defend', seed: 3 }, { frame: 'harrow', map });
		for (let i = 0; i < 55; i++) weaponsStep(state, { drive: 0, turn: 0, stop: true, aim: map.objective, fire: [fire, false, false, false], coolant: false }, dt);
		expect(state.strikes).toHaveLength(fire ? 1 : 0);
		state.spawnIn = 0;
		spawningStep(state, dt);
		state.spawnIn = Infinity;
		spawningStep(state, 30);
		expect(state.enemies.length).toBeGreaterThan(0);
		return state.enemies.map(function (enemy) { return enemy.crew; });
	};
	expect(arrivals(true)).toEqual(arrivals(false));
});

test('a pilot remembers the last visible point, forgets it, and must reacquire after cover even across a pause', async function () {
	const { state: initial, field } = duel(5);
	field.terrain = cover;
	initial.player.y = 1200;
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(dt).build();
	await world.initialize();
	try {
		const state = combat.attach(initial);
		const enemy = state.enemies[0];
		if (!enemy) throw new Error('Missing attached pilot');
		enemy.loadout = loadedMounts(['autocannon']);
		combat.setEnabled(true);
		const ticks = function (count: number) { for (let i = 0; i < count; i++) world.update(dt); };
		ticks(50);
		state.player.y = 1500;
		enemy.cooldown = 0;
		ticks(15);
		expect(enemyAimPoint(state, enemy)?.y).toBeCloseTo(1200);
		state.player.y = 1550;
		ticks(40);
		expect(enemyAimPoint(state, enemy)?.y).toBeCloseTo(1200);
		ticks(25);
		expect(enemyAimPoint(state, enemy)).toBeUndefined();
		state.player.y = 1770;
		ticks(10);
		combat.setEnabled(false); ticks(90);
		combat.setEnabled(true); ticks(49);
		expect(state.shots).toHaveLength(0);
		ticks(1);
		expect(state.shots[0]?.owner).toBe(enemy.id);
	} finally { await world.dispose(); }
});

test('a tank switching from a rig to the relay must acquire again even on the same bearing', function () {
	const state = createState();
	state.player.y = ARENA.relayY;
	state.warnings.push({ kind: 'tank', x: ARENA.relayX - 300, y: ARENA.relayY, life: .001 });
	spawningStep(state, dt);
	const tank = state.enemies[0];
	if (!tank?.crew) throw new Error('Missing vehicle crew');
	tank.stationary = true;
	expect(tank.crew.rank).toBe('recruit');
	for (let i = 0; i < 75; i++) enemiesStep(state, dt);
	state.player.x += 500;
	tank.cooldown = 0;
	for (let i = 0; i < 59; i++) enemiesStep(state, dt);
	expect(state.shots).toHaveLength(0);
	enemiesStep(state, dt);
	expect(state.shots[0]?.owner).toBe(tank.id);
});

test('a Harrow can lob over cover without pre-acquiring the target for its direct gun', function () {
	const { state, enemy, field } = duel(9);
	field.terrain = cover;
	state.player.x = 1700;
	for (let i = 0; i < 100; i++) enemiesStep(state, dt);
	expect(state.strikes.length).toBeGreaterThan(0);
	expect(state.shots).toHaveLength(0);
	state.player.y = 1700;
	for (let i = 0; i < 23; i++) enemiesStep(state, dt);
	expect(state.shots).toHaveLength(0);
	enemiesStep(state, dt);
	expect(state.shots[0]?.owner).toBe(enemy.id);
});

test('a reversal disrupts settled aim and successive rounds share a correction', function () {
	const crew = { rank: 'recruit', seed: 9 } as const;
	let track: EnemyTrack | undefined;
	const follow = function (x: number) {
		track = observeTarget(crew, track, 0, { x, y: 700, elevation: 40 }, dt);
		if (!track) throw new Error('Lost an exposed target');
		return track;
	};
	for (let tick = 0; tick < 960; tick++) follow(tick);
	const steady = follow(960);
	const reversed = follow(959);
	expect(Math.abs(steady.offset)).toBeLessThan(.003);
	expect(Math.abs(reversed.offset)).toBeGreaterThan(.01);
	expect(follow(958).offset).toBeCloseTo(reversed.offset, 2);
	for (let tick = 0; tick < 1080; tick++) follow(958);
	expect(Math.abs(follow(958).offset)).toBeLessThan(.001);
});

// Give every rank the same gun and the same paths. Measure actual impacts,
// including projectile travel time, rather than just sampling requested angles.
const orbitHits = function (rank: EnemyRank, direction: number) {
	let hits = 0;
	for (let seed = 0; seed < 12; seed++) {
		const { state, enemy, crew } = duel(5, seed);
		enemy.crew = { ...crew, rank };
		enemy.cooldown = 0;
		enemy.loadout = loadedMounts(['autocannon']);
		for (let tick = 0; tick < 480; tick++) {
			const angle = direction * tick * dt * 90 / 700;
			state.player.x = enemy.x + Math.cos(angle) * 700;
			state.player.y = enemy.y + Math.sin(angle) * 700;
			enemiesStep(state, dt);
			const hp = state.player.hp;
			projectilesStep(state, dt);
			if (state.player.hp < hp) hits++;
		}
	}
	return hits;
};

test('rank improves actual hits on a crossing rig in both directions without favoring an orbit', function () {
	let previous = 0;
	for (const rank of ['recruit', 'regular', 'veteran'] as const) {
		const clockwise = orbitHits(rank, 1), counter = orbitHits(rank, -1);
		expect(Math.abs(clockwise - counter)).toBeLessThan(12);
		expect(Math.min(clockwise, counter)).toBeGreaterThan(previous);
		previous = Math.max(clockwise, counter);
	}
});

test('early Specters lose ARC contact on a crossing Kestrel without weakening hits or disturbing Rattler fire', function () {
	const sample = function (tier: 1 | 2 | 3, speed: number) {
		let hits = 0, damage = 0;
		const rounds = [];
		for (let seed = 0; seed < 8; seed++) {
			// Keep the same pilot, mounts and approach across the mission tier boundary.
			const { enemy } = duel(2, seed);
			const state = createMissionState({ ...contract, seed, tier }, { frame: 'kestrel', map });
			state.enemies = [enemy];
			for (let tick = 0; tick < 420; tick++) {
				const angle = (seed % 2 ? 1 : -1) * tick * dt * speed / 395;
				state.player.x = enemy.x + Math.cos(angle) * 395;
				state.player.y = enemy.y + Math.sin(angle) * 395;
				state.player.turret = angle + Math.PI;
				state.player.speed = speed;
				const hp = state.player.hp;
				// Only beams apply damage before the projectile phase.
				enemiesStep(state, dt);
				if (state.player.hp < hp) hits++;
			}
			damage += state.stats.damageTaken;
			rounds.push(...state.shots);
		}
		return { hits, damage, rounds };
	};
	const later = sample(3, 90);
	expect(later.rounds.length).toBeGreaterThan(0);
	for (const tier of [1, 2] as const) {
		const moving = sample(tier, 90);
		expect(moving.hits).toBeGreaterThan(0);
		expect(moving.hits).toBeLessThan(sample(tier, 0).hits);
		expect(moving.hits).toBeLessThan(later.hits);
		expect(moving.damage / moving.hits).toBeCloseTo(later.damage / later.hits);
		expect(moving.rounds).toEqual(later.rounds);
	}
});
