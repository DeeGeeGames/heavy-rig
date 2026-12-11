import { expect, test } from 'bun:test';
import ECSpresso from 'ecspresso';
import { createCampaign } from '../src/campaign';
import type { MissionMap } from '../src/campaign-types';
import { createCombatRuntime } from '../src/combat-runtime';
import { enemyRadius, enemyVolume } from '../src/combat-spatial';
import { terrainPointClear } from '../src/field-terrain';
import { containmentOffer } from '../src/infestation';
import { EXTRACTION_SECONDS, missionHostileCount, missionObjective, missionOpposition } from '../src/missions';
import { createMissionState, distance, enemiesStep } from '../src/simulation';
import { visibleTouchContacts } from '../src/touch-controls';

const hunt = function (strength: 1 | 2 | 3) {
	const job = containmentOffer({ ...createCampaign(42, 'career'), infestation: { sites: [{ planetId: 'meridian', strength }] } }, 'meridian');
	if (!job) throw new Error('Missing containment assignment');
	return job;
};
const arena = function (): MissionMap {
	const objective = { x: 1050, y: 500 };
	return { seed: 42, biome: 'badlands', width: 1800, height: 1200,
		drop: { x: 700, y: 500 }, objective, sites: [objective], extraction: { x: 200, y: 200 }, landmarks: [] };
};

test('an outbreak deploys increasingly large ground swarms and one marked matriarch in place of the military garrison', function () {
	let previous = 0;
	for (const strength of [1, 2, 3] as const) {
		const job = hunt(strength);
		const state = createMissionState(job);
		const map = state.mission?.map;
		if (!map?.terrain) throw new Error('Expected a generated field');
		const [target, ...rest] = state.enemies.filter(function (enemy) { return enemy.brood === 'matriarch'; });
		if (!target || rest.length) throw new Error('Expected one matriarch');
		expect(state.mission?.targetId).toBe(target.id);
		expect(missionObjective(state)).toContain('matriarch');
		expect(missionOpposition(job, map)).toContain('drones');
		expect(state.enemies).toHaveLength(missionHostileCount(job, map));
		expect(state.enemies.length).toBeGreaterThan(previous);
		previous = state.enemies.length;
		for (const enemy of state.enemies) {
			expect(enemy.brood).toBeDefined();
			expect(enemy.loadout).toHaveLength(0);
			expect(terrainPointClear(map.terrain, enemy, enemyRadius(enemy))).toBe(true);
		}
	}
});

test('a drone rounds cover before biting and cannot use the underlying vehicle attack at range', function () {
	const terrain = { obstacles: [{ kind: 'shed', x: 800, y: 500, width: 60, depth: 130, height: 120 }], roads: [] } as const;
	const state = createMissionState(hunt(1), { map: { ...arena(), terrain } });
	const drone = state.enemies.find(function (enemy) { return enemy.brood === 'drone'; });
	if (!drone) throw new Error('Missing drone');
	state.enemies = [drone];
	Object.assign(drone, { x: 900, y: 500, angle: Math.PI, cooldown: 0 });
	let crossedWall = false;
	for (let tick = 0; tick < 360 && state.player.hp === 100; tick++) {
		enemiesStep(state, 1 / 60);
		if (!terrainPointClear(terrain, drone, enemyRadius(drone))) crossedWall = true;
	}
	expect(crossedWall).toBe(false);
	expect(state.player.hp).toBeLessThan(100);
	expect(distance(drone, state.player)).toBeLessThan(70);
	expect(state.shots).toHaveLength(0);
});

test('the live combat world lets a rig dodge the marked acid shot and extract after killing only the matriarch', async function () {
	const map = arena();
	const initial = createMissionState(hunt(2), { map });
	const drone = initial.enemies.find(function (enemy) { return enemy.brood === 'drone'; });
	const queen = initial.enemies.find(function (enemy) { return enemy.brood === 'matriarch'; });
	if (!drone || !queen) throw new Error('Expected the matriarch and its pack');
	initial.enemies = [queen, { ...drone, x: 1700, y: 1000 }];
	const combat = createCombatRuntime();
	const world = ECSpresso.create().withPlugin(combat.plugin).withFixedTimestep(1 / 60).build();
	await world.initialize();
	const advance = function (seconds: number) { for (let i = 0; i < seconds * 60; i++) world.update(1 / 60); };
	try {
		const state = combat.attach(initial);
		combat.setEnabled(true);
		const boss = state.enemies.find(function (enemy) { return enemy.id === queen.id; });
		if (!boss) throw new Error('Expected the marked enemy');
		const contacts = visibleTouchContacts(state, function (point) { return point; }, map.width, map.height, []);
		expect(contacts.find(function (contact) { return contact.id === boss.id; })?.label).toBe('MATRIARCH');
		advance(1);
		expect(boss.spitting?.aim).toMatchObject(map.drop);
		state.player.y += 120;
		advance(1);
		expect(state.shots[0]?.acid).toBe(true);
		advance(1);
		expect(state.player.hp).toBe(100);
		advance(3);
		expect(state.player.hp).toBeLessThan(100);

		const body = enemyVolume(boss);
		state.shots.push({ ...body, x: body.x - 50, vx: 1200, vy: 0, life: 1, kind: 'cannon', target: undefined, damage: boss.maxHp + 1 });
		advance(.1);
		expect(state.mission?.stage).toBe('extract');
		expect(state.enemies).toHaveLength(1);
		expect(state.wrecks[0]?.brood?.kind).toBe('matriarch');
		expect(state.wrecks[0]?.vehicle).toBeUndefined();
		Object.assign(state.player, map.extraction);
		advance(EXTRACTION_SECONDS + .1);
		expect(state.outcome).toBe('won');
	} finally { await world.dispose(); }
});
