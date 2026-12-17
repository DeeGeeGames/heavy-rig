import { expect, test } from 'bun:test';
import { fogFreshness, fogLastSeenAt, pointInSquadSight } from '../src/battlefield-fog';
import { updateBattlefieldIntel } from '../src/battlefield-intel';
import type { Contract } from '../src/campaign-types';
import { stockPackage } from '../src/hardpoints';
import { createMissionState, playerCombatTargets, type Unit } from '../src/simulation';
import { createSituationMission, type SituationSetup } from '../src/situation-sim';
import { fieldContacts } from '../src/tactical-radar';
import type { TimeOfDay } from '../src/time-of-day';

test('Instant Action applies its time to the same seeded field and starts with lights on only at Night', function () {
	const setup: SituationSetup = { kind: 'defend', planetId: 'cinder', tier: 1, frame: 'warden', wing: [] };
	const seed = 123;
	const baseline = createSituationMission(setup, seed, 'standard');
	const { map: baselineMap } = baseline.mission ?? {};
	if (!baselineMap) throw new Error('Missing baseline field');
	expect(baseline.player.headlightsOn).toBe(false);
	for (const timeOfDay of ['dawn', 'day', 'dusk', 'night'] satisfies TimeOfDay[]) {
		const sortie = createSituationMission({ ...setup, timeOfDay }, seed, 'standard');
		expect(sortie.mission?.map).toMatchObject({ seed, timeOfDay, drop: baselineMap.drop, objective: baselineMap.objective });
		expect(sortie.mission?.fog).toBeDefined();
		expect(sortie.player.headlightsOn).toBe(timeOfDay === 'night');
	}
});

test('Pathfinder keeps its short passive awareness at Night with headlights off', function () {
	const state = createSituationMission({ kind: 'defend', planetId: 'cinder', tier: 1, frame: 'specter', wing: [], timeOfDay: 'night' }, 123, 'standard');
	state.player.headlightsOn = false;
	const { x, y } = state.player;
	expect(pointInSquadSight(state, { x: x + 420, y })).toBe(true);
	expect(pointInSquadSight(state, { x: x + 425, y })).toBe(false);
});

test('Night search and hull lights reveal separate lanes, share contacts with the squad and respect cover and memory', function () {
	const drop = { x: 1024, y: 1600 }, objective = { x: 1850, y: 1600 };
	const contract: Contract = { id: 'night-test', kind: 'demolition', seed: 17, planetId: 'cinder', tier: 1,
		title: 'Night raid', briefing: '', employer: 'freeholds', opponent: 'combine', reward: 0, favor: 0, hostility: 0, requiredReputation: 0 };
	const state = createMissionState(contract, {
		frame: 'warden', timeOfDay: 'night',
		map: { seed: contract.seed, width: 2400, height: 2300, biome: 'volcanic', drop, objective,
			extraction: drop, sites: [objective], landmarks: [],
			terrain: { roads: [], obstacles: [{ kind: 'wall', x: 1001, y: 1386, width: 24, depth: 38, height: 100 }] },
		},
		squadmates: [{ pilotId: 'kite', callsign: 'Kite', specialty: 'skirmisher', frameId: 'kestrel', integrity: 100, ...stockPackage('kestrel') }],
	});
	const fog = state.mission?.fog, facility = state.mission?.structure, mate = state.squadmates[0];
	if (!fog?.nightLit || !facility || !mate) throw new Error('Missing night setup');
	const contact = function (id: number, x: number, y: number): Unit {
		return { id, x, y, kind: 'tank', hp: 100, maxHp: 100, heavy: false, cooldown: 999, angle: 0 };
	};
	const hull = contact(101, 1550, 1600), search = contact(102, 1024, 400), occluded = contact(103, 980, 1191), behind = contact(104, 1024, 2000);
	state.enemies = [hull, search, occluded, behind];
	Object.assign(mate, { x: 300, y: 1676 });
	state.player.turret = -Math.PI / 2;
	fog.lastSeen.fill(-1);
	state.time = 10;
	updateBattlefieldIntel(state);
	expect(fieldContacts(state).map(function ({ id }) { return id; })).toEqual([hull.id, search.id]);
	expect(playerCombatTargets(state).map(function ({ id }) { return id; })).toEqual([hull.id, search.id]);
	expect(fogLastSeenAt(fog, search)).toBe(10);
	expect(fogLastSeenAt(fog, occluded)).toBe(-1);
	expect(pointInSquadSight(state, { x: 910, y: 1600 })).toBe(true);
	// This cell touches the awareness circle but sits behind both lamps.
	// Remembering the ground must not allow a tracer to show at this point.
	const unlit = { x: 690, y: 1600 };
	const column = Math.floor(unlit.x / fog.cellSize) + fog.borderCells, row = Math.floor(unlit.y / fog.cellSize) + fog.borderCells;
	expect(fogLastSeenAt(fog, unlit)).toBe(10);
	expect(pointInSquadSight(state, unlit)).toBe(false);
	expect(fog.nightLit[row * fog.columns + column]).toBe(0);

	state.player.headlightsOn = false;
	expect(pointInSquadSight(state, { x: 705, y: 1600 })).toBe(true);
	Object.assign(mate, { x: 1024, y: 2100 });
	state.time = 16;
	updateBattlefieldIntel(state);
	expect(fieldContacts(state).map(function ({ id }) { return id; })).toEqual([behind.id]);
	expect(fogLastSeenAt(fog, search)).toBe(10);
	expect(fogFreshness(fogLastSeenAt(fog, search), state.time)).toBe(0);
	mate.hp = 0;
	expect(playerCombatTargets(state)).toHaveLength(0);

	const beyondFacility = contact(105, 2200, 1600);
	state.enemies = [beyondFacility];
	state.player.turret = 0;
	state.player.headlightsOn = true;
	expect(pointInSquadSight(state, facility)).toBe(true);
	expect(fieldContacts(state)).toHaveLength(0);
	facility.hp = 0;
	expect(fieldContacts(state)).toEqual([beyondFacility]);
	state.player.overheated = true;
	expect(fieldContacts(state)).toHaveLength(0);
	state.player.overheated = false;
	expect(fieldContacts(state)).toEqual([beyondFacility]);
});
