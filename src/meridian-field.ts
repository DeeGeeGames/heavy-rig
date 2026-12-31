import { surveyBarrier } from './barrier-shape';
import type { Contract, MissionMap, MissionRuntime } from './campaign-types';
import { MERIDIAN_DEED, MERIDIAN_FREIGHT, MERIDIAN_RESCUE, MERIDIAN_TITLE } from './contract-chains';
import type { FieldTerrain, TerrainObstacle } from './field-terrain';
import type { MissionSpawn } from './missions';
import type { CombatStateView, Point } from './simulation';

type Operation = 'rescue' | 'freight' | 'deed' | 'title';
export interface MeridianSortie {
	readonly operation: Operation;
	b17Id?: number;
	b17Destroyed?: true;
	shutdownSeen?: true;
	bridgeReached?: true;
	vossContact?: true;
	radio?: { start: number; lines: readonly string[] };
}
export const MERIDIAN_UPLOAD_SECONDS = 30;
export const meridianOperation = function (contract: Contract): Operation | undefined {
	switch (contract.id) {
		case MERIDIAN_RESCUE: return 'rescue';
		case MERIDIAN_FREIGHT: return 'freight';
		case MERIDIAN_DEED: return 'deed';
		case MERIDIAN_TITLE: return 'title';
		default: return undefined;
	}
};

const point = function (x: number, y: number) { return { x, y }; };
const cover = function (kind: TerrainObstacle['kind'], x: number, y: number, width: number, depth: number, height: number): TerrainObstacle {
	return { kind, x, y, width, depth, height };
};

// The trial and both returns share the same three lanes, sight lines and gate.
// Leave the west apron clear for the lift and the initial steering exercise.
export const provingGround = function (seed: number): MissionMap & { terrain: FieldTerrain } {
	const objective = point(3620, 1700);
	const obstacles: TerrainObstacle[] = [cover('hangar', 4570, 1700, 420, 430, 156)];
	for (const side of [-1, 1]) {
		const y = 1700 + side * 370;
		obstacles.push(
			cover('wall', 1190, y, 276, 50, 69), cover('tank-bank', 1570, y, 182, 172, 93),
			cover('hangar', 2260, y, 400, 260, 148), cover('shed', 2630, y, 150, 144, 75),
			cover('wall', 3240, y, 320, 50, 78), cover('housing', 4060, y, 192, 166, 101),
			cover('hangar', 1240, y + side * 780, 430, 330, 130), cover('shed', 2430, y + side * 770, 260, 174, 96),
			cover('tank-bank', 3880, y + side * 770, 370, 246, 108));
	}
	const roads = [
		...[960, 1700, 2440].map(function (y) { return [point(210, y), point(4250, y)]; }),
		...[590, 1880, 2920, 3620].map(function (x) { return [point(x, 960), point(x, x === 1880 ? 2760 : 2440)]; }),
	];
	return {
		seed, biome: 'badlands', timeOfDay: 'day', width: 4850, height: 3400,
		drop: point(590, 1700), objective, sites: [objective], extraction: point(1880, 2760), landmarks: [],
		rigBay: { kind: 'exterior', gate: point(4350, 1700), heading: Math.PI },
		terrain: { obstacles, roads },
	};
};

const freightTerminal = function (seed: number): MissionMap {
	const drop = point(510, 1930), objective = point(3080, 1400), extraction = point(3990, 2320);
	const terminal = [cover('hangar', 3090, 990, 460, 268, 143), cover('shed', 3520, 1470, 204, 160, 90),
		cover('wall', 2960, 1760, 340, 52, 74), cover('housing', 2580, 1250, 190, 184, 104)];
	const obstacles = [...terminal,
		cover('tank-bank', 980, 1300, 284, 168, 103), cover('housing', 1110, 2350, 272, 190, 106),
		cover('hangar', 1880, 1690, 426, 432, 164), cover('shed', 1810, 1100, 238, 124, 85),
		cover('wall', 2250, 2040, 68, 310, 81), cover('tank-bank', 2500, 2440, 228, 142, 102),
		cover('shed', 3340, 2420, 224, 158, 85), cover('outcrop', 4090, 1070, 296, 211, 73),
	];
	return {
		seed, biome: 'badlands', timeOfDay: 'dawn', width: 4580, height: 3180,
		drop, objective, extraction, sites: [objective], landmarks: [],
		terrain: { obstacles, compounds: [{ siteIndex: 0, name: 'Freight terminal', buildings: terminal }], roads: [
			[drop, point(1370, 1930), point(1370, 1380), point(2320, 1380), point(2320, 1540), objective],
			[point(1370, 1930), point(1550, 2270), point(2670, 2270), point(2670, 1550)],
			[objective, point(3290, 1400), point(3290, 2020), point(3990, 2020), extraction],
		] },
	};
};

const BRIDGE_X = 2760;
const freightRoad = function (seed: number): MissionMap {
	const dispatch = point(1030, 2080), bridge = point(BRIDGE_X, 1700), objective = point(4680, 1350);
	const convoyRoute = [dispatch, point(1650, 2080), point(2310, 1700), bridge, point(3550, 1700), point(4020, 1350), objective];
	const drop = point(460, 2080), extraction = point(4930, 2150);
	const obstacles = [
		...[825, 2575].map(function (y) { return surveyBarrier(cover('fissure', BRIDGE_X, y, 310, 1350, 0), seed, 'badlands'); }),
		cover('hangar', 1120, 1690, 370, 230, 133), cover('tank-bank', 1350, 2490, 237, 171, 87),
		cover('outcrop', 1830, 1360, 300, 255, 81), cover('shed', 2270, 2130, 196, 116, 85),
		cover('wall', 2350, 1340, 254, 60, 66), cover('wall', 3200, 2020, 248, 56, 71),
		cover('tank-bank', 3360, 1270, 254, 132, 92), cover('outcrop', 3950, 2230, 196, 236, 105),
		cover('hangar', 4320, 950, 420, 255, 137), cover('shed', 4490, 1730, 220, 170, 86),
	];
	return {
		seed, biome: 'badlands', timeOfDay: 'day', width: 5450, height: 3400,
		drop, objective, extraction, sites: [dispatch, bridge, objective], landmarks: [], convoyRoute,
		terrain: { obstacles, roads: [[drop, ...convoyRoute, point(4930, 1350), extraction],
			[point(1650, 2080), point(1640, 2680), point(2510, 2680)], [point(3610, 1700), point(3610, 2530), point(4930, 2530), extraction]] },
	};
};

export const meridianMap = function (operation: Operation, seed: number): MissionMap {
	if (operation === 'rescue') return freightTerminal(seed);
	if (operation === 'freight') return freightRoad(seed);
	const map = provingGround(seed);
	const name = operation === 'deed' ? 'Deed uplink' : 'Ownership registry';
	return { ...map, timeOfDay: 'dusk', terrain: { ...map.terrain,
		compounds: [{ name, siteIndex: 0, buildings: map.terrain.obstacles.filter(function (building) { return building.x > 3100; }) }] } };
};

export const meridianGarrison = function (operation: Operation): MissionSpawn[] {
	switch (operation) {
		case 'rescue': return [
			{ x: 1490, y: 2100, kind: 'helicopter' }, { x: 1820, y: 610, kind: 'tank' },
			{ x: 2830, y: 1460, kind: 'scout', frameId: 'kestrel', commander: true },
			{ x: 3820, y: 2080, kind: 'helicopter' },
		];
		case 'freight': return [
			{ x: 2030, y: 2210, kind: 'tank' }, { x: 2510, y: 1100, kind: 'helicopter' },
			{ x: 3040, y: 1730, kind: 'scout', frameId: 'kestrel' }, { x: 3650, y: 2060, kind: 'tank' },
			{ x: 3960, y: 1040, kind: 'scout', frameId: 'specter' }, { x: 4650, y: 1860, kind: 'helicopter' },
		];
		case 'deed': case 'title': return [
			{ x: 1670, y: 1670, kind: 'tank' }, { x: 2170, y: 940, kind: 'helicopter' },
			{ x: 2810, y: 1860, kind: 'scout', frameId: 'kestrel' },
			{ x: 3750, y: 2610, kind: 'tank' }, { x: 4030, y: 790, kind: 'helicopter' },
		];
	}
};

export const meridianOpposition = function (operation: Operation): string {
	switch (operation) {
		case 'rescue': return 'A damaged Jackleg hunts Flint. One tank and two helicopters patrol the approaches.';
		case 'freight': return 'Two light rigs, two tanks and two helicopters cover the freight road.';
		case 'deed': case 'title': return 'One Jackleg, two tanks and two helicopters. Lockjaw can deploy Blackstep B-17 from the east bay.';
	}
};

export const meridianReinforcement = function (operation: Operation, map: MissionMap): MissionSpawn | undefined {
	if ((operation !== 'deed' && operation !== 'title') || !map.rigBay) return;
	const { x, y } = map.rigBay.gate;
	return { x: x - 90, y, kind: 'siege', frameId: 'blackstep' };
};

const range = function (from: Point, to: Point) { return Math.hypot(from.x - to.x, from.y - to.y); };
export const huntingFlint = function (state: CombatStateView) {
	const mission = state.mission;
	if (mission?.meridian?.operation !== 'rescue') return;
	return state.enemies.find(function (enemy) { return enemy.id === mission.targetId && enemy.hp > 0; });
};

const intro: Record<Operation, readonly string[]> = {
	rescue: [
		'Flint · I’m pinned down in the freight terminal. That Jackleg has my beacon.',
		'Iona · The big hangar splits the patrol. Go round either side and take out the scout.',
	],
	freight: [
		'Iona · Meet the drivers at dispatch. They’ll roll as soon as you get close.',
		'Flint · Use Guard Convoy to keep a rig with the trucks. Move to Position sends it ahead.',
	],
	deed: [
		'Flint · They put the uplink right on the firing line. Remember the side lanes?',
		'Iona · Reach the uplink. We need thirty seconds on air. If B-17 rolls out, watch its heat.',
	],
	title: [
		'Flint · Same lift. Same three lanes. That’s the registry on the firing line.',
		'Iona · Bring down the registry. If B-17 rolls out, watch its heat.',
	],
};
const broadcast = function (sortie: MeridianSortie, time: number, ...lines: string[]) {
	sortie.radio = { start: time, lines };
};
export const meridianRadio = function (state: CombatStateView): string | undefined {
	const sortie = state.mission?.meridian;
	if (!sortie) return;
	const { start, lines } = sortie.radio ?? { start: 0, lines: intro[sortie.operation] };
	const index = Math.floor((state.time - start) / 5);
	if (sortie.operation === 'freight' && !sortie.radio && index === 1 && !state.squadmates.length) {
		return 'Flint · Keep close to those trucks. You’ll need at least two of them at the landing yard.';
	}
	return lines[index];
};

export const meridianKill = function (mission: MissionRuntime, id: number, time: number) {
	const sortie = mission.meridian;
	if (!sortie) return;
	if (id === sortie.b17Id) {
		sortie.b17Destroyed = true;
		broadcast(sortie, time, 'Iona · B-17 is down. I’ve marked the wreck for recovery.');
	} else if (sortie.operation === 'rescue' && id === mission.targetId) {
		broadcast(sortie, time, 'Flint · Scout’s down. Hold at my beacon for five seconds while I get a tow line on.');
	}
};
export const meridianPickup = function (sortie: MeridianSortie, time: number) {
	switch (sortie.operation) {
		case 'rescue': return broadcast(sortie, time, 'Flint · Line’s tight. Let’s get out of here.');
		case 'freight': return broadcast(sortie, time, 'Flint · Drivers confirm it. My recording left on a courier bound for Slagrun.');
		case 'deed': return broadcast(sortie, time, 'Iona · Filing accepted. The crews own the yard. Pickup is open.');
		case 'title': return broadcast(sortie, time, 'Iona · Registry destroyed. The crews just lost their claim. Pickup is open.');
	}
};

// Runs in the normal spawn phase. A long-range hit on the registry sounds
// the alarm too, even if a single volley already opened extraction.
export const meridianDispatch = function (state: CombatStateView, mission: MissionRuntime, sortie: MeridianSortie): MissionSpawn | undefined {
	const { time, player } = state;
	const { operation } = sortie;
	if (operation === 'rescue') return;
	if (operation === 'freight') {
		if (!sortie.bridgeReached && mission.convoy?.released && mission.convoy.haulers.some(function (truck) { return truck.hp > 0 && truck.x >= BRIDGE_X - 760; })) {
			sortie.bridgeReached = true;
			broadcast(sortie, time,
				'Flint · This is where it happened. They were halfway across that bridge when the shooting started.',
				'Flint · See those holes? Straight through three hulls. Twin Tempests. Same spacing as the test targets.');
		}
		return;
	}
	if (sortie.b17Id !== undefined) {
		if (!sortie.shutdownSeen && state.enemies.some(function (enemy) { return enemy.id === sortie.b17Id && enemy.reactor?.overheated; })) {
			sortie.shutdownSeen = true;
			broadcast(sortie, time, 'Flint · Heat shutdown. There’s your opening. Take out a gun arm!');
		}
		return;
	}
	const distance = range(player, mission.map.objective);
	const alarm = mission.structure && mission.structure.hp < mission.structure.maxHp;
	if (!sortie.vossContact && (operation === 'deed' ? mission.defenseArrivalRadius === undefined : distance <= 2150)) {
		sortie.vossContact = true;
		broadcast(sortie, time,
			'Voss · I should have had you transferred off-world the moment they brought you in.',
			'Flint · They’re bringing out B-17. Well. At least we know what it can do.');
	}
	if (operation === 'deed' ? mission.progress < 12 : !alarm && distance > 1200) return;
	const spawn = meridianReinforcement(operation, mission.map);
	if (!spawn) return;
	// Leave the lift apron free if a rig is camping on the gate.
	const occupied = [player, ...state.squadmates, ...state.enemies].filter(function (unit) { return unit.hp > 0; });
	const entry = [spawn, { ...spawn, y: spawn.y - 280 }, { ...spawn, y: spawn.y + 280 }].find(function (at) {
		return occupied.every(function (unit) { return range(unit, at) >= 100; });
	});
	if (!entry) return;
	broadcast(sortie, time, 'Lockjaw · B-17 online. You signed off on my guns, pilot.');
	return entry;
};
