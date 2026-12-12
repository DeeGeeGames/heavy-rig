import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createCombatRuntime } from '../src/combat-runtime';
import { loadedMounts } from '../src/combat-resources';
import { stockPackage } from '../src/hardpoints';
import { createState, enemiesStep, playerFiringSolution, projectilesStep, step, type Controls, type Unit } from '../src/simulation';

const dt = 1 / 60;
const combatants = function () {
	const state = createState({ frame: 'warden-b' });
	state.spawnIn = 100;
	Object.assign(state.player, { x: 460, y: 880, angle: 0, turret: 0 });
	state.loadout = loadedMounts(stockPackage(state.frame).loadout);
	const enemy: Unit = {
		id: state.nextId++, kind: 'striker', heavy: false, hp: 100, maxHp: 100,
		x: 830, y: 880, angle: Math.PI, hullAngle: Math.PI, engaged: true, stationary: true, cooldown: 0,
		loadout: loadedMounts(stockPackage(state.frame).loadout),
		catalog: { frameId: state.frame, throttle: 0, speed: 0, shotsFired: 0 },
	};
	state.enemies.push(enemy);
	const controls: Controls = { drive: 0, turn: 0, stop: true, aim: enemy, targetId: enemy.id, coolant: false, fire: [false, false, false, false] };
	return { state, enemy, controls };
};

test('a flank breach interrupts the strongest bank on that side and its outage freezes with the live combat clock', async function () {
	const { state, controls } = combatants();
	state.enemies = [];
	state.shots.push({ kind: 'enemy', x: 460, y: 915, elevation: 40, vx: 0, vy: -1200, damage: 26, life: 1, target: undefined });
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(dt).build();
	try {
		await world.initialize();
		const live = combat.attach(state);
		combat.setControls(function () { return controls; });
		combat.setEnabled(true);
		world.update(dt);
		const bank = live.loadout[3];
		if (!bank) throw new Error('Missing right Tempest');
		expect(live.player.hp).toBeCloseTo(100 - 23 - 3 * 1.4);
		expect(live.player.armor?.right).toBe(0);
		expect(live.player.armor?.left).toBe(1);
		expect(bank.offline).toBe(true);
		expect(live.loadout[1]?.offline).toBeUndefined();
		expect(playerFiringSolution(live)[3]?.status).toBe('OFFLINE');
		const outage = bank.cooldown;
		combat.setEnabled(false);
		for (let i = 0; i < 120; i++) world.update(dt);
		expect(bank.cooldown).toBe(outage);
		combat.setEnabled(true);
		combat.setControls(function () { return { ...controls, fire: [false, false, false, true] }; });
		for (let i = 0; i < 710; i++) world.update(dt);
		expect(live.stats.shotsFired).toBe(0);
		for (let i = 0; i < 15; i++) world.update(dt);
		expect(live.stats.shotsFired).toBe(1);
		expect(live.player.armor?.right).toBe(0);
		const next = combat.attach(combatants().state);
		expect(next.player.armor).toBeUndefined();
		expect(next.loadout.some(function (mount) { return mount.offline; })).toBe(false);
	} finally { await world.dispose(); }
});

test('aiming trades hull damage for a specific mount and cannot disable a second bank through the front', function () {
	const { state, enemy, controls } = combatants();
	enemy.cooldown = 200;
	for (let i = 0; i < 60; i++) step(state, controls, dt);
	expect(state.player.armTrack?.progress).toBe(1);
	// Only the shot already aimed at this pilot carries the call after releasing Stop.
	step(state, { ...controls, fire: [false, false, false, true] }, dt);
	step(state, { ...controls, stop: false }, dt);
	expect(state.player.armTrack).toBeUndefined();
	projectilesStep(state, .4);
	expect(enemy.hp).toBeCloseTo(100 - 8 * .65);
	expect(enemy.armor?.front).toBe(1);
	expect(enemy.armor?.right).toBeLessThan(1);
	for (let i = 0; i < 420; i++) step(state, { ...controls, fire: [true, true, false, true] }, dt);
	expect(enemy.loadout?.[3]?.offline).toBe(true);
	expect(state.player.armTrack).toBeUndefined();
	expect(enemy.armor?.left).toBe(1);
	expect(enemy.armor?.front).toBeLessThan(1);
});

test('moving before a rival finishes targeting an arm forces reacquisition', function () {
	const { state, enemy } = combatants();
	for (let i = 0; i < 130; i++) enemiesStep(state, dt);
	expect(enemy.catalog?.armTrack?.progress).toBeGreaterThan(.6);
	state.player.speed = 50;
	enemiesStep(state, dt);
	expect(enemy.catalog?.armTrack).toBeUndefined();
	state.player.speed = 0;
	for (let i = 0; i < 200; i++) enemiesStep(state, dt);
	expect(state.shots.some(function (shot) { return shot.called?.targetId === 0; })).toBe(true);
});
