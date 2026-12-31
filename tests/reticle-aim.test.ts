import { expect, test } from 'bun:test';
import { OrthographicCamera } from 'three';
import { loadedMounts } from '../src/combat-resources';
import { enemyVolume } from '../src/combat-spatial';
import { createFireGroups, type GroupControls } from '../src/fire-groups';
import { stockPackage } from '../src/hardpoints';
import { targetElevation } from '../src/overlay';
import { alignCamera, reticleRay, toScreen } from '../src/projection-3d';
import { createSituationMission } from '../src/situation-sim';
import { groundHeight } from '../src/terrain-elevation';
import { artilleryAimStatus, coneTarget, createState, movementStep, mouseAim, playerFiringSolution, projectilesStep, reticleContact, weaponsStep, type Controls, type Point, type Unit } from '../src/simulation';

const dt = 1 / 60;
const width = 1280, height = 800;
const target = function (kind: 'scout' | 'helicopter' | 'vtol', x: number): Unit {
	return { id: 1, x, y: 600, kind, hp: 600, maxHp: 600, angle: 0, cooldown: Infinity, heavy: false };
};
const rayAt = function (screen: Point, camera: OrthographicCamera) {
	const ray = reticleRay(screen, camera, width, height);
	if (!ray) throw new Error('Missing reticle ray');
	return ray;
};

test('a Raid weak point under the reticle stays selectable past its taller installation', function () {
	const state = createSituationMission({ kind: 'raid', planetId: 'meridian', tier: 2, frame: 'kestrel', wing: [], timeOfDay: 'day' }, 302, 'standard');
	const camera = new OrthographicCamera();
	const terrain = state.mission?.map.terrain;
	const parts = state.mission?.raidWeakPoints ?? [];
	expect(parts).toHaveLength(4);
	for (const part of parts) {
		Object.assign(state.player, { x: part.x - 300, y: part.y - 300 });
		alignCamera(camera, width, height, state);
		const center = toScreen(part, camera, width, height, groundHeight(terrain, part) + targetElevation(part));
		const ray = reticleRay(center, camera, width, height, terrain);
		if (!ray) throw new Error('Missing reticle ray');
		expect(reticleContact(state, ray)?.id).toBe(part.id);
	}
});

test('an off-center reticle keeps its exact bearing and elevation on an aircraft at different zooms', function () {
	for (const zoom of [.32, 1, 2.5]) {
		const state = createState();
		const helicopter = target('helicopter', 1100);
		state.enemies = [helicopter];
		Object.assign(state.player, { x: 700, y: 600, angle: 0, turret: 0 });
		const camera = new OrthographicCamera();
		alignCamera(camera, width, height, state, zoom, helicopter);
		const center = toScreen(helicopter, camera, width, height, enemyVolume(helicopter).elevation);
		const screen = { x: center.x + 14 * zoom, y: center.y - 7 * zoom };
		const contact = reticleContact(state, rayAt(screen, camera));
		if (!contact) throw new Error('Missing aircraft under reticle');
		const { aim } = contact;
		const projected = toScreen(aim, camera, width, height, aim.elevation);
		expect(projected.x).toBeCloseTo(screen.x, 7);
		expect(projected.y).toBeCloseTo(screen.y, 7);
		const controls: Controls = { aim, targetId: contact.id, drive: 0, turn: 0, stop: false, fire: [true, false, false, false], coolant: false };
		for (let tick = 0; tick < 2; tick++) movementStep(state, controls, dt);
		expect(state.player.turret).toBeCloseTo(Math.atan2(aim.y - state.player.y, aim.x - state.player.x), 7);
		expect(Math.abs(state.player.turret)).toBeGreaterThan(.001);
		weaponsStep(state, controls, dt);
		const shot = state.shots[0];
		if (!shot || shot.elevation === undefined || shot.vElevation === undefined) throw new Error('Missing cannon round');
		const travel = (aim.x - shot.x) / shot.vx;
		expect(shot.y + shot.vy * travel).toBeCloseTo(aim.y, 6);
		expect(shot.elevation + shot.vElevation * travel).toBeCloseTo(aim.elevation, 6);
		projectilesStep(state, .3);
		expect(helicopter.hp).toBeLessThan(600);
	}
});

test('linked mortar fire and the HUD follow a reticle beyond minimum range even if the target center is too close', function () {
	const state = createState({ frame: 'harrow' });
	state.loadout = loadedMounts(stockPackage(state.frame).loadout);
	Object.assign(state.player, { x: 700, y: 600, angle: 0, turret: 0, brace: 1 });
	const scout = target('scout', 895);
	state.enemies = [scout];
	const camera = new OrthographicCamera();
	alignCamera(camera, width, height, state);
	const center = toScreen(scout, camera, width, height, enemyVolume(scout).elevation);
	const contact = reticleContact(state, rayAt({ x: center.x + 16, y: center.y }, camera));
	if (!contact) throw new Error('Missing scout under reticle');
	const { aim, id } = contact;
	expect(playerFiringSolution(state, id)[0]?.status).toBe('MIN');
	expect(artilleryAimStatus(state, aim)).toBe('BRACED / READY');
	expect(playerFiringSolution(state, id, aim)[0]?.status).toBe('READY');
	const groups = createFireGroups(state.frame, state.loadout);
	groups.toggle(0, 1);
	const input: GroupControls = { aim, targetId: id, drive: 0, turn: 0, stop: true, fire: [true, false, false, false], coolant: false };
	weaponsStep(state, groups.resolve(state, input, playerFiringSolution), dt);
	expect(state.strikes).toHaveLength(1);
});

test('mouse assist follows the cursor while linked fire waits for the torso', function () {
	const state = createState();
	Object.assign(state.player, { x: 700, y: 600, angle: 0, turret: .5 });
	const scout = target('scout', 1100);
	state.enemies = [scout];
	const camera = new OrthographicCamera();
	alignCamera(camera, width, height, state);
	const cursor = toScreen({ x: 950, y: 625 }, camera, width, height);
	const { aim, id } = mouseAim(state, rayAt(cursor, camera), function () { return true; });
	expect(id).toBe(scout.id);
	expect(aim.x).toBeCloseTo(950);
	expect(aim.y).toBeCloseTo(625);
	expect(playerFiringSolution(state, scout.id, aim)[0]?.status).toBe('TRACK');
	state.player.turret = Math.atan2(25, 250);
	expect(playerFiringSolution(state, scout.id, aim)[0]?.status).toBe('READY');
});

test('a stationary cursor assists a near miss, loses a contact outside the cone and must reacquire before guided fire', function () {
	const state = createState({ frame: 'morrow' });
	Object.assign(state.player, { x: 200, y: 600, angle: 0, turret: 0 });
	const scout = target('scout', 1400);
	state.enemies = [scout];
	const camera = new OrthographicCamera();
	alignCamera(camera, width, height, state, .32);
	const screen = toScreen(scout, camera, width, height, enemyVolume(scout).elevation);
	const ray = rayAt(screen, camera);
	const tick = function () {
		const { aim, id } = mouseAim(state, ray, function () { return true; });
		weaponsStep(state, {
			aim, ...(id === undefined ? {} : { targetId: id }),
			drive: 0, turn: 0, stop: false, fire: [true, false, false, false], coolant: false,
		}, dt);
	};
	for (let i = 0; i < 88; i++) tick();
	scout.y = state.player.y + 280;
	expect(reticleContact(state, ray)).toBeUndefined();
	tick();
	expect(state.player.missileLock?.progress).toBeCloseTo(89 / 90);
	// Still inside the torso cone, just outside the ground cursor's cone.
	const outsideCursor = state.player.y + 345;
	scout.y = outsideCursor;
	tick();
	expect(state.player.targetId).toBeUndefined();
	expect(state.player.missileLock).toBeUndefined();
	expect(state.shots).toHaveLength(0);
	expect(state.player.heat).toBe(0);
	scout.y = state.player.y;
	for (let i = 0; i < 89; i++) tick();
	expect(state.shots).toHaveLength(0);
	tick();
	expect(state.shots[0]?.target).toBe(scout.id);
	scout.y = outsideCursor;
	tick();
	expect(state.player.targetId).toBeUndefined();
	expect(state.shots[0]?.target).toBe(scout.id);
});

test('mouse and controller cones acquire the visible aircraft and fire at its true height', function () {
	for (const kind of ['helicopter', 'vtol'] as const) for (const controller of [false, true]) {
		const state = createState();
		const aircraft = target(kind, 1100);
		state.enemies = [aircraft];
		Object.assign(state.player, { x: 700, y: 600, angle: 0, turret: 0 });
		const camera = new OrthographicCamera();
		alignCamera(camera, width, height, state);
		const visible = function () { return true; };
		expect(coneTarget(state, visible)).toBeUndefined();
		const screen = toScreen(aircraft, camera, width, height, enemyVolume(aircraft).elevation);
		const ray = rayAt({ x: screen.x, y: screen.y - 45 }, camera);
		expect(reticleContact(state, ray)).toBeUndefined();
		const mouse = mouseAim(state, ray, visible);
		state.player.turret = Math.atan2(ray.end.y - state.player.y, ray.end.x - state.player.x);
		const aim: Controls['aim'] = controller ? { x: ray.end.x, y: ray.end.y, controller: true } : mouse.aim;
		const id = controller ? coneTarget(state, visible) : mouse.id;
		expect(id).toBe(aircraft.id);
		expect(playerFiringSolution(state, id, aim)[0]?.status).toBe('READY');
		weaponsStep(state, { aim, targetId: aircraft.id, drive: 0, turn: 0, stop: false, fire: [true, false, false, false], coolant: false }, dt);
		projectilesStep(state, .3);
		expect(aircraft.hp).toBeLessThan(aircraft.maxHp);
	}
});

test('an overhead projection cannot turn forward-only guns back through the chassis', function () {
	const state = createState();
	Object.assign(state.player, { x: 700, y: 600, angle: -Math.PI / 4, turret: -3 * Math.PI / 4 });
	const aircraft = target('helicopter', 775);
	aircraft.y = 675;
	state.enemies = [aircraft];
	expect(coneTarget(state, function () { return true; })).toBeUndefined();
	expect(playerFiringSolution(state, aircraft.id, { x: 638, y: 538, controller: true })[0]?.status).toBe('TRACK');
});
