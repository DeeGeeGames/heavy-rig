import { acquireMissileTarget, GUIDED_TEST_RANGE } from './missile-fixture';
import { expect, test } from 'bun:test';
import { Mesh, Raycaster, Scene, Vector3, type BufferGeometry, type Material } from 'three';
import { createMount } from '../src/arsenal';
import { pendingSearchWaypoints, updateBattlefieldIntel } from '../src/battlefield-intel';
import type { Contract } from '../src/campaign-types';
import { missionNavigation, missionNavigations, targetSolution } from '../src/overlay';
import { stockPackage } from '../src/hardpoints';
import { FACILITY_TARGET_ID, missionObjective } from '../src/missions';
import { createMissionState, createState, step } from '../src/simulation';
import { createWorldObjects } from '../src/world-3d';
import { visibleTouchContacts } from '../src/touch-controls';
import { createMissionEnvironment } from '../src/mission-environment';

const contract: Contract = { id: 'presentation-fixture', seed: 42, planetId: 'cinder', kind: 'demolition', employer: 'freeholds', opponent: 'combine', title: 'Test facility', briefing: 'Destroy the facility and extract.', reward: 100, favor: 8, hostility: 5, tier: 1, requiredReputation: -100 };

test('outdoor scenery meets the playable ground and covers the view past sides and corners without enlarging the terrain bake', function () {
	for (const planetId of ['cinder', 'borealis', 'elderholt', 'galeward', 'iolith'] as const) {
		const { mission } = createMissionState({ ...contract, planetId });
		if (!mission) throw new Error('Missing mission');
		const environment = createMissionEnvironment(mission);
		try {
			const { width, height, biome } = mission.map;
			const perimeter = environment.root.getObjectByName(`${biome}-perimeter`);
			if (!perimeter) throw new Error(`Missing ${biome} scenery`);
			environment.root.updateMatrixWorld(true);
			const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0));
			const heightOn = function (object: Mesh | typeof perimeter, x: number, z: number) {
				ray.ray.origin.set(x, 1000, z);
				return ray.intersectObject(object)[0]?.point.y;
			};
			const ground = environment.bakeSource.ground;
			const inset = .05, x = width * .39, z = height * .43;
			for (const [insideX, insideZ, outsideX, outsideZ] of [
				[x, inset, x, -inset], [width - inset, z, width + inset, z],
				[x, height - inset, x, height + inset], [inset, z, -inset, z],
			] as const) {
				const inside = heightOn(ground, insideX, insideZ), outside = heightOn(perimeter, outsideX, outsideZ);
				if (inside === undefined || outside === undefined) throw new Error(`Missing ground at ${biome} seam`);
				expect(Math.abs(inside - outside)).toBeLessThan(.1);
				expect(heightOn(perimeter, insideX, insideZ)).toBeUndefined();
			}
			for (const farX of [-2200, width + 2200]) for (const farZ of [-2200, height + 2200]) {
				expect(heightOn(perimeter, farX, farZ)).toBeDefined();
			}
			expect(environment.bakeSource.art.every(function (group) { return !group.getObjectById(perimeter.id); })).toBe(true);
		} finally {
			environment.dispose();
		}
	}
});

test('Priority Target navigation and touch targeting follow shared squad sight between searches', function () {
	const state = createMissionState({ ...contract, kind: 'assassination', fieldLayout: 'spread-sites' }, {
		squadmates: [{ pilotId: 'kite', callsign: 'Kite', specialty: 'skirmisher', frameId: 'kestrel', integrity: 100, ...stockPackage('kestrel') }],
	});
	const target = state.enemies.find(function (enemy) { return enemy.id === state.mission?.targetId; });
	const mate = state.squadmates[0];
	if (!target || !mate) throw new Error('Missing command vehicle encounter');
	state.enemies = [target];
	const waypoint = pendingSearchWaypoints(state).find(function (entry) { return entry.enemyIds.includes(target.id); });
	if (!waypoint) throw new Error('Missing search area');
	const targetsOnScreen = function () { return visibleTouchContacts(state, function () { return { x: 100, y: 100 }; }, 400, 400, []); };
	const { x, y } = target;
	target.x += 2750;
	expect(missionNavigation(state)).toMatchObject({ point: waypoint.point, search: true });
	expect(targetsOnScreen().some(function (entry) { return entry.id === target.id; })).toBe(false);
	Object.assign(state.player, waypoint.point);
	updateBattlefieldIntel(state);
	const corrected = missionNavigation(state);
	if (!corrected) throw new Error('Missing corrected search area');
	expect(corrected.search).toBe(true);
	expect(corrected.point).not.toEqual(waypoint.point);
	state.player.x = target.x; state.player.y = target.y;
	updateBattlefieldIntel(state);
	expect(missionNavigation(state)).toMatchObject({ point: target, label: 'PRIORITY' });
	state.player.x += 400;
	target.x = x; target.y = y;
	updateBattlefieldIntel(state);
	expect(missionNavigation(state)).toMatchObject({ point: corrected.point, search: true });
	expect(targetsOnScreen().some(function (entry) { return entry.id === target.id; })).toBe(false);
	Object.assign(state.player, corrected.point);
	updateBattlefieldIntel(state);
	const searched = missionNavigation(state);
	if (!searched) throw new Error('Missing new search area for the lost commander');
	expect(searched.search).toBe(true);
	expect(Math.hypot(searched.point.x - x, searched.point.y - y)).toBeLessThan(100);
	target.x -= 200;
	updateBattlefieldIntel(state);
	expect(missionNavigation(state)?.point).toEqual(searched.point);
	mate.x = x; mate.y = y;
	updateBattlefieldIntel(state);
	expect(missionNavigation(state)).toMatchObject({ point: target, label: 'PRIORITY' });
	expect(targetsOnScreen().find(function (entry) { return entry.id === target.id; })?.label).toBe('PRIORITY TARGET');
});

test('facility art retains the squad’s last observation until reacquired and releases replaced terrain once', function () {
	const scene = new Scene(); const world = createWorldObjects(scene);
	const state = createMissionState(contract, { squadmates: [{ pilotId: 'kite', callsign: 'Kite', specialty: 'skirmisher', frameId: 'kestrel', integrity: 100, ...stockPackage('kestrel') }] });
	const mission = state.mission, mate = state.squadmates[0];
	if (!mission?.structure || !mate) throw new Error('Missing demolition mission');
	try {
		mate.x = mission.structure.x; mate.y = mission.structure.y;
		world.update(state);
		const terrain = scene.getObjectByName('mission-terrain'); if (!terrain) throw new Error('Missing terrain');
		expect(scene.getObjectByName('legacy-terrain')?.visible).toBe(false);
		expect(scene.getObjectByName('relay')?.visible).toBe(false);
		expect(scene.getObjectByName('facility-intact')?.visible).toBe(true);
		expect(scene.getObjectByName('facility-rubble')?.visible).toBe(false);
		expect(missionObjective(state)).toContain('100% integrity');
		expect(scene.getObjectByName('extraction-zone')?.visible).toBe(false);
		const assets = new Set<BufferGeometry | Material>(); const disposed = new Map<BufferGeometry | Material, number>();
		terrain.traverse(function (object) {
			if (!(object instanceof Mesh)) return;
			assets.add(object.geometry);
			for (const surface of Array.isArray(object.material) ? object.material : [object.material]) assets.add(surface);
		});
		for (const asset of assets) asset.addEventListener('dispose', function () { disposed.set(asset, (disposed.get(asset) ?? 0) + 1); });
		state.player.x += 500;
		mate.x = state.player.x; mate.y = state.player.y;
		mission.structure.hp *= .5;
		expect(missionObjective(state)).toBe('Destroy the facility');
		mission.structure.hp = 0; mission.stage = 'extract';
		world.update(state);
		expect(scene.getObjectByName('facility-intact')?.visible).toBe(true);
		expect(scene.getObjectByName('facility-rubble')?.visible).toBe(false);
		mate.x = mission.structure.x; mate.y = mission.structure.y;
		world.update(state);
		expect(scene.getObjectByName('mission-terrain')).toBe(terrain);
		expect(scene.getObjectByName('facility-intact')?.visible).toBe(false);
		expect(scene.getObjectByName('facility-rubble')?.visible).toBe(true);
		expect(scene.getObjectByName('extraction-zone')?.visible).toBe(true);
		expect(disposed.size).toBe(0);
		const defense = createMissionState({ ...contract, seed: 57, kind: 'defend', planetId: 'borealis' });
		world.update(defense);
		expect(scene.getObjectByName('mission-terrain')).not.toBe(terrain);
		expect(terrain.parent).toBeNull();
		for (const asset of assets) expect(disposed.get(asset)).toBe(1);
		expect(scene.getObjectByName('relay')?.visible).toBe(true);
		expect(scene.getObjectByName('relay')?.position.x).toBe(defense.mission?.map.objective.x);
		expect(scene.getObjectByName('relay')?.position.z).toBe(defense.mission?.map.objective.y);
		world.update(createState());
		expect(scene.getObjectByName('mission-terrain')).toBeUndefined();
		expect(scene.getObjectByName('legacy-terrain')?.visible).toBe(true);
		world.dispose();
		for (const asset of assets) expect(disposed.get(asset)).toBe(1);
		expect(scene.children).toHaveLength(0);
	} finally { world.dispose(); }
});

test('the distant perimeter stays visible when the playable terrain is baked and releases its shared ground material once', function () {
	for (const planetId of ['brackwater', 'meridian'] as const) {
		const { mission } = createMissionState({ ...contract, planetId });
		if (!mission) throw new Error('Missing perimeter mission');
		const environment = createMissionEnvironment(mission);
		const { art, ground } = environment.bakeSource;
		let releases = 0;
		ground.material.addEventListener('dispose', function () { releases++; });
		try {
			for (const group of art) group.visible = false;
			let foundBank = false;
			environment.root.traverseVisible(function (node) {
				if (node instanceof Mesh && node.material === ground.material) foundBank = true;
			});
			expect(foundBank).toBe(true);
		} finally { environment.dispose(); }
		expect(releases).toBe(1);
	}
});

test('mission navigation follows the remaining objective and missile feedback accounts for a facility stealing the lock', function () {
	const state = createMissionState(contract, { frame: 'morrow' }); const mission = state.mission;
	if (!mission?.structure) throw new Error('Missing demolition mission');
	const facility = mission.structure;
	mission.map.terrain = { roads: [], obstacles: [] };
	const side = facility.x < mission.map.width / 2 ? 1 : -1;
	state.player.x = facility.x + side * GUIDED_TEST_RANGE; state.player.y = facility.y;
	const facing = side > 0 ? Math.PI : 0;
	state.player.angle = facing; state.player.turret = facing; state.loadout = [createMount('stream-missiles')];
	const enemy = { id: 999, x: facility.x - Math.sin(facing) * 80, y: facility.y + Math.cos(facing) * 80,
		hp: 100, maxHp: 100, angle: 0, cooldown: 1, heavy: false, kind: 'scout' as const };
	state.enemies = [enemy];
	const waypoint = missionNavigation(state);
	if (!waypoint) throw new Error('Missing waypoint');
	// The facility and enemy both sit within range. The aimed facility wins;
	// claiming guidance on the nearby mech would contradict combat targeting.
	expect(targetSolution(state, enemy, facility).guided).toBe(false);
	expect(targetSolution(state, enemy, enemy).guided).toBe(false);
	acquireMissileTarget(state, FACILITY_TARGET_ID);
	step(state, { drive: 0, stop: true, turn: 0, targetId: FACILITY_TARGET_ID, aim: facility, fire: [true, false, false, false], coolant: false }, 1 / 60);
	expect(state.shots.find(function (shot) { return shot.kind === 'missile'; })?.target).toBe(FACILITY_TARGET_ID);
	expect(waypoint.point).toBe(facility);
	mission.stage = 'extract';
	expect(missionNavigation(state)?.point).toBe(mission.map.extraction);
	const clearance = createMissionState({ ...contract, kind: 'clearance' });
	const near = { ...enemy, x: clearance.player.x + 100, y: clearance.player.y };
	const far = { ...enemy, id: 1000, x: clearance.player.x + 700, y: clearance.player.y };
	clearance.enemies = [far, near];
	expect(missionNavigation(clearance)?.point).toBe(near);
	clearance.enemies = [far];
	expect(missionNavigation(clearance)?.point).toBe(far);
});

test('raid and capture navigation show every unfinished site and switch to extraction', function () {
	const scene = new Scene(); const world = createWorldObjects(scene);
	try {
		const state = createMissionState({ ...contract, kind: 'raid' }); const mission = state.mission;
		const targets = mission?.raidTargets; if (!mission || !targets) throw new Error('Missing raid');
		expect(missionNavigations(state).map(function (entry) { return entry.point; })).toEqual(targets);
		for (const [index, target] of targets.entries()) {
			target.hp = 0; world.update(state);
			const model = scene.getObjectByName(`raid-site-${index + 1}`);
			expect(model?.visible).toBe(true);
			expect(model?.getObjectByName('facility-intact')?.visible).toBe(false);
			expect(model?.getObjectByName('facility-rubble')?.visible).toBe(true);
			expect(missionNavigations(state).map(function (entry) { return entry.point; })).toEqual(targets.slice(index + 1));
		}
		for (const kind of ['recovery', 'acquisition'] as const) {
			const capture = createMissionState({ ...contract, kind, fieldLayout: 'spread-sites' }); const runtime = capture.mission;
			if (!runtime?.captureSites) throw new Error('Missing capture sites');
			const sites = runtime.captureSites;
			expect(missionNavigations(capture).map(function (entry) { return entry.point; })).toEqual(sites);
			world.update(capture);
			for (const [index] of sites.entries()) expect(scene.getObjectByName(`capture-site-${index + 1}`)?.visible).toBe(true);
			for (const [index, site] of sites.entries()) {
				site.complete = true;
				expect(missionNavigations(capture).map(function (entry) { return entry.point; })).toEqual(sites.slice(index + 1));
			}
			runtime.stage = 'extract'; world.update(capture);
			expect(scene.getObjectByName('extraction-zone')?.visible).toBe(true);
			expect(missionNavigations(capture)).toMatchObject([{ point: runtime.map.extraction, label: 'EXTRACT' }]);
		}
	} finally { world.dispose(); }
});
