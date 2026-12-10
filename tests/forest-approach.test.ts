import { expect, test } from 'bun:test';
import { InstancedMesh, Matrix4 } from 'three';
import { ENEMY_RADIUS, RIG_RADIUS } from '../src/combat-spatial';
import { terrainPathClear, terrainPointClear, terrainShotContact } from '../src/field-terrain';
import { createForestLife } from '../src/forest-life';
import { generateMissionField } from '../src/missions';
import { sceneryFlightBounds } from '../src/scenery-flight';
import { enemiesStep } from '../src/simulation';
import { createSituationMission, situationContract } from '../src/situation-sim';
import { groundHeight } from '../src/terrain-elevation';

test('new Elderholt cover stops rigs and shots, and the squad keeps its turning room on both field layouts', function () {
	for (const [kind, seed] of [['recovery', 1708], ['defend', 2487]] as const) {
		const job = situationContract({ kind, planetId: 'elderholt', tier: 1, frame: 'warden', wing: [] }, seed);
		const { forestApproach, ...oldJob } = job;
		const archived = generateMissionField(oldJob);
		const { map, garrison } = generateMissionField(job), terrain = map.terrain, old = archived.map.terrain;
		if (!terrain || !old) throw new Error('Missing Elderholt terrain');
		expect(forestApproach).toBe(true);
		expect(terrain.roads).toEqual(old.roads);
		expect(map.landmarks).toEqual(archived.map.landmarks);
		expect(old.obstacles).toEqual(terrain.obstacles.slice(0, old.obstacles.length));
		expect(garrison).toEqual(archived.garrison);
		expect(generateMissionField(job, map).garrison).toEqual(garrison);
		const groves = { obstacles: terrain.obstacles.slice(old.obstacles.length) };
		const trunk = groves.obstacles.find(function (o) { return o.kind === 'tree' && o.height >= 140; });
		const stump = groves.obstacles.find(function (o) { return o.kind === 'tree' && o.height <= 50 && o.width >= 40; });
		if (!trunk || !stump) throw new Error('Missing physical old growth or cutover stump');
		for (const tree of [trunk, stump]) {
			const edge = tree.width / 2 + RIG_RADIUS + 2;
			const from = { x: tree.x - edge, y: tree.y, elevation: groundHeight(terrain, tree) + tree.height / 2 };
			const to = { ...from, x: tree.x + edge };
			expect(terrainPathClear(terrain, from, to, RIG_RADIUS)).toBe(false);
			expect(terrainShotContact(terrain, from, to)?.obstacle).toBe(tree);
		}
		for (const road of terrain.roads) for (const [i, end] of road.entries()) {
			const start = road[i - 1];
			if (!start) continue;
			const heading = Math.atan2(end.y - start.y, end.x - start.x);
			for (const side of [-115, 0, 115]) {
				const dx = -Math.sin(heading) * side, dy = Math.cos(heading) * side;
				expect(terrainPathClear(groves, { x: start.x + dx, y: start.y + dy }, { x: end.x + dx, y: end.y + dy }, RIG_RADIUS)).toBe(true);
			}
		}
	}
});

test('ferns grow on drivable ground and the woodbirds flush once on a visible rig approach', function () {
	const job = situationContract({ kind: 'recovery', planetId: 'elderholt', tier: 1, frame: 'warden', wing: [] }, 1708);
	const { map } = generateMissionField(job), terrain = map.terrain, life = createForestLife(map);
	if (!terrain || !life) throw new Error('Missing forest on the dispatch road');
	try {
		const surface = life.staticArt.getObjectByName('elderholt-shoulder-ferns');
		if (!(surface instanceof InstancedMesh)) throw new Error('Missing passable fern bed');
		const transform = new Matrix4();
		const hasPassage = Array.from({ length: surface.count }, function (_, i) {
			surface.getMatrixAt(i, transform);
			return { x: transform.elements[12], y: transform.elements[14] };
		}).some(function (p) { return terrainPointClear(terrain, p, RIG_RADIUS); });
		expect(hasPassage).toBe(true);
		const seen = function () { return true; }, hidden = function () { return false; };
		life.update(0, map.drop, seen);
		const bird = life.liveArt.getObjectByName('elderholt-woodbird');
		if (!bird) throw new Error('Missing roost');
		const perched = bird.position.clone(), near = { x: perched.x, y: perched.z };
		life.update(60, near, hidden);
		expect(bird.visible).toBe(false);
		life.update(80, map.drop, seen);
		expect(bird.position.equals(perched)).toBe(true);
		life.update(81, near, seen);
		life.update(83, near, seen);
		const flying = bird.position.clone();
		expect(flying.y).toBeGreaterThan(perched.y + 25);
		life.update(83, near, seen);
		expect(bird.position.equals(flying)).toBe(true);
		life.update(84, near, hidden);
		expect(bird.visible).toBe(false);
		life.update(100, near, seen);
		expect(bird.visible).toBe(false);
	} finally { life.dispose(); }
});

test('a patrolling helicopter can pass a new roadside grove without flying through its crown', function () {
	const state = createSituationMission({ kind: 'recovery', planetId: 'elderholt', tier: 1, frame: 'warden', wing: [] }, 4, 'standard');
	const helicopter = state.enemies.find(function (enemy) { return enemy.kind === 'helicopter'; });
	const tree = state.mission?.map.terrain?.obstacles.find(function (o) {
		return o.kind === 'tree' && Math.hypot(o.x - 3597, o.y - 5740) < 20;
	});
	if (!helicopter || !tree) throw new Error('Missing the helicopter or the roadside tree on its approach');
	const canopy = sceneryFlightBounds(tree), crown = { obstacles: [canopy] };
	helicopter.x = tree.x - 230; helicopter.y = tree.y - tree.depth / 2 - 30;
	helicopter.engaged = true; state.enemies = [helicopter];
	const aim = Math.atan2(helicopter.id % 2 === 0 ? -.7 : .7, 1);
	let clear = true;
	for (let tick = 0; tick < 420; tick++) {
		// Keep the target at engagement range as the helicopter circles east.
		state.player.x = helicopter.x + 850 * Math.cos(aim); state.player.y = helicopter.y + 850 * Math.sin(aim);
		state.time += 1 / 60; enemiesStep(state, 1 / 60);
		clear &&= terrainPointClear(crown, helicopter, ENEMY_RADIUS);
	}
	expect(clear).toBe(true);
	expect(helicopter.x).toBeGreaterThan(tree.x + canopy.width / 2);
});
