import { expect, test } from 'bun:test';
import { RIG_RADIUS } from '../src/combat-spatial';
import { terrainPathClear } from '../src/field-terrain';
import { generateMissionField, missionObjective } from '../src/missions';
import { strikeRig } from '../src/rig-armor';
import { rigStats } from '../src/rig-stats';
import { sceneryFlightBounds } from '../src/scenery-flight';
import { createSituationMission, situationContract, type SituationSetup } from '../src/situation-sim';
import { deathsStep, distance, enemiesStep, outcomeStep } from '../src/simulation';
import { VEHICLE_ALTITUDE } from '../src/vehicle-dimensions';

const setup: SituationSetup = { kind: 'assassination', commanderTransfer: true, planetId: 'galeward', tier: 1, frame: 'warden', wing: [] };

test('the transfer crosses a rig-wide road between distinct approaches and finishes in a stronger garrison', function () {
	for (const planetId of ['meridian', 'cinder', 'borealis', 'brackwater', 'elderholt', 'galeward', 'iolith'] as const) {
		for (const seed of [4, 317]) {
			const { map, garrison } = generateMissionField(situationContract({ ...setup, planetId }, seed));
			const route = map.commanderRoute, terrain = map.terrain;
			if (!route || !terrain) throw new Error('Missing surveyed commander route');
			const airspace = { obstacles: terrain.obstacles.map(sceneryFlightBounds).filter(function (feature) {
				return feature.height >= VEHICLE_ALTITUDE.helicopter - 10;
			}) };
			expect(route.stops.every(function (at, i) {
				const previous = route.stops[i - 1];
				return !previous || terrainPathClear(terrain, previous, at, RIG_RADIUS) && terrainPathClear(airspace, previous, at, 36);
			})).toBe(true);
			expect(distance(route.departure, route.crossing)).toBeGreaterThan(2000);
			const guardsAround = function (site: { x: number; y: number }) {
				return garrison.filter(function (guard) { return !guard.commander && distance(guard, site) < 450; }).length;
			};
			expect(guardsAround(route.destination)).toBeGreaterThan(guardsAround(route.departure));
		}
	}
});

test('command helicopters, tanks and rigs keep their crossing appointment under contact and can still be killed after arrival', function () {
	const dt = 1 / 60;
	for (const tier of [1, 2, 7] as const) {
		const state = createSituationMission({ ...setup, tier }, 317, 'standard');
		const mission = state.mission, route = mission?.map.commanderRoute;
		const commander = state.enemies.find(function (unit) { return unit.id === mission?.targetId; });
		if (!mission || !route || !commander) throw new Error('Missing deployed transfer');
		expect(distance(commander, route.departure)).toBe(0);
		// Engage the commander before dispatch; its ordinary fight AI must not
		// pull it off the scheduled road or break the appointment.
		state.player.x = route.departure.x + 230; state.player.y = route.departure.y;
		state.time = route.departure.time - dt;
		enemiesStep(state, dt);
		expect(commander.engaged).toBe(true);
		expect(distance(commander, route.departure)).toBe(0);
		state.time = route.crossing.time;
		enemiesStep(state, dt);
		expect(distance(commander, route.crossing)).toBeLessThan(.01);
		state.time = route.destination.time + dt / 2;
		enemiesStep(state, dt);
		outcomeStep(state, dt);
		expect(distance(commander, route.destination)).toBeLessThan(.01);
		expect(mission.stage).toBe('active');
		expect(missionObjective(state)).toContain('Commander reached garrison');
		commander.hp = 0;
		deathsStep(state);
		outcomeStep(state, dt);
		expect(mission.stage).toBe('extract');
		expect(state.outcome).toBe('playing');
		expect(state.enemies.length).toBeGreaterThan(0);
		state.player.x = mission.map.extraction.x; state.player.y = mission.map.extraction.y;
		outcomeStep(state, 3);
		expect(state.outcome).toBe('won');
	}
});

test('a command vehicle that rejoins its garrison must acquire a returning rig again', function () {
	const dt = 1 / 60;
	const state = createSituationMission({ ...setup, tier: 2 }, 317, 'standard');
	const mission = state.mission, route = mission?.map.commanderRoute;
	const tank = state.enemies.find(function (unit) { return unit.id === mission?.targetId; });
	if (!mission || !route || !tank) throw new Error('Missing command vehicle');
	delete mission.map.terrain;
	state.enemies = [tank];
	tank.engaged = true;
	state.player.x = route.destination.x + 1100; state.player.y = route.destination.y;
	state.time = route.destination.time - 3;
	for (let tick = 0; tick < 300; tick++) {
		state.time += dt;
		enemiesStep(state, dt);
	}
	expect(tank.engaged).toBeFalsy();
	state.player.x = tank.x + 245;
	enemiesStep(state, dt);
	expect(tank.engaged).toBe(true);
	expect(state.shots).toHaveLength(0);
	for (let tick = 0; tick < 30; tick++) enemiesStep(state, dt);
	expect(state.shots[0]?.owner).toBe(tank.id);
});

test('shutdown pauses a command rig and delays its crossing by the full outage', function () {
	const dt = 1 / 60;
	const state = createSituationMission({ ...setup, tier: 7 }, 317, 'standard');
	const mission = state.mission, route = mission?.map.commanderRoute;
	const commander = state.enemies.find(function (unit) { return unit.id === mission?.targetId; });
	if (!mission || !route || !commander?.reactor) throw new Error('Missing command rig transfer');
	state.time = route.crossing.time - 1;
	enemiesStep(state, dt);
	const before = distance(commander, route.crossing);
	commander.reactor.heat = 100;
	commander.reactor.overheated = true;
	for (let tick = 0; tick < 60; tick++) {
		state.time += dt;
		enemiesStep(state, dt);
	}
	expect(distance(commander, route.crossing)).toBeCloseTo(before);
	expect(missionObjective(state)).toContain('Crossing in');
	commander.reactor.heat = 35;
	for (let tick = 0; tick < 63; tick++) {
		state.time += dt;
		enemiesStep(state, dt);
	}
	expect(commander.reactor.overheated).toBe(false);
	expect(missionObjective(state)).toContain('Commander past crossing');
});

test('a breached command drive changes the crossing estimate and the actual arrival together', function () {
	const state = createSituationMission({ ...setup, tier: 7 }, 317, 'standard');
	const mission = state.mission, route = mission?.map.commanderRoute;
	const commander = state.enemies.find(function (unit) { return unit.id === mission?.targetId; });
	if (!route || !commander?.catalog || !commander.loadout) throw new Error('Missing command rig transfer');
	state.enemies = [commander];
	state.time = route.crossing.time - 2.7;
	expect(missionObjective(state)).toContain('Crossing in ~3s');
	// Cross the break threshold even when this commander rolled plating.
	const hit = 55 * rigStats(commander.build).armor;
	commander.hp -= strikeRig(commander, commander.catalog.frameId, commander.loadout, commander.angle, hit, state.time,
		{ x: Math.cos(commander.angle), y: Math.sin(commander.angle), elevation: 0 });
	expect(commander.armor?.front).toBe(0);
	expect(missionObjective(state)).toContain('Crossing in ~4s');
	for (let tick = 0; tick < 240; tick++) {
		state.time += 1 / 60;
		enemiesStep(state, 1 / 60);
		if (tick === 179) expect(missionObjective(state)).toContain('Crossing in ~1s');
	}
	expect(missionObjective(state)).toContain('Commander past crossing');
});
