import { expect, test } from 'bun:test';
import { getWeapon, reserveCapacity } from '../src/arsenal';
import type { Contract, MissionMap } from '../src/campaign-types';
import { loadedMounts } from '../src/combat-resources';
import { boostProfile } from '../src/duel-maneuver';
import { createFireGroups } from '../src/fire-groups';
import { getFrame } from '../src/frames';
import { stockPackage } from '../src/hardpoints';
import { sustainedHeat } from '../src/loadout-ui';
import { salvageBuild } from '../src/missions';
import { strikeRig, type RigArmor } from '../src/rig-armor';
import { damageEquipment, rigFrame } from '../src/rig-stats';
import { QUALITIES, starterBuild, type EnhancementKind, type Quality, type RigBuild } from '../src/rigs';
import { coolingStep, createMissionState, createState, ecmDelay, enemiesStep, movementStep, playerFiringSolution, projectilesStep, squadmatesStep, weaponsStep, type Controls } from '../src/simulation';
import { GUIDED_TEST_RANGE } from './missile-fixture';

const contract: Contract = { id: 'fixture', seed: 31, planetId: 'meridian', kind: 'clearance', tier: 3,
	employer: 'freeholds', opponent: 'combine', title: 'Test', briefing: '', reward: 100, favor: 1, hostility: 1, requiredReputation: 0 };
const map: MissionMap = { seed: 31, biome: 'badlands', width: 4000, height: 2600, drop: { x: 2200, y: 1300 },
	objective: { x: 1800, y: 1300 }, extraction: { x: 1000, y: 1300 }, sites: [], landmarks: [] };
const dt = 1 / 60;
const idle: Controls = { drive: 0, turn: 0, stop: false, coolant: false, aim: map.objective, fire: [false, false, false, false] };
const equipped = function (kind: EnhancementKind, quality: Quality = 'Standard'): RigBuild {
	return { ...starterBuild(), equipment: [{ kind, quality, condition: 'functional' }] };
};

test('specialists stack against original armor and cooling without changing another rig of the same model', function () {
	const build: RigBuild = { rarity: 'Exceptional', slots: 4, points: 10, tuning: { armor: 5, cooling: 5, mobility: 0, fireRate: 0 },
		equipment: [...equipped('plating', 'Advanced').equipment, ...equipped('plating', 'Advanced').equipment,
			...equipped('sinks', 'Advanced').equipment, ...equipped('sinks', 'Advanced').equipment] };
	const body: { build: RigBuild; armor?: RigArmor } = { build };
	const front = { x: 1, y: 0, elevation: 0 };
	strikeRig(body, 'maul', [], 0, 70, 0, front);
	expect(body.armor?.front).toBeCloseTo(1 - 70 / 75);
	expect(rigFrame('maul', build).cooling).toBeCloseTo(1.5 * getFrame('maul').cooling);
	expect(strikeRig(body, 'maul', [], 0, 6, 1, front)).toBeCloseTo(5 + 1.2);
	expect(strikeRig({}, 'maul', [], 0, 51, 0, front)).toBeCloseTo(50 + 1.2);
});

test('the actual fixed-step gun cadence gains 20% across belt reloads and each round still costs one shot', function () {
	const measure = function (fireRate: number, chain = false) {
		const build: RigBuild = { ...starterBuild(), rarity: 'Uncommon', points: 5, tuning: { ...starterBuild().tuning, fireRate } };
		const state = createMissionState(contract, { map, frame: 'kestrel', build });
		state.enemies = [];
		const mount = state.loadout[0];
		if (!mount) throw new Error('Missing Rattler');
		const ammo = function () { return state.loadout.reduce(function (sum, gun) { return sum + gun.rounds; }, 0); };
		const start = ammo();
		const groups = createFireGroups(state.frame, state.loadout);
		groups.toggle(0, 1);
		if (chain) groups.switchMode(0);
		const trigger = { ...idle, fire: [true, false, false, false] as const };
		for (let tick = 0; tick < 6000; tick++) {
			const input = groups.resolve(state, trigger, playerFiringSolution);
			coolingStep(state, input, dt);
			weaponsStep(state, input, dt);
		}
		expect(state.shots.length).toBe(start - ammo());
		expect(state.shots.every(function (shot) { return shot.damage === getWeapon(mount.weapon).damage; })).toBe(true);
		return state.shots.length;
	};
	const stock = measure(0);
	for (const level of [3, 5]) {
		const linked = measure(level);
		expect(linked / stock).toBeCloseTo(level === 3 ? 1.09 : 1.2, 1);
		expect(Math.abs(measure(level, true) - linked)).toBeLessThanOrEqual(1);
	}
});

test('fitted heat estimates include the mortar shell count and frame-specific reloads', function () {
	const build: RigBuild = { ...starterBuild(), rarity: 'Uncommon', points: 5, tuning: { ...starterBuild().tuning, fireRate: 5 } };
	for (const [frame, expected] of [['harrow', 2.625], ['harrow-b', 6.146], ['harrow-c', 2.1], ['morrow-pursuer', 5.07]] as const) {
		const weapon = stockPackage(frame).loadout[0];
		if (!weapon) throw new Error('Missing primary');
		expect(sustainedHeat(getWeapon(weapon), { frame, slot: 0, build })).toBeCloseTo(expected, 2);
	}
});

test('fast, close-range missiles turn more quickly with each guidance grade, even after the launcher loses its module', function () {
	const crossing = function (build: RigBuild) {
		const state = createMissionState({ ...contract, duel: true }, { map, frame: 'morrow-pursuer', build, loadout: ['stream-missiles:t5', null, null] });
		const enemy = state.enemies[0];
		if (!enemy) throw new Error('Missing contact');
		Object.assign(enemy, { x: state.player.x - GUIDED_TEST_RANGE, y: state.player.y, build: starterBuild() });
		const input = { ...idle, aim: enemy, targetId: enemy.id };
		for (let tick = 0; tick < 60; tick++) weaponsStep(state, input, dt);
		weaponsStep(state, { ...input, fire: [true, false, false, false] }, dt);
		state.player.build = starterBuild();
		for (let tick = 0; tick < 9; tick++) {
			enemy.y += 1.5;
			projectilesStep(state, dt);
		}
		const shot = state.shots[0];
		if (!shot) throw new Error('Lost missile');
		return Math.abs(shot.y - enemy.y);
	};
	let offset = crossing(starterBuild());
	for (const quality of QUALITIES) {
		const guided = crossing(equipped('guidance', quality));
		expect(guided).toBeLessThan(offset);
		offset = guided;
	}
});

test('manual vent and emergency shutdown intercept compete for one charge at every quality', function () {
	for (const [index, quality] of QUALITIES.entries()) {
		const build = equipped('coolant', quality);
		const state = createMissionState(contract, { map, frame: 'warden', build, coolantCharges: 2 });
		const fire = function () {
			state.player.heat = 99.9;
			movementStep(state, { ...idle, sprint: true, throttleTarget: 1 }, dt);
		};
		expect(state.coolantCharges).toBe(1);
		fire();
		expect(state.player.heat).toBeCloseTo(50 - index * 25);
		expect(state.player.overheated).toBe(false);
		expect(state.coolantCharges).toBe(0);
		fire();
		expect(state.player.overheated).toBe(true);
		const early = createMissionState(contract, { map, frame: 'warden', build });
		early.player.heat = 88;
		coolingStep(early, { ...idle, coolant: true }, dt);
		expect(early.coolantCharges).toBe(0);
		early.player.heat = 99.9;
		weaponsStep(early, { ...idle, fire: [true, false, false, false] }, dt);
		expect(early.player.overheated).toBe(true);
	}
});

test('ECM slows only acquisition on both sides, overlaps use the strongest field, and launched missiles keep guidance', function () {
	const state = createMissionState({ ...contract, duel: true, tier: 5 }, {
		map, frame: 'morrow', build: equipped('guidance', 'Advanced'),
		squadmates: [{ pilotId: 'glass', callsign: 'Glass', specialty: 'marksman', frameId: 'warden', integrity: 100, ...stockPackage('warden'), build: equipped('ecm', 'Improved') }],
	});
	const enemy = state.enemies[0], mate = state.squadmates[0];
	if (!enemy || !mate) throw new Error('Missing deployment');
	Object.assign(enemy, { x: state.player.x - GUIDED_TEST_RANGE, y: state.player.y, build: equipped('ecm') });
	const escort = { ...enemy, id: state.nextId++, y: enemy.y + 170, build: equipped('ecm', 'Advanced') };
	state.enemies.push(escort);
	mate.x = state.player.x; mate.y = state.player.y + 145;
	expect(ecmDelay(state, state.player, true)).toBe(1.5);
	mate.y += 10;
	expect(ecmDelay(state, state.player, true)).toBe(1);
	const input = { ...idle, aim: enemy, targetId: enemy.id };
	for (let tick = 0; tick < 90; tick++) weaponsStep(state, input, dt);
	expect(state.player.missileLock?.progress).toBeCloseTo(1 / 1.75);
	escort.y += 50;
	expect(ecmDelay(state, enemy, false)).toBe(1.25);
	for (let tick = 0; tick < 50; tick++) weaponsStep(state, input, dt);
	escort.y -= 50;
	weaponsStep(state, { ...input, fire: [true, false, false, false] }, dt);
	expect(state.player.missileLock?.progress).toBe(1);
	state.player.build = starterBuild();
	projectilesStep(state, dt);
	expect(state.shots[0]).toMatchObject({ target: enemy.id, tracking: 1.35 });
});

test('only the penetrating portion can degrade a module, immediately clamping excess rounds without refilling spent ammo', function () {
	const state = createState({ frame: 'warden-b', seed: 31 });
	const build = equipped('ammo', 'Advanced');
	Object.assign(state.player, { x: 460, y: 880, angle: 0, turret: 0, build });
	const capacity = reserveCapacity('machine-gun', build);
	state.loadout = loadedMounts(['machine-gun', 'machine-gun'], [capacity, 30], build);
	const hit = function (damage: number) {
		state.shots.push({ kind: 'enemy', x: 460, y: 915, elevation: 40, vx: 0, vy: -1200, damage, life: 1, target: undefined });
		projectilesStep(state, dt);
	};
	hit(20);
	expect(state.player.build).toBe(build);
	hit(13);
	expect(state.player.build?.equipment[0]?.condition).toBe('damaged');
	expect(state.loadout[0]?.rounds).toBe(reserveCapacity('machine-gun', state.player.build));
	expect(state.loadout[0]?.rounds).toBeLessThan(capacity);
	hit(10);
	expect(state.player.build?.equipment[0]?.condition).toBe('destroyed');
	expect(state.loadout[0]?.rounds).toBe(reserveCapacity('machine-gun'));
	expect(state.loadout[1]?.rounds).toBe(30);
	expect(build.equipment[0]?.condition).toBe('functional');
});

test('player and wing boost only when fitted, with reduced thrust after damage and normal travel after destruction', function () {
	const equippedBoost = equipped('boost');
	const damaged = damageEquipment(equippedBoost, 10, function () { return 0; });
	const destroyed = damageEquipment(damaged, 10, function () { return 0; });
	const travel = function (build: RigBuild) {
		const state = createMissionState(contract, { map, frame: 'kestrel', build,
			squadmates: [{ pilotId: 'glass', callsign: 'Glass', specialty: 'marksman', frameId: 'kestrel', integrity: 100, ...stockPackage('kestrel'), build }],
		});
		state.enemies = [];
		const mate = state.squadmates[0];
		if (!mate) throw new Error('Missing wing');
		mate.order = { kind: 'move', point: { x: 500, y: mate.y } };
		const x = mate.x;
		for (let tick = 0; tick < 35; tick++) {
			state.time += dt;
			movementStep(state, { ...idle, throttleTarget: 1, boost: tick === 10, boostHeading: Math.PI }, dt);
			squadmatesStep(state, dt);
		}
		return { player: map.drop.x - state.player.x, wing: x - mate.x };
	};
	const stock = travel(starterBuild()), ready = travel(equippedBoost), hit = travel(damaged);
	expect(boostProfile('kestrel', destroyed)).toBeUndefined();
	expect(travel(destroyed)).toEqual(stock);
	for (const side of ['player', 'wing'] as const) {
		expect(stock[side]).toBeGreaterThan(0);
		expect(hit[side]).toBeGreaterThan(stock[side]);
		expect(ready[side]).toBeGreaterThan(hit[side]);
	}
});

test('the seeded opposing build is the actual deployed and damaged salvage, even when its pilot withdraws', function () {
	const duel: Contract = { ...contract, tier: 8, duel: true };
	const state = createMissionState(duel, { map, frame: 'kestrel' });
	const enemy = state.enemies[0];
	if (!enemy?.build || !enemy.catalog || !enemy.loadout) throw new Error('Missing opponent');
	expect(salvageBuild(duel)).toEqual(enemy.build);
	expect(state.mission?.salvageBuild).toBe(enemy.build);
	const initial = enemy.build;
	enemy.loadout = [];
	for (let tick = 0; tick < 120; tick++) {
		state.time += dt;
		enemiesStep(state, dt);
	}
	expect(enemy.catalog.withdrawal).toBeDefined();
	state.shots.push({ kind: 'cannon', x: enemy.x, y: enemy.y + 35, elevation: 40, vx: 0, vy: -1200, damage: 10000, life: 1, target: undefined });
	projectilesStep(state, dt);
	expect(enemy.build).not.toEqual(initial);
	expect(state.mission?.salvageBuild).toBe(enemy.build);
	expect(enemy.build.tuning).toEqual(initial.tuning);
	expect(enemy.build.equipment.filter(function (item) { return item.condition === 'damaged'; })).toHaveLength(1);
});
