import { expect, test } from 'bun:test';
import { InstancedMesh, LineSegments, Mesh, OrthographicCamera, Scene, Vector3, type BufferGeometry, type Material, type Object3D } from 'three';
import { createMount } from '../src/arsenal';
import { dropRigPose, rigReleaseTime } from '../src/enemy-deployment';
import { getHardpoints } from '../src/hardpoints';
import { createGaits } from '../src/gait';
import { createMech } from '../src/mech-3d';
import { alignCamera, toScreen } from '../src/projection-3d';
import { PERIMETER_RIDGE_HEIGHT } from '../src/scenery-flight';
import { MIN_COMBAT_ZOOM } from '../src/shared/camera-zoom';
import { createState, deathsStep, projectilesStep, spawningStep, step, weaponsStep } from '../src/simulation';
import { createSituationMission } from '../src/situation-sim';
import { groundHeight } from '../src/terrain-elevation';
import { emplacementLaunch } from '../src/artillery-emplacement-rig';
import { createWorldObjects } from '../src/world-3d';
import { archivedDefense } from './defense-fixture';

test('world pools track live combat state and restart removes transient objects', function () {
	const scene = new Scene(); const presentation = createWorldObjects(scene); const state = createState();
	state.warnings.push({ x: 80, y: 90, kind: 'scout', life: 2 });
	state.strikes.push({ id: 2, x: 180, y: 200, life: 1.8, duration: 2.8, radius: 62, damage: 13 });
	state.shots.push({ x: 100, y: 120, vx: 200, vy: 100, life: 1, kind: 'cannon', target: undefined, damage: 38 });
	state.effects.push({ x: 100, y: 120, life: 0.4, size: 30, color: '#ff8866' });
	state.wrecks.push({ x: 60, y: 90, angle: 0.4, kind: 'striker' }, { x: 70, y: 290, angle: 1.2, kind: 'artillery' });
	state.enemies.push({ id: 3, x: 300, y: 320, angle: 0, hp: 125, maxHp: 125, cooldown: 0, heavy: true, kind: 'siege', attack: { phase: 'committed', remaining: 2, cycle: 1 } });
	state.player.heat = 80; state.beam = { x: 300, y: 400 };
	try {
		presentation.update(state);
		for (const name of ['inbound-warning', 'artillery-warning', 'projectile', 'impact-effect', 'wreck', 'artillery-emplacement-wreck', 'siege-defense']) expect(scene.getObjectByName(name)).toBeDefined();
		expect(scene.getObjectByName('laser')?.visible).toBe(true); expect(scene.getObjectByName('reactor-vent')?.visible).toBe(true);
		presentation.update(createState());
		for (const name of ['inbound-warning', 'artillery-warning', 'projectile', 'impact-effect', 'wreck', 'artillery-emplacement-wreck', 'siege-defense']) expect(scene.getObjectByName(name)).toBeUndefined();
		expect(scene.getObjectByName('laser')?.visible).toBe(false); expect(scene.getObjectByName('reactor-vent')?.visible).toBe(false);
		expect(scene.getObjectByName('relay')).toBeDefined();
		const floor = scene.getObjectByName('industrial-apron');
		expect(floor instanceof InstancedMesh && floor.count).toBe(150);
	} finally { presentation.dispose(); }
	expect(scene.children).toHaveLength(0);
});

test('mobile vehicle kills immediately leave combat, then crash or burn before becoming smoldering debris', function () {
	const scene = new Scene(), world = createWorldObjects(scene), state = createState();
	const kinds = ['helicopter', 'vtol', 'tank'] as const;
	for (const [index, kind] of kinds.entries()) state.enemies.push({
		id: state.nextId++, kind, x: 300, y: 200 + 140 * index, angle: Math.PI / 2,
		hullAngle: 0, hp: 0, maxHp: 100, cooldown: 0, heavy: kind === 'tank',
	});
	try {
		state.time = 3;
		deathsStep(state); deathsStep(state);
		expect(state.enemies).toHaveLength(0);
		expect(state.kills).toBe(3);
		world.update(state);
		const [helicopter, vtol, tank] = kinds.map(function (kind) { return scene.getObjectByName(`${kind}-wreck-vehicle`); });
		if (!helicopter || !vtol || !tank) throw new Error('Missing vehicle-specific wrecks');
		const effects = scene.getObjectByName('vehicle-wreck-effects');
		const fire = effects?.getObjectByName('weapon-glow'), smoke = effects?.getObjectByName('weapon-smoke');
		if (!(fire instanceof InstancedMesh) || !(smoke instanceof InstancedMesh)) throw new Error('Missing vehicle effects');
		expect(scene.getObjectByName('vehicle-wreckage-pile')).toBeUndefined();
		expect(helicopter.position.x).toBe(300); expect(helicopter.position.y).toBeGreaterThan(90);
		expect(vtol.position.x).toBe(300); expect(vtol.position.y).toBeGreaterThan(125);
		const anatomy = vtol.getObjectByName('anatomy');
		expect(vtol.getObjectByName('left-missile-pod')?.parent?.parent).toBe(anatomy);
		expect(vtol.getObjectByName('right-missile-pod')?.parent?.parent).toBe(anatomy);
		const tankSite = tank.position.clone(), height = helicopter.position.y;
		state.time += 1;
		world.update(state);
		expect(helicopter.position.y).toBeLessThan(height);
		expect(tank.position.equals(tankSite)).toBe(true);
		state.time += 1.1;
		world.update(state);
		expect(helicopter.position.x).toBeGreaterThan(300); expect(helicopter.position.y).toBeLessThan(50);
		expect(vtol.position.x).toBeGreaterThan(helicopter.position.x); expect(vtol.position.y).toBeLessThan(50);
		expect(fire.count).toBeGreaterThan(0);
		state.time += 3;
		world.update(state);
		for (const kind of kinds) expect(scene.getObjectByName(`${kind}-wreck-vehicle`)).toBeUndefined();
		const piles = scene.getObjectsByProperty('name', 'vehicle-wreckage-pile');
		expect(piles.map(function (pile) { return [pile.position.x, pile.position.z]; })).toEqual(state.wrecks.map(function (wreck) { return [wreck.x, wreck.y]; }));
		state.time += 20;
		world.update(state);
		expect(fire.count).toBe(0);
		expect(smoke.count).toBeGreaterThan(0);
		expect(scene.getObjectsByProperty('name', 'vehicle-wreckage-pile')).toEqual(piles);
		world.update(createState());
		expect(scene.getObjectByName('vehicle-wreckage-pile')).toBeUndefined();
		expect(smoke.count).toBe(0);
	} finally { world.dispose(); }
});

test('a fallen rig casts its widening shadow onto both sides of a ridge', function () {
	const state = createSituationMission({ kind: 'clearance', planetId: 'meridian', tier: 3, frame: 'warden', wing: [] }, 123, 'story');
	const terrain = state.mission?.map.terrain;
	const scene = new Scene(), world = createWorldObjects(scene);
	try {
		for (const width of [18, 34]) {
			const shape = { x: 2000, y: 1490, heading: 0.7, length: 64, width };
			world.update(state, { muzzles: [], exhaust: undefined, fallenShadows: [shape] });
			const shadow = scene.getObjectByName('fallen-rig-shadow');
			if (!(shadow instanceof Mesh)) throw new Error('Missing rig shadow');
			shadow.updateWorldMatrix(true, false);
			const vertices = shadow.geometry.getAttribute('position'), point = new Vector3();
			for (let i = 0; i < vertices.count; i++) {
				point.fromBufferAttribute(vertices, i).applyMatrix4(shadow.matrixWorld);
				const clearance = point.y - groundHeight(terrain, { x: point.x, y: point.z });
				expect(clearance).toBeGreaterThan(0);
				expect(clearance).toBeLessThan(1);
			}
		}
	} finally { world.dispose(); }
});

test('one transport unloads two rigs, stays for departure, and clears on mission replacement', function () {
	const state = createSituationMission({ kind: 'defend', planetId: 'meridian', tier: 3, frame: 'warden', wing: [] }, 123, 'story');
	const scene = new Scene(); const world = createWorldObjects(scene);
	const advanceTo = function (time: number) {
		const dt = time - state.time; state.time = time;
		spawningStep(state, dt); world.update(state);
	};
	try {
		const relay = state.mission?.map.objective;
		if (!relay) throw new Error('Expected a defense relay');
		Object.assign(state.player, relay);
		spawningStep(state, 1 / 60);
		state.spawnIn = 0;
		advanceTo(1 / 60);
		const [first, second] = state.warnings;
		if (!first?.drop || !second?.drop) throw new Error('Expected two inbound rigs');
		const [ship] = scene.getObjectsByProperty('name', 'hostile-dropship-vehicle');
		expect(scene.getObjectsByProperty('name', 'hostile-dropship-vehicle')).toHaveLength(1);
		const release = first.drop.flight.startedAt + rigReleaseTime(first.drop);
		advanceTo(release - 1);
		const match = function (point: { x: number; y: number; elevation: number }) {
			const position = new Vector3(point.x, point.elevation, point.y);
			return scene.getObjectByName('heavy-rig-world')?.children.find(function (child) {
				return child.position.distanceTo(position) < .001;
			});
		};
		const lead = match(dropRigPose(first.drop, state.time));
		const wing = match(dropRigPose(second.drop, state.time));
		if (!lead || !wing || lead === wing) throw new Error('Missing disembarking models');
		const wingPosition = wing.position.clone();
		world.update(state);
		expect(wing.position.equals(wingPosition)).toBe(true);
		advanceTo(release + .001);
		expect(lead.parent).toBeNull(); expect(wing.parent).not.toBeNull();
		expect(wing.position.equals(wingPosition)).toBe(false);
		advanceTo(second.drop.flight.startedAt + rigReleaseTime(second.drop) + .001);
		expect(wing.parent).toBeNull(); expect(scene.getObjectByName('hostile-dropship-vehicle')).toBe(ship);
		advanceTo(state.time + 2);
		expect(ship?.position.y).toBeGreaterThan(second.drop.flight.padHeight);
		world.update(createState());
		expect(scene.getObjectByName('hostile-dropship-vehicle')).toBeUndefined();
		expect(scene.getObjectByName('transport-ground-shadow')).toBeUndefined();
	} finally { world.dispose(); }
});

test('reinforcement flights cross opposite sides of Wide View above the perimeter ridges', function () {
	const width = 1280, height = 800;
	// These landings are visible from the pilot, with opposite approach bearings.
	const entrySides = new Set<'left' | 'right'>();
	for (const seed of [8, 593]) {
		const state = archivedDefense('meridian', 3, seed, 'story');
		const map = state.mission?.map;
		if (!map) throw new Error('Expected a defense map');
		const camera = new OrthographicCamera();
		alignCamera(camera, width, height, state, MIN_COMBAT_ZOOM);
		const scene = new Scene(), world = createWorldObjects(scene, function () { return camera.right - camera.left; });
		const onscreen: number[] = [];
		let lowestOutside = Infinity;
		try {
			state.spawnIn = 0;
			for (let tick = 1; tick <= 13 * 30; tick++) {
				state.time = tick / 30; spawningStep(state, 1 / 30); world.update(state);
				const ship = scene.getObjectByName('hostile-dropship-vehicle');
				if (!ship) break;
				const { x, y: elevation, z: y } = ship.position;
				if (Math.min(x, y, map.width - x, map.height - y) < 0) lowestOutside = Math.min(lowestOutside, elevation);
				const px = toScreen({ x, y }, camera, width, height, elevation);
				if (px.x >= 0 && px.x <= width && px.y >= 0 && px.y <= height) onscreen.push(px.x);
			}
			const first = onscreen[0], last = onscreen.at(-1);
			if (first === undefined || last === undefined) throw new Error('Transport stayed outside the view');
			expect(Math.min(first, last)).toBeLessThan(width * .1);
			expect(Math.max(first, last)).toBeGreaterThan(width * .9);
			entrySides.add(first < last ? 'left' : 'right');
			expect(Number.isFinite(lowestOutside)).toBe(true);
			expect(lowestOutside).toBeGreaterThan(PERIMETER_RIDGE_HEIGHT);
		} finally { world.dispose(); }
	}
	expect(entrySides.size).toBe(2);
});

test('transparent world effects retain depth tests without writing depth and disposal releases each shared asset once', function () {
	const scene = new Scene(); const presentation = createWorldObjects(scene); const state = createState();
	state.effects.push({ x: 100, y: 120, life: 0.4, size: 30, color: '#ff8866' });
	state.strikes.push({ id: 1, x: 180, y: 200, life: 1.8, duration: 2.8, radius: 62, damage: 13 });
	state.enemies.push({ id: 2, x: 300, y: 320, angle: 0, hp: 125, maxHp: 125, cooldown: 0, heavy: true, kind: 'siege' });
	presentation.update(state);
	const geometries = new Set<BufferGeometry>(); const materials = new Set<Material>(); const disposed = new Map<BufferGeometry | Material, number>();
	scene.traverse(function (object) {
		if (!(object instanceof Mesh) && !(object instanceof LineSegments)) return;
		geometries.add(object.geometry);
		for (const surface of Array.isArray(object.material) ? object.material : [object.material]) {
			materials.add(surface); expect(surface.depthTest).toBe(true);
			if (surface.transparent) expect(surface.depthWrite).toBe(false);
		}
	});
	for (const asset of [...geometries, ...materials]) asset.addEventListener('dispose', function () { disposed.set(asset, (disposed.get(asset) ?? 0) + 1); });
	presentation.dispose(); presentation.dispose();
	for (const asset of [...geometries, ...materials]) expect(disposed.get(asset)).toBe(1);
	presentation.update(state); expect(scene.children).toHaveLength(0);
});

test('vent drift advances with simulation time and stays fixed while paused', function () {
	const scene = new Scene(); const presentation = createWorldObjects(scene); const state = createState();
	state.player.heat = 80; state.time = 0.2;
	try {
		presentation.update(state);
		const vent = scene.getObjectByName('reactor-vent');
		const ventHeight = vent?.position.y;
		presentation.update(state);
		expect(vent?.position.y).toBe(ventHeight);
		state.time = 1.2; presentation.update(state);
		expect(vent?.position.y).not.toBe(ventHeight);
	} finally { presentation.dispose(); }
});

const meshChild = function (parent: Object3D | undefined, index: number): Mesh {
	const child = parent?.children[index];
	if (!(child instanceof Mesh)) throw new Error(`Missing effect mesh ${index}`);
	return child;
};
const projectiles = function (scene: Scene) {
	const values: Object3D[] = [];
	scene.traverse(function (object) { if (object.name === 'projectile') values.push(object); });
	return values;
};
const frameEffects = function (model: ReturnType<typeof createMech>, state: ReturnType<typeof createState>) {
	const offset = new Vector3(state.player.x, 0, state.player.y);
	return { muzzles: model.muzzles.map(function (point) { return point.clone().add(offset); }), exhaust: model.exhaust?.clone().add(offset) };
};

test('aircraft proximity never changes an unguided projectile simulation height', function () {
	const state = createState(); const scene = new Scene(); const world = createWorldObjects(scene);
	const aircraft = { id: 2, x: 850, y: 500, kind: 'helicopter' as const, hp: 220, maxHp: 220, angle: 0, cooldown: 100, heavy: false };
	const shot = { x: 760, y: 500, elevation: 68, vx: 500, vy: 0, vElevation: 0, life: 1, kind: 'cannon' as const, target: undefined, damage: 38 };
	state.shots = [shot]; state.enemies = [aircraft];
	try {
		world.update(state); expect(meshChild(projectiles(scene)[0], 1).position.y).toBe(68);
		aircraft.x = 765; aircraft.y = 500;
		world.update(state); expect(meshChild(projectiles(scene)[0], 1).position.y).toBe(68);
		state.enemies = [];
		world.update(state); expect(meshChild(projectiles(scene)[0], 1).position.y).toBe(68);
	} finally { world.dispose(); }
});
const segmentEnds = function (mesh: Mesh) {
	return [mesh.localToWorld(new Vector3(0, -0.5, 0)), mesh.localToWorld(new Vector3(0, 0.5, 0))] as const;
};

test('hostile artillery leaves along the barrel axis, crests and lands at a laterally scattered marker', function () {
	const state = createSituationMission({ kind: 'recovery', planetId: 'cinder', tier: 2, frame: 'warden', wing: [] }, 91, 'standard');
	const terrain = state.mission?.map.terrain;
	const gun = { x: 860, y: 740 };
	const { origin, direction: departure } = emplacementLaunch(gun, 0, groundHeight(terrain, gun));
	const barrel = new Vector3(departure.x, departure.elevation, departure.y);
	const strike = { id: 40, x: 1400, y: origin.y + 210, life: 2, duration: 2, radius: 62, damage: 6,
		emplacement: { origin, direction: departure, firedAt: state.time } };
	const launch = new Vector3(origin.x, origin.elevation, origin.y);
	const impact = new Vector3(strike.x, groundHeight(terrain, strike), strike.y);
	const scene = new Scene(); const world = createWorldObjects(scene); state.strikes = [strike];
	try {
		world.update(state);
		const shell = scene.getObjectByName('artillery-shell'); const trail = scene.getObjectByName('artillery-tracer');
		if (!shell || !(trail instanceof Mesh)) throw new Error('Missing artillery round');
		const position = function () { return shell.getWorldPosition(new Vector3()); };
		const direction = function () { return new Vector3(0, 1, 0).applyQuaternion(shell.quaternion); };
		expect(position().distanceTo(launch)).toBeLessThan(1e-6); expect(direction().distanceTo(barrel)).toBeLessThan(1e-6);
		expect(trail.visible).toBe(false);
		strike.life -= 1 / 60; world.update(state);
		expect(position().sub(launch).angleTo(barrel)).toBeLessThan(Math.PI / 90);
		strike.life = 1; world.update(state);
		const mid = position();
		expect(mid.x).toBeGreaterThan(launch.x); expect(mid.x).toBeLessThan(impact.x);
		expect(mid.z).toBeGreaterThan(launch.z); expect(mid.z).toBeLessThan(impact.z);
		expect(mid.y).toBeGreaterThan(Math.max(launch.y, impact.y));
		expect(trail.visible).toBe(true); expect(segmentEnds(trail)[1].distanceTo(mid)).toBeLessThan(1e-6);
		world.update(state); expect(position().equals(mid)).toBe(true);
		strike.life = 0; world.update(state);
		expect(position().distanceTo(impact)).toBeLessThan(1e-6); expect(direction().y).toBeLessThan(0);
		state.strikes = []; world.update(state);
		expect(scene.getObjectByName('artillery-shell')).toBeUndefined(); expect(scene.getObjectByName('artillery-tracer')).toBeUndefined();
	} finally { world.dispose(); }
});

test('all frames launch from posed weapon faces even before ECS updates a stale root transform', function () {
	for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
		const scene = new Scene(); const world = createWorldObjects(scene); const state = createState({ frame });
		const model = createMech(undefined, false, frame);
		state.player.angle = 0; state.player.turret = Math.PI / 2;
		const gait = createGaits(state).player;
		const feedback = { recoil: 0.7, hit: 0, heat: 0, time: 0 };
		try {
			model.pose(gait, state.player.turret, feedback);
			const faces: Vector3[] = [];
			model.root.traverse(function (part) { if (part.name === 'weapon-muzzle') faces.push(part.localToWorld(new Vector3())); });
			expect(faces.length).toBeGreaterThan(0);
			// renderer3D synchronizes the root after posing. Anchors must stay
			// local even when its previous world transform is translated/scaled.
			model.root.position.set(-700, 11, 2300); model.root.scale.setScalar(1.7);
			model.pose(gait, state.player.turret, feedback);
			const effects = frameEffects(model, state);
			for (const anchor of model.muzzles) {
				expect(faces.some(function (face) { return anchor.distanceTo(face) < 0.000001; })).toBe(true);
				state.shots.push({ x: state.player.x + anchor.x, y: state.player.y + anchor.z, elevation: anchor.y, vx: 0, vy: 300, vElevation: 0, age: 0, life: 2, kind: frame === 'longbow' ? 'ppc' : 'rocket', target: undefined, damage: 1 });
			}
			world.update(state, effects);
			for (const [index, projectile] of projectiles(scene).entries()) {
				const muzzle = effects.muzzles[index]; if (!muzzle) throw new Error('Missing launch socket');
				expect(meshChild(projectile, 1).position.distanceTo(muzzle)).toBeLessThan(0.000001);
				expect(meshChild(projectile, 0).visible).toBe(false);
			}
		} finally { model.dispose(); world.dispose(); }
	}
});

test('projectile heads and tracers follow the same straight 3D trajectory through movement and pause', function () {
	const scene = new Scene(); const world = createWorldObjects(scene); const state = createState({ frame: 'longbow' });
	const launch = new Vector3(950, 95, 760);
	const shot = { x: launch.x, y: launch.z, elevation: launch.y, vx: 300, vy: 50, vElevation: -40, age: 0, life: 2, kind: 'ppc' as const, target: undefined, damage: 1 };
	state.shots.push(shot);
	const muzzle = launch.clone(); const effects = { muzzles: [muzzle], exhaust: undefined };
	try {
		world.update(state, effects);
		const projectile = projectiles(scene)[0]; const head = meshChild(projectile, 1); const trail = meshChild(projectile, 0);
		expect(head.position.distanceTo(launch)).toBeLessThan(0.000001); expect(trail.visible).toBe(false);
		muzzle.set(-500, 400, -800); state.player.x += 350; state.player.y -= 240; state.player.turret = Math.PI;
		for (const age of [0.04, 0.08, 0.5]) {
			shot.age = age; shot.x = launch.x + shot.vx * age; shot.y = launch.z + shot.vy * age; shot.elevation = launch.y + shot.vElevation * age;
			state.time = age; world.update(state, effects); scene.updateMatrixWorld(true);
			const expected = launch.clone().addScaledVector(new Vector3(shot.vx, shot.vElevation, shot.vy), age);
			expect(head.position.distanceTo(expected)).toBeLessThan(0.000001);
			const [tail, tip] = segmentEnds(trail);
			expect(tip.distanceTo(expected)).toBeLessThan(0.000001);
			const tailAge = Math.max(0, age - 0.28);
			expect(tail.distanceTo(launch.clone().addScaledVector(new Vector3(shot.vx, shot.vElevation, shot.vy), tailAge))).toBeLessThan(0.000001);
			const direction = new Vector3(1, 0, 0).applyQuaternion(head.quaternion);
			expect(direction.distanceTo(new Vector3(shot.vx, shot.vElevation, shot.vy).normalize())).toBeLessThan(0.000001);
			const pausedHead = head.position.clone(); const pausedTrail = trail.matrix.clone();
			for (let i = 0; i < 4; i++) world.update(state, effects);
			expect(head.position.equals(pausedHead)).toBe(true); trail.updateMatrix(); expect(trail.matrix.equals(pausedTrail)).toBe(true);
		}
	} finally { world.dispose(); }
});

test('expired particle bolts leave a frozen wake that fades, clears on restart, and releases its material', function () {
	const scene = new Scene(); const world = createWorldObjects(scene); const state = createState({ frame: 'longbow' });
	const shot = { x: 800, y: 600, elevation: 40, vx: 2200, vy: 0, vElevation: -400, age: 0.09, life: 0.04, kind: 'ppc' as const, target: undefined, damage: 1 };
	state.shots.push(shot); state.time = 0.09;
	try {
		world.update(state);
		projectilesStep(state, 0.2); state.time += 0.2;
		expect(state.shots).toHaveLength(0); world.update(state); scene.updateMatrixWorld(true);
		const wake = scene.getObjectByName('particle-wake'); if (!(wake instanceof Mesh)) throw new Error('Missing particle afterglow');
		let released = 0;
		if (Array.isArray(wake.material)) throw new Error('Unexpected wake material array');
		wake.material.addEventListener('dispose', function () { released++; });
		const [tail, tip] = segmentEnds(wake);
		expect(tip.distanceTo(new Vector3(shot.x, shot.elevation, shot.y))).toBeLessThan(0.000001);
		expect(tail.x).toBeGreaterThanOrEqual(800 - 2200 * 0.09 - 0.000001);
		const pausedMatrix = wake.matrix.clone();
		for (let i = 0; i < 3; i++) world.update(state);
		wake.updateMatrix(); expect(wake.matrix.equals(pausedMatrix)).toBe(true); expect(released).toBe(0);
		state.time += 0.13; world.update(state);
		expect(scene.getObjectByName('particle-wake')).toBeUndefined(); expect(released).toBe(1);
		for (const reset of [function () { state.time = 0; world.update(state); }, function () { world.update(createState()); }]) {
			state.shots = [{ ...shot, life: 0.04 }]; world.update(state); state.shots = []; state.time += 1 / 60; world.update(state);
			expect(scene.getObjectByName('particle-wake')).toBeDefined(); reset();
			expect(scene.getObjectByName('particle-wake')).toBeUndefined();
		}
	} finally { world.dispose(); }
});

test('lasers retain simulation endpoints while heat exhaust follows live posed hardware', function () {
	for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
		const scene = new Scene(); const world = createWorldObjects(scene); const state = createState({ frame });
		const model = createMech(undefined, false, frame);
		state.player.heat = 90; state.beam = { x: 1250, y: 500 };
		try {
			for (const heading of [0, Math.PI / 2, Math.PI]) {
				state.player.x += 20; state.player.y -= 10; state.player.turret = heading;
				model.pose(createGaits(state).player, heading, { recoil: 0.5, heat: 90, hit: 0, time: state.time });
				const effects = frameEffects(model, state); const muzzle = effects.muzzles[0];
				if (!muzzle || !effects.exhaust) throw new Error('Missing frame effects anchors');
				const originPoint = muzzle.clone();
				state.beams = [{ slot: 0, x: 1250, y: 500, elevation: 147, origin: { x: muzzle.x, y: muzzle.z, elevation: muzzle.y } }];
				muzzle.set(-400, 600, -800);
				world.update(state, effects); scene.updateMatrixWorld(true);
				const laser = scene.getObjectByName('laser'); const [origin, impact] = segmentEnds(meshChild(laser, 0));
				expect(origin.distanceTo(originPoint)).toBeLessThan(0.000001);
				expect(impact.distanceTo(new Vector3(1250, 147, 500))).toBeLessThan(0.000001);
				const exhaust = scene.getObjectByName('reactor-vent'); if (!exhaust) throw new Error('Missing vent effect');
				expect(exhaust.position.x).toBe(effects.exhaust.x); expect(exhaust.position.z).toBe(effects.exhaust.z);
				expect(exhaust.position.y).toBeCloseTo(effects.exhaust.y + state.time * 25 % 24, 6);
				state.time += 0.2; world.update(state, effects);
				expect(exhaust.position.x).toBe(effects.exhaust.x); expect(exhaust.position.z).toBe(effects.exhaust.z);
				expect(exhaust.position.y).toBeCloseTo(effects.exhaust.y + state.time * 25 % 24, 6);
			}
		} finally { model.dispose(); world.dispose(); }
	}
});

test('hostile rounds ignore every redesigned player frame muzzle anchor', function () {
	for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
		const scene = new Scene(); const world = createWorldObjects(scene); const state = createState({ frame });
		const model = createMech(undefined, false, frame);
		const enemy = { x: 1000, y: 780, vx: 300, vy: 0, life: 1, kind: 'enemy' as const, target: undefined, damage: 1 };
		state.shots.push(enemy);
		try {
			model.pose(createGaits(state).player, Math.PI / 2);
			expect(model.muzzles.length).toBeGreaterThan(0);
			world.update(state, frameEffects(model, state)); scene.updateMatrixWorld(true);
			const projectile = projectiles(scene)[0];
			expect(meshChild(projectile, 1).position.toArray()).toEqual([enemy.x, 42, enemy.y]);
			for (const point of segmentEnds(meshChild(projectile, 0))) expect(point.y).toBeCloseTo(42, 6);
		} finally { model.dispose(); world.dispose(); }
	}
});

test('real weapon flashes anchor once to redesigned hardware without lifting coolant or impact effects', function () {
	for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
		const scene = new Scene(); const world = createWorldObjects(scene); const state = createState({ frame });
		const model = createMech(undefined, false, frame);
		state.player.heat = 40; state.player.hp = 70;
		state.shots.push({ x: state.player.x, y: state.player.y, vx: 0, vy: 0, life: 1, kind: 'enemy', target: undefined, damage: 1 });
		try {
			step(state, { drive: 0, stop: false, turn: 0, aim: { x: state.player.x, y: 200 }, fire: [true, false, false, false], coolant: true }, 1 / 60);
			expect(state.events).toContain('coolant'); expect(state.events).toContain('impact');
			expect(state.effects).toHaveLength(state.stats.shotsFired + 2);
			expect(state.effects.filter(function (effect) { return effect.source === 'muzzle'; })).toHaveLength(state.stats.shotsFired);
			model.pose(createGaits(state).player, state.player.turret);
			const anchors = frameEffects(model, state);
			world.update(state, anchors);
			const rendered: Object3D[] = [];
			scene.traverse(function (object) { if (object.name === 'impact-effect') rendered.push(object); });
			expect(rendered).toHaveLength(state.effects.length);
			for (const [index, effect] of state.effects.entries()) {
				const visual = rendered[index]; if (!visual) throw new Error('Missing simulated effect');
				const expected = new Vector3(effect.x, effect.elevation ?? 36, effect.y);
				if (!expected) throw new Error('Missing frame muzzle');
				expect(visual.position.distanceTo(expected)).toBeLessThan(0.000001);
			}
			const origins = rendered.map(function (effect) { return effect.position.clone(); });
			// A burst stays at the firing position while the player moves or
			// aims elsewhere; rendering a paused frame must not relocate it.
			anchors.muzzles[0]?.set(-500, 400, -800);
			state.player.x += 200; state.player.y += 100; state.player.turret += Math.PI;
			model.pose(createGaits(state).player, state.player.turret);
			world.update(state, frameEffects(model, state));
			for (const [index, visual] of rendered.entries()) {
				const origin = origins[index]; if (!origin) throw new Error('Missing original effect position');
				expect(visual.position.distanceTo(origin)).toBeLessThan(0.000001);
			}
		} finally { model.dispose(); world.dispose(); }
	}
});

// Exercise real firing with sparse loadouts: rendering order and earlier volleys
// must never choose the side or family of the next shot's hardware.
test('isolated and clustered fire stays on its equipped hardpoint across every player frame', function () {
	for (const frame of ['warden', 'kestrel', 'maul', 'longbow', 'morrow'] as const) {
		for (const [slot, hardpoint] of getHardpoints(frame).entries()) {
			const state = createState({ frame }); const scene = new Scene();
			const world = createWorldObjects(scene); const model = createMech(undefined, false, frame);
			const weapon = hardpoint.family === 'energy' ? 'ppc' : hardpoint.family === 'launcher' ? 'cluster-rockets' : 'machine-gun';
			state.loadout = [{ ...createMount(weapon), slot }]; state.player.turret = 0;
			try {
				model.pose(createGaits(state).player, 0);
				const anchors = frameEffects(model, state); const muzzle = anchors.muzzles[slot];
				if (!muzzle) throw new Error(`Missing ${frame} slot ${slot}`);
				expect(muzzle.z - state.player.y < 0).toBe(hardpoint.id.startsWith('left'));
				if (frame === 'warden') expect(muzzle.y > (anchors.muzzles[0]?.y ?? 0)).toBe(slot >= 2);
				for (let volley = 0; volley < 3; volley++) {
					for (const mount of state.loadout) mount.cooldown = 0;
					weaponsStep(state, { drive: 0, stop: false, turn: 0, aim: { x: 1500, y: 780 }, fire: [slot === 0, slot === 1, slot === 2, slot === 3], coolant: false }, 1 / 60);
					world.update(state, anchors);
					for (const shot of state.shots) expect(shot.slot).toBe(slot);
					for (const [index, projectile] of projectiles(scene).entries()) {
						const shot = state.shots[index]; if (!shot) throw new Error('Missing simulated round');
						expect(meshChild(projectile, 1).position.distanceTo(new Vector3(shot.x, shot.elevation ?? 42, shot.y))).toBeLessThan(0.000001);
					}
					const effects: Object3D[] = []; scene.traverse(function (object) { if (object.name === 'impact-effect') effects.push(object); });
					for (const [index, effect] of state.effects.entries()) expect(effects[index]?.position.distanceTo(new Vector3(effect.x, effect.elevation ?? 36, effect.y))).toBeLessThan(0.000001);
				}
			} finally { model.dispose(); world.dispose(); }
		}
	}
});

test('enemy fire uses the owning enemy slot and freezes the airborne origin', function () {
	const state = createState(); const scene = new Scene(); const world = createWorldObjects(scene);
	const enemy = { id: 7, x: 500, y: 500, angle: 0, hp: 100, maxHp: 100, cooldown: 0, heavy: false, kind: 'striker' as const };
	state.enemies.push(enemy);
	const shot = { owner: 7, slot: 3, x: 503, y: 534, elevation: 100, vx: 230, vy: 0, life: 2, kind: 'enemy' as const, target: undefined, damage: 1 };
	state.shots.push(shot);
	const muzzle = new Vector3(503, 100, 534);
	const anchors = { muzzles: [new Vector3(-100, -100, -100)], exhaust: undefined, enemies: new Map([[7, [new Vector3(), new Vector3(), new Vector3(), muzzle]]]) };
	try {
		world.update(state, anchors);
		const head = meshChild(projectiles(scene)[0], 1);
		expect(head.position.distanceTo(muzzle)).toBeLessThan(0.000001);
		const origin = head.position.clone(); muzzle.set(900, 200, 900); enemy.x += 100;
		world.update(state, anchors);
		expect(head.position.distanceTo(origin)).toBeLessThan(0.000001);
		state.enemies = []; anchors.enemies.clear();
		world.update(state, anchors);
		expect(head.position.distanceTo(origin)).toBeLessThan(0.000001);
	} finally { world.dispose(); }
});

test('rocket volleys launch from pod tubes and retain parallel paths after turret movement', function () {
	const state = createState({ frame: 'maul' }); const scene = new Scene();
	const world = createWorldObjects(scene); const model = createMech(undefined, false, 'maul');
	state.player.turret = 0; state.loadout = [{ ...createMount('cluster-rockets'), slot: 0 }];
	try {
		model.pose(createGaits(state).player, 0);
		const offset = new Vector3(state.player.x, 0, state.player.y);
		const rocketMuzzles = model.rocketMuzzles.map(function (tubes) { return tubes.map(function (tube) { return tube.clone().add(offset); }); });
		const tubes = rocketMuzzles[0]; if (!tubes?.length) throw new Error('Missing pod tubes');
		weaponsStep(state, { drive: 0, stop: false, turn: 0, aim: { x: 1500, y: 780 }, fire: [true, false, false, false], coolant: false }, 1 / 60);
		for (let tick = 0; tick < 24; tick++) weaponsStep(state, { drive: 0, stop: false, turn: 0, aim: { x: 1500, y: 780 }, fire: [false, false, false, false], coolant: false }, 1 / 60);
		expect(state.shots).toHaveLength(2);
		for (const shot of state.shots) { expect(shot.vx).toBe(1880); expect(shot.vy).toBe(0); }
		world.update(state, frameEffects(model, state));
		const starts = projectiles(scene).map(function (projectile) { return meshChild(projectile, 1).position.clone(); });
		for (const start of starts) expect(tubes.some(function (tube) { return tube.distanceTo(start) < 0.000001; })).toBe(true);
		for (const shot of state.shots) shot.x += 200;
		state.player.turret = 1; model.pose(createGaits(state).player, 1);
		world.update(state, frameEffects(model, state));
		for (const [index, projectile] of projectiles(scene).entries()) {
			const start = starts[index]; if (!start) throw new Error('Missing launch');
			expect(meshChild(projectile, 1).position.distanceTo(start.clone().add(new Vector3(200, 0, 0)))).toBeLessThan(0.000001);
		}
	} finally { model.dispose(); world.dispose(); }
});
