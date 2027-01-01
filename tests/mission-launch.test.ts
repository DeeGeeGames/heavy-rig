import { expect, test } from 'bun:test';
import { Box3, Matrix4, Mesh, Scene, Vector3 } from 'three';
import { createBiomeScenery } from '../src/biome-scenery';
import { terrainPathClear } from '../src/field-terrain';
import { groundHeight } from '../src/terrain-elevation';
import { RIG_RADIUS } from '../src/combat-spatial';
import { POD_HULL, shuttleBeamScale } from '../src/launch-berths';
import { launchFootprint } from '../src/launch-footprint';
import { createFleetLanding, planInsertion, createSurfaceLanding, createSurfacePickup, PICKUP_BOARD_AT, PICKUP_DURATION, PICKUP_LIFT_AT, planLaunchLanding } from '../src/launch-surface';
import { descentStart, descentEnd, LAUNCH_DURATION, LAUNCH_TIMING, launchCues, launchFade, launchSceneTime } from '../src/launch-timing';
import { createCompanyTransport, DROPSHIP_DECK, DROPSHIP_WIDTH } from '../src/launch-ships';
import { combatTargets, type Point } from '../src/simulation';
import { createSituationMission } from '../src/situation-sim';

const { touchdown, lift } = LAUNCH_TIMING;

test('the ship keeps moving through the camera cut and stays in sync with sound effects throughout the 17-second launch', function () {
	const extra = LAUNCH_DURATION - LAUNCH_TIMING.end;
	expect(LAUNCH_DURATION).toBe(17);
	expect(Object.fromEntries(launchCues.map(function (cue) { return [cue.kind, cue.at]; })))
		.toEqual({ latch: 2, release: 4, land: 10.5, lift: 14.5 });
	expect(launchSceneTime(descentStart)).toBe(descentStart);
	let previous = descentStart;
	for (let frame = 1; descentStart + frame / 60 < descentEnd + extra; frame++) {
		const scene = launchSceneTime(descentStart + frame / 60);
		expect(scene).toBeGreaterThan(previous);
		previous = scene;
	}
	expect(launchSceneTime(descentEnd + extra)).toBeCloseTo(descentEnd);
	const effects = Object.fromEntries(launchCues.map(function (cue) { return [cue.kind, launchSceneTime(cue.at)] as const; }));
	expect(effects).toMatchObject({ release: LAUNCH_TIMING.release, land: touchdown + .5, lift });
	expect(launchSceneTime(LAUNCH_DURATION)).toBe(LAUNCH_TIMING.end);
});

test('the fade covers both sides of the camera switch and clears for the landing', function () {
	const { approach } = LAUNCH_TIMING;
	expect(launchFade(descentStart)).toBe(0);
	expect(launchFade(approach - 1 / 30)).toBe(1);
	expect(launchFade(approach)).toBe(1);
	expect(launchFade(approach + 1 / 30)).toBe(1);
	expect(launchFade(descentEnd)).toBe(0);
});

test('skipping mid-ramp and completing the landing both hand off the original deployed formation', function () {
	const state = createSituationMission({
		kind: 'recovery', planetId: 'cinder', tier: 1, frame: 'warden',
		wing: [{ pilotId: 'flint', frame: 'maul' }, { pilotId: 'kite', frame: 'kestrel' }, { pilotId: 'glass', frame: 'warden-c' }],
	}, 283191706, 'story');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing deployment map');
	const original = structuredClone(state);
	const actors = [state.player, ...state.squadmates];
	const scene = new Scene();
	for (const skip of [true, false]) {
		const landing = createSurfaceLanding(scene, state, map);
		try {
			const unloading = landing.update(touchdown + 2, 900, 600);
			expect(unloading.poses.some(function (pose) { return pose.elevation > 0; })).toBe(true);
			if (!skip) {
				const handoff = landing.update(LAUNCH_TIMING.end, 900, 600);
				expect(handoff.zoom).toBe(1);
				expect(handoff.poses.length).toBe(actors.length);
				handoff.poses.forEach(function (pose, index) {
					const actor = actors[index];
					if (!actor) throw new Error('Unexpected rig on the landing field');
					expect(pose.elevation).toBeCloseTo(0);
					expect(pose.position.x).toBeCloseTo(actor.x);
					expect(pose.position.y).toBeCloseTo(actor.y);
				});
			}
		} finally { landing.dispose(); }
		expect(state).toEqual(original);
		expect(scene.children).toHaveLength(0);
	}
});

test('the visible dropship flies into touchdown and unloading gait follows travel on consecutive ticks', function () {
	const state = createSituationMission({ kind: 'recovery', planetId: 'cinder', tier: 1, frame: 'warden', wing: [] }, 283191706, 'story');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing deployment map');
	const scene = new Scene(), plan = planLaunchLanding(state, map), landing = createSurfaceLanding(scene, state, map, plan);
	try {
		const ship = scene.getObjectByName('company-dropship-vehicle');
		if (!ship) throw new Error('Missing landing ship');
		landing.update(LAUNCH_TIMING.approach, 900, 600);
		expect(ship.visible).toBe(true);
		const initialHeight = ship.position.y;
		const landingSite = plan.site.at(0, 0);
		const distanceToSite = function () { return Math.hypot(ship.position.x - landingSite.x, ship.position.z - landingSite.y); };
		const initialDistance = distanceToSite();
		landing.update(LAUNCH_TIMING.approach + 1 / 60, 900, 600);
		expect(distanceToSite()).toBeLessThan(initialDistance);
		landing.update(touchdown - 1 / 60, 900, 600);
		const arriving = ship.position.clone();
		landing.update(touchdown, 900, 600);
		expect(distanceToSite()).toBeCloseTo(0);
		expect(ship.position.distanceTo(arriving)).toBeLessThan(1);
		expect(ship.position.y).toBeLessThan(initialHeight);

		landing.update(touchdown + .25, 900, 600);
		const height = ship.position.y;
		landing.update(touchdown + .25 + 1 / 60, 900, 600);
		expect(ship.position.y).toBeLessThan(height);

		const first = landing.update(touchdown + 2.25, 900, 600);
		const next = landing.update(touchdown + 2.25 + 1 / 60, 900, 600);
		const [a] = first.poses, [b] = next.poses;
		if (!a || !b) throw new Error('Missing disembarking rig');
		expect(plan.site.aftAt(b.position)).toBeGreaterThan(plan.site.aftAt(a.position));
		expect(b.elevation).toBeLessThan(a.elevation);
		expect(next.focus).not.toEqual(first.focus);
		expect(next.zoom).toBeLessThan(first.zoom);
		expect(b.gait.body.x).toBeCloseTo(b.position.x);
		expect(b.gait.body.y).toBeCloseTo(b.position.y);
		expect(b.gait.feet).not.toEqual(a.gait.feet);
	} finally { landing.dispose(); }
});

test('wingmates board on their formation side and walk directly off the ramp on clear approaches', function () {
	// The recorded landing needs the Maul out first on the left. On the second
	// approach both wingmates use the right lane, with the Kestrel out first.
	for (const [seed, firstWing] of [[99283, 2], [317, 1]] as const) {
		const state = createSituationMission({
			planetId: 'cinder', kind: 'recovery', tier: 1, frame: 'warden',
			wing: [{ pilotId: 'flint', frame: 'kestrel' }, { pilotId: 'kite', frame: 'maul' }],
		}, seed, 'story');
		const map = state.mission?.map;
		if (!map) throw new Error('Missing deployment map');
		const { site, paths } = planLaunchLanding(state, map);
		const at = site.at(0, DROPSHIP_DECK.toe);
		const side = function (p: Point) { return (p.x - at.x) * Math.sin(site.heading) - (p.y - at.y) * Math.cos(site.heading); };
		const actors = [state.player, ...state.squadmates];
		const times = Array.from({ length: 57 }, function (_, i) { return touchdown + i / 8; });
		const exits = paths.map(function (path, index) {
			const actor = actors[index];
			if (!actor) throw new Error('Unexpected passenger');
			const start = path(touchdown);
			if (index > 0) expect(Math.sign(side(start))).toBe(Math.sign(side(actor)));
			let previous = side(start), travel = 0;
			for (const time of times) {
				const x = side(path(time));
				travel += Math.abs(x - previous); previous = x;
			}
			expect(previous).toBeCloseTo(side(actor));
			expect(travel).toBeCloseTo(Math.abs(side(actor) - side(start)));
			const clear = times.find(function (t) { return site.aftAt(path(t)) >= DROPSHIP_DECK.toe; });
			if (clear === undefined) throw new Error('Passenger stayed aboard');
			return { index, clear };
		}).sort(function (a, b) { return a.clear - b.clear; });
		expect(exits.map(function (rig) { return rig.index; })).toEqual([firstWing, 3 - firstWing, 0]);
	}
});

test('two rigs with port-side stations can share a lane and unload in order', function () {
	const state = createSituationMission({
		planetId: 'cinder', kind: 'recovery', tier: 1, frame: 'warden', wing: [{ pilotId: 'flint', frame: 'maul' }],
	}, 1, 'story');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing deployment map');
	const { berths, paths, site } = planLaunchLanding(state, map);
	const [commander, wingmate] = berths;
	if (!commander || !wingmate) throw new Error('Missing deployment berth');
	expect(wingmate.x).toBeLessThan(0);
	expect(wingmate.x).toBe(commander.x);
	expect(wingmate.z).toBeGreaterThan(commander.z);
	expect(wingmate.exitOrder).toBeLessThan(commander.exitOrder);
	const clear = paths.map(function (path) {
		for (let t = touchdown + 2; t < LAUNCH_TIMING.end - 1; t += .125) if (site.aftAt(path(t)) >= DROPSHIP_DECK.toe) return t;
		throw new Error('Rig stayed aboard');
	});
	const [last, first] = clear;
	if (first === undefined || last === undefined) throw new Error('Missing ramp crossing');
	expect(last - first).toBeGreaterThanOrEqual(.875);
});

test('two equipped rigs fit inside the narrow shuttle with clearance at the closed hatch', function () {
	const state = createSituationMission({ planetId: 'cinder', kind: 'recovery', tier: 1, frame: 'maul',
		wing: [{ pilotId: 'flint', frame: 'longbow-b' }] }, 1, 'story');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing mission');
	const [shuttle] = planInsertion(state, map, [{ id: 'transport-1', kind: 'shuttle' }]);
	if (!shuttle) throw new Error('Missing shuttle');
	const bays = shuttle.roster.map(function ({ actor }, i) {
		const berth = shuttle.plan.berths[i];
		if (!berth) throw new Error('Missing shuttle berth');
		const shape = launchFootprint(actor.frame, actor.loadout);
		expect(Math.abs(berth.x + shape.side) + shape.halfWidth).toBeLessThan(DROPSHIP_DECK.halfWidth * shuttleBeamScale);
		return { front: berth.z + shape.forward + shape.halfLength, back: berth.z + shape.forward - shape.halfLength };
	});
	const [commander, wingmate] = bays;
	if (!commander || !wingmate) throw new Error('Missing shuttle passenger');
	expect(commander.front).toBeLessThan(wingmate.back);
	expect(wingmate.front).toBeLessThan(DROPSHIP_DECK.hinge);
});

test('the ferry meshes leave both the standing berths and the route to the ramp clear', function () {
	for (const kind of ['dropship', 'shuttle'] as const) {
		const ship = createCompanyTransport(kind);
		const half = kind === 'shuttle' ? 71 : 152;
		const deck = DROPSHIP_DECK.height;
		// Allow for floor tread, the overhead knee braces and the edges of
		// the door. Check the actual batched geometry, including landing gear.
		const aisle = new Box3(new Vector3(-half, deck + 1, -91), new Vector3(half, deck + 153, 202));
		const point = new Vector3();
		try {
			ship.root.updateMatrixWorld(true);
			ship.root.traverseVisible(function (mesh) {
				if (!(mesh instanceof Mesh)) return;
				const positions = mesh.geometry.getAttribute('position');
				for (let i = 0; i < positions.count; i++) {
					point.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
					if (aisle.containsPoint(point)) throw new Error(`${kind} intrudes into aisle at ${point.toArray()}`);
				}
			});
		} finally { ship.dispose(); }
	}
});

test('the ship keeps the ramp down while the last rig still has a foot on it', function () {
	const state = createSituationMission({
		planetId: 'meridian', kind: 'defend', tier: 1, frame: 'maul',
		wing: [{ pilotId: 'flint', frame: 'kestrel' }, { pilotId: 'kite', frame: 'maul' }, { pilotId: 'glass', frame: 'warden-c' }],
	}, 92811, 'story');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing deployment map');
	const scene = new Scene(), plan = planLaunchLanding(state, map), landing = createSurfaceLanding(scene, state, map, plan);
	try {
		landing.update(touchdown + 1.5, 900, 600);
		const ship = scene.getObjectByName('company-dropship-vehicle'), ramp = scene.getObjectByName('aft-ramp');
		if (!ship || !ramp) throw new Error('Missing landing ship');
		const down = ramp.rotation.x;
		let lastFoot = 0;
		for (let t = lift - .5; t < LAUNCH_TIMING.end; t += .125) {
			const { poses } = landing.update(t, 900, 600);
			if (poses.some(function (rig) { return rig.gait.feet.some(function (foot) { return plan.site.aftAt(foot) < DROPSHIP_DECK.toe + 8; }); })) {
				expect(ramp.rotation.x).toBeCloseTo(down);
				expect(ship.position.y).toBeCloseTo(0);
				lastFoot = t;
			}
		}
		expect(lastFoot).toBeGreaterThanOrEqual(lift - .125);
		expect(ramp.rotation.x).toBeLessThan(down);
		expect(ship.position.y).toBeGreaterThan(0);
	} finally { landing.dispose(); }
});

test('a loaded dropship lands clear of obstacles, guards and facilities already on the field', function () {
	for (const [planetId, kind, tier, seed] of [['meridian', 'acquisition', 6, 11139138], ['cinder', 'raid', 1, 11235680], ['brackwater', 'defend', 4, 42]] as const) {
		const state = createSituationMission({
			planetId, kind, tier, frame: 'warden',
			wing: [{ pilotId: 'flint', frame: 'kestrel' }, { pilotId: 'kite', frame: 'maul' }, { pilotId: 'glass', frame: 'warden-c' }],
		}, seed, 'story');
		const map = state.mission?.map;
		if (!map) throw new Error('Missing deployment map');
		const scene = new Scene(), plan = planLaunchLanding(state, map), landing = createSurfaceLanding(scene, state, map, plan);
		try {
			landing.update(touchdown + 1.125, 900, 600);
			const ship = scene.getObjectByName('company-dropship-vehicle');
			if (!ship) throw new Error('Missing landed dropship');
			if (map.terrain) expect(terrainPathClear(map.terrain, plan.site.at(0, DROPSHIP_DECK.hinge),
				plan.site.at(0, DROPSHIP_DECK.toe), DROPSHIP_DECK.halfWidth)).toBe(true);
			for (const { body, radius } of combatTargets(state)) {
				const p = ship.worldToLocal(new Vector3(body.x, 0, body.y));
				const insideHull = Math.abs(p.x) < DROPSHIP_WIDTH / 2 + radius && p.z > -190 - radius && p.z < DROPSHIP_DECK.hinge + radius;
				const onRamp = Math.abs(p.x) < DROPSHIP_DECK.halfWidth + radius && p.z >= DROPSHIP_DECK.hinge && p.z < DROPSHIP_DECK.toe + radius;
				expect(insideHull || onRamp).toBe(false);
			}
		} finally { landing.dispose(); }
	}
});

test('rotating blades stay outside the cargo hold as the dropship leaves Galeward', function () {
	const state = createSituationMission({ planetId: 'galeward', kind: 'defend', tier: 4, frame: 'warden',
		wing: [{ pilotId: 'flint', frame: 'maul' }, { pilotId: 'kite', frame: 'kestrel' }, { pilotId: 'glass', frame: 'warden-c' }] }, 42, 'story');
	const map = state.mission?.map;
	if (!map?.terrain) throw new Error('Missing deployment terrain');
	const scene = new Scene(), landing = createSurfaceLanding(scene, state, map);
	const scenery = createBiomeScenery(map.terrain, map.seed, 'steppe');
	try {
		const ship = scene.getObjectByName('company-dropship-vehicle'), rotors = scenery.rotors;
		if (!ship || !rotors) throw new Error('Missing dropship or rotors');
		const hold = new Box3(new Vector3(-145, 32, -125), new Vector3(145, 190, 175));
		const matrix = new Matrix4(), inverse = new Matrix4(), point = new Vector3();
		const vertices = rotors.mesh.geometry.getAttribute('position');
		for (let t = lift; t <= LAUNCH_TIMING.end; t += .125) {
			landing.update(t, 900, 600); ship.updateMatrixWorld(true);
			inverse.copy(ship.matrixWorld).invert();
			rotors.update(t - LAUNCH_TIMING.end);
			for (let i = 0; i < rotors.mesh.count; i++) {
				rotors.mesh.getMatrixAt(i, matrix); matrix.premultiply(inverse);
				for (let v = 0; v < vertices.count; v++) {
					if (hold.containsPoint(point.fromBufferAttribute(vertices, v).applyMatrix4(matrix))) throw new Error(`Rotor entered the cargo hold at ${t}s`);
				}
			}
		}
	} finally { landing.dispose(); scenery.dispose(); }
});

test('the pickup lands clear of the Meridian city, boards only the ready rigs, and carries them away', function () {
	const state = createSituationMission({
		planetId: 'meridian', kind: 'defend', tier: 1, frame: 'warden',
		wing: [{ pilotId: 'flint', frame: 'maul' }, { pilotId: 'kite', frame: 'kestrel' }, { pilotId: 'glass', frame: 'warden-c' }],
	}, 17, 'story');
	const map = state.mission?.map;
	if (!map?.terrain) throw new Error('Missing pickup terrain');
	const [ready, disabled, straggler] = state.squadmates;
	if (!ready || !disabled || !straggler) throw new Error('Missing test squad');
	Object.assign(state.player, map.extraction);
	Object.assign(ready, { x: map.extraction.x + 50, y: map.extraction.y + 42 });
	Object.assign(disabled, { x: map.extraction.x - 70, y: map.extraction.y - 30, hp: 0 });
	Object.assign(straggler, { x: map.extraction.x + 400, y: map.extraction.y });
	state.enemies = [];
	const original = structuredClone(state);
	const scene = new Scene(), pickup = createSurfacePickup(scene, state, map);
	try {
		const ship = scene.getObjectByName('company-dropship-vehicle'), ramp = scene.getObjectByName('aft-ramp');
		if (!ship || !ramp) throw new Error('Missing pickup craft or ramp');
		const inbound = pickup.update(0, 1100, 720);
		const initialY = ship.position.y;
		expect(inbound.poses[0]?.position).toMatchObject({ x: state.player.x, y: state.player.y });
		expect(inbound.poses[1]?.position).toMatchObject({ x: ready.x, y: ready.y });
		expect(inbound.poses[2]).toBeUndefined();
		expect(inbound.poses[3]).toBeUndefined();
		pickup.update(PICKUP_BOARD_AT, 1100, 720);
		expect(ship.position.y).toBeLessThan(initialY);
		const lowered = ramp.rotation.x;
		ship.updateMatrixWorld(true);
		const at = function (side: number, aft: number) {
			const world = ship.localToWorld(new Vector3(side, 0, aft));
			return { x: world.x, y: world.z };
		};
		for (const side of [-.4, -.2, 0, .2, .4].map(function (fraction) { return fraction * DROPSHIP_WIDTH; })) {
			expect(terrainPathClear(map.terrain, at(side, -190), at(side, DROPSHIP_DECK.hinge), DROPSHIP_WIDTH * .105)).toBe(true);
		}
		expect(terrainPathClear(map.terrain, at(0, DROPSHIP_DECK.hinge), at(0, DROPSHIP_DECK.toe), DROPSHIP_DECK.halfWidth)).toBe(true);
		const boarded = pickup.update(PICKUP_LIFT_AT, 1100, 720);
		expect(boarded.poses.filter(Boolean)).toHaveLength(2);
		for (const rig of boarded.poses) if (rig) {
			const local = ship.worldToLocal(new Vector3(rig.position.x, ship.position.y + DROPSHIP_DECK.height, rig.position.y));
			expect(Math.abs(local.x)).toBeLessThan(DROPSHIP_DECK.halfWidth);
			expect(local.z).toBeLessThan(DROPSHIP_DECK.hinge);
		}
		const landed = ship.position.clone();
		const departed = pickup.update(PICKUP_DURATION, 1100, 720);
		expect(ship.position.y).toBeGreaterThan(landed.y + 300);
		expect(ship.position.distanceTo(landed)).toBeGreaterThan(300);
		expect(ramp.rotation.x).not.toBeCloseTo(lowered);
		expect(departed.visible).toBe(false);
	} finally { pickup.dispose(); }
	expect(state).toEqual(original);
	expect(scene.children).toHaveLength(0);
});

const expectPodsInsideField = function (scene: Scene, map: { width: number; height: number }, count: number) {
	const ships = scene.getObjectsByProperty('name', 'company-pod-vehicle');
	expect(ships).toHaveLength(count);
	for (const ship of ships) {
		// Measure the rendered capsule and open ramp, including their offset
		// from the common transport origin.
		const { min, max } = new Box3().setFromObject(ship, true);
		expect(Math.min(min.x, min.z, map.width - max.x, map.height - max.z)).toBeGreaterThanOrEqual(0);
	}
};

test('two pods use distinct in-bounds pads near their passengers and return for the same rigs', function () {
	const state = createSituationMission({
		planetId: 'meridian', kind: 'defend', tier: 1, frame: 'warden', wing: [{ pilotId: 'flint', frame: 'maul' }],
	}, 17, 'story');
	const map = state.mission?.map, mate = state.squadmates[0];
	if (!map || !mate) throw new Error('Missing mission or wingmate');
	const pods = [{ id: 'transport-1', kind: 'pod' }, { id: 'transport-2', kind: 'pod' }] as const;
	const manifest = planInsertion(state, map, pods);
	expect(manifest.map(function (hull) { return hull.roster.map(function (seat) { return seat.index; }); })).toEqual([[0], [1]]);
	const scene = new Scene();
	const landing = createFleetLanding(scene, state, map, manifest);
	try {
		const shot = landing.update(touchdown + 1.125, 1280, 720);
		expect(shot.poses.filter(Boolean)).toHaveLength(2);
		expectPodsInsideField(scene, map, 2);
		// The second ramp on this field used to be 279 m beyond the boundary,
		// sending the wingmate over a kilometre in three seconds.
		for (const { plan, roster } of manifest) {
			const toe = plan.site.at(0, DROPSHIP_DECK.toe);
			for (const { actor } of roster) expect(Math.hypot(actor.body.x - toe.x, actor.body.y - toe.y)).toBeLessThan(400);
		}
		const [first, second] = scene.getObjectsByProperty('name', 'company-pod-vehicle');
		if (!first || !second) throw new Error('Missing insertion pod');
		expect(first.position.distanceTo(second.position)).toBeGreaterThan(DROPSHIP_WIDTH * .7);
	} finally { landing.dispose(); }
	Object.assign(state.player, map.extraction);
	Object.assign(mate, { x: map.extraction.x + 28, y: map.extraction.y + 35 });
	const pickup = createSurfacePickup(scene, state, map, pods);
	try {
		pickup.update(PICKUP_BOARD_AT, 1280, 720);
		expectPodsInsideField(scene, map, 2);
		const boarded = pickup.update(PICKUP_LIFT_AT, 1280, 720);
		const ships = scene.getObjectsByProperty('name', 'company-pod-vehicle');
		expect(ships).toHaveLength(2);
		for (const [i, ship] of ships.entries()) {
			const rig = boarded.poses[i];
			if (!rig) throw new Error('Passenger missing at pickup');
			const local = ship.worldToLocal(new Vector3(rig.position.x, ship.position.y + DROPSHIP_DECK.height, rig.position.y));
			expect(Math.abs(local.x)).toBeLessThan(DROPSHIP_DECK.halfWidth);
			expect(local.z).toBeLessThan(DROPSHIP_DECK.hinge);
		}
	} finally { pickup.dispose(); }
	expect(scene.children).toHaveLength(0);
});

const crowdedPickup = function (corner: boolean, seed = 17) {
	const state = createSituationMission({ planetId: 'meridian', kind: 'defend', tier: 1, frame: 'warden',
		wing: [{ pilotId: 'flint', frame: 'maul' }, { pilotId: 'kite', frame: 'kestrel' }, { pilotId: 'glass', frame: 'bastion' }] }, seed, 'story');
	if (!state.mission) throw new Error('Missing mission');
	const { map } = state.mission;
	if (corner) state.mission.fieldPickup = { x: 180, y: 180 };
	const { x, y } = state.mission.fieldPickup ?? map.extraction;
	const positions = [{ x: x - 100, y: y - 100 }, { x: x - 5, y: y - 75 }, { x: x - 80, y: y - 3 }, { x: x - 2, y: y + 1 }];
	[state.player, ...state.squadmates].forEach(function (actor, i) { Object.assign(actor, positions[i]); });
	return { state, map };
};

test('a crowded corner pickup keeps all four pods in bounds with separate, continuous boarding routes', function () {
	const { state, map } = crowdedPickup(true);
	const pods = ['transport-1', 'transport-2', 'transport-3', 'transport-4'] as const;
	const scene = new Scene(), pickup = createSurfacePickup(scene, state, map, pods.map(function (id) { return { id, kind: 'pod' }; }));
	try {
		let previous = pickup.update(PICKUP_BOARD_AT, 1280, 720).poses;
		expectPodsInsideField(scene, map, 4);
		const lengths = [0, 0, 0, 0];
		let separation = Infinity, maxStep = 0, margin = Infinity;
		for (let time = PICKUP_BOARD_AT + 1 / 60; time < PICKUP_LIFT_AT; time += 1 / 60) {
			const { poses } = pickup.update(time, 1280, 720);
			for (const [i, pose] of poses.entries()) {
				const last = previous[i];
				if (!last || !pose) throw new Error('Missing passenger');
				const { x, y } = pose.position;
				margin = Math.min(margin, x, y, map.width - x, map.height - y);
				lengths[i] = (lengths[i] ?? 0) + Math.hypot(x - last.position.x, y - last.position.y);
				const height = groundHeight(map.terrain, pose.position) + pose.elevation;
				maxStep = Math.max(maxStep, Math.abs(height - groundHeight(map.terrain, last.position) - last.elevation));
				for (const other of poses.slice(0, i)) if (other) separation = Math.min(separation, Math.hypot(x - other.position.x, y - other.position.y));
			}
			previous = poses;
		}
		expect(margin).toBeGreaterThanOrEqual(RIG_RADIUS);
		expect(separation).toBeGreaterThanOrEqual(2 * RIG_RADIUS);
		expect(maxStep).toBeLessThan(5);
		// Include the walk from the lip to the berth inside each pod.
		expect(Math.max(...lengths)).toBeLessThan(650 + DROPSHIP_DECK.toe - POD_HULL.centerZ);
	} finally { pickup.dispose(); }
});

test('a shuttle and two pods keep boarding lanes clear in either manifest order', function () {
	const pods = [{ id: 'transport-1', kind: 'pod' }, { id: 'transport-2', kind: 'pod' }] as const;
	const shuttle = { id: 'transport-3', kind: 'shuttle' } as const;
	for (const [seed, lead] of [[17, false], [13, false], [23, true]] as const) {
		const { state, map } = crowdedPickup(false, seed);
		const scene = new Scene(), fleet = lead ? [shuttle, ...pods] : [...pods, shuttle];
		const pickup = createSurfacePickup(scene, state, map, fleet);
		try {
			pickup.update(PICKUP_BOARD_AT, 1280, 720);
			expectPodsInsideField(scene, map, 2);
			const ships = scene.getObjectsByProperty('name', 'company-pod-vehicle');
			let separation = Infinity;
			for (let time = PICKUP_BOARD_AT; time < PICKUP_LIFT_AT; time += 1 / 30) {
				const { poses } = pickup.update(time, 1280, 720);
				for (const [i, pose] of poses.entries()) {
					if (!pose) throw new Error('Missing passenger');
					const { x, y } = pose.position;
					for (const other of poses.slice(0, i)) if (other) separation = Math.min(separation, Math.hypot(x - other.position.x, y - other.position.y));
					if ((i < 2) !== lead) continue;
					for (const pod of ships) {
						const local = pod.worldToLocal(new Vector3(x, 0, y));
						expect(Math.abs(local.x) > POD_HULL.width / 2 || Math.abs(local.z - POD_HULL.centerZ) > POD_HULL.length / 2).toBe(true);
					}
				}
			}
			expect(separation).toBeGreaterThanOrEqual(2 * RIG_RADIUS);
		} finally { pickup.dispose(); }
	}
});

test('the pod stays upright over its pad on insertion and pickup in a mixed flight', function () {
	const state = createSituationMission({
		planetId: 'meridian', kind: 'defend', tier: 1, frame: 'warden', wing: [{ pilotId: 'flint', frame: 'maul' }],
	}, 17, 'story');
	const map = state.mission?.map, mate = state.squadmates[0];
	if (!map || !mate) throw new Error('Missing mission or wingmate');
	const craft = [{ id: 'transport-2', kind: 'shuttle' }, { id: 'transport-1', kind: 'pod' }] as const;
	const scene = new Scene();
	const verify = function (flight: ReturnType<typeof createSurfacePickup>, arrival: number, landed: number, depart: number, end: number) {
		try {
			const pod = scene.getObjectByName('company-pod-vehicle'), shuttle = scene.getObjectByName('company-shuttle-vehicle');
			if (!pod || !shuttle) throw new Error('Missing mixed flight');
			flight.update(arrival, 1280, 720);
			const inbound = pod.position.clone();
			flight.update(landed, 1280, 720);
			const padHeight = pod.position.y, shuttlePad = shuttle.position.clone();
			expect(inbound.y).toBeGreaterThan(padHeight + 150);
			for (const t of [landed, depart, (depart + end) / 2, end]) {
				flight.update(t, 1280, 720);
				expect(pod.position.x).toBeCloseTo(inbound.x);
				expect(pod.position.z).toBeCloseTo(inbound.z);
				expect(pod.rotation.x).toBe(0);
				expect(pod.rotation.z).toBe(0);
			}
			expect(pod.position.y).toBeGreaterThan(padHeight + 300);
			expect(Math.hypot(shuttle.position.x - shuttlePad.x, shuttle.position.z - shuttlePad.z)).toBeGreaterThan(300);
		} finally { flight.dispose(); }
	};
	verify(createFleetLanding(scene, state, map, planInsertion(state, map, craft)),
		LAUNCH_TIMING.approach, touchdown + .5, lift, LAUNCH_TIMING.end);
	Object.assign(state.player, map.extraction);
	Object.assign(mate, { x: map.extraction.x + 28, y: map.extraction.y + 35 });
	verify(createSurfacePickup(scene, state, map, craft), 0, PICKUP_BOARD_AT, PICKUP_LIFT_AT, PICKUP_DURATION);
});

test('a four-pod lift keeps every pad clear and hands off at gameplay zoom', function () {
	const state = createSituationMission({ planetId: 'meridian', kind: 'defend', tier: 1, frame: 'warden',
		wing: [{ pilotId: 'flint', frame: 'maul' }, { pilotId: 'kite', frame: 'kestrel' }, { pilotId: 'glass', frame: 'bastion' }] }, 17, 'story');
	const map = state.mission?.map;
	if (!map) throw new Error('Missing mission');
	const pods = ['transport-1', 'transport-2', 'transport-3', 'transport-4'] as const;
	const manifest = planInsertion(state, map, pods.map(function (id) { return { id, kind: 'pod' }; }));
	const centers = manifest.map(function (craft) { return craft.plan.site.at(0, 0); });
	for (const [i, center] of centers.entries()) {
		for (const other of centers.slice(i + 1)) expect(Math.hypot(center.x - other.x, center.y - other.y)).toBeGreaterThan(DROPSHIP_WIDTH);
	}
	const landing = createFleetLanding(new Scene(), state, map, manifest);
	try { expect(landing.update(LAUNCH_TIMING.end, 1280, 720).zoom).toBe(1); } finally { landing.dispose(); }
});
