import type { TerrainMap } from './biome-layout';
import type { Biome, Contract } from './campaign-types';
import type { TerrainObstacle } from './field-terrain';
import { getFrame, type FrameId } from './frames';
import type { MissionTier } from './reputation';
import { ARM_TRACK_RANGE } from './rig-armor';
import { mixSeed, randomSource } from './universe';

// Give the first two tiers a known matchup. Higher tiers let the simulator
// rehearse different firing and movement problems on the same ground.
const rivals: Readonly<Record<MissionTier, FrameId>> = {
	1: 'kestrel', 2: 'specter', 3: 'rook', 4: 'longbow', 5: 'warden-b',
	6: 'morrow-pursuer', 7: 'maul', 8: 'bastion', 9: 'harrow-b', 10: 'blackstep',
};

export const duelRival = function (tier: MissionTier) {
	const frame = getFrame(rivals[tier]);
	const kind = frame.mass < 50 ? 'scout' : frame.mass < 95 ? 'striker' : 'siege';
	return { frame, kind, name: `${frame.chassisName} ${frame.variant}` } as const;
};

// A Local bounty is for a damaged patrol survivor. Instant Action lets the
// player rehearse a full-strength mirror match at the same tier.
export const duelIntegrity = function (contract: Contract) {
	return contract.tier === 1 && contract.risk?.zone === 'friendly' ? 65 : 100;
};

export const duelBriefing = function (tier: MissionTier, contract: Contract) {
	const rival = duelRival(tier);
	const loan = contract.id === 'situation-sim' ? 'Both rigs carry Standard boost. ' : '';
	if (rival.frame.chassisId === 'morrow') return `${loan}Sheds break the ${rival.name}’s lock. Below 1,000 m neither side can fire guided missiles, but its Rattler still works. Destroy it and extract.`;
	if (loan) return `${loan}Flank the ${rival.name}, or hold Stop within ${ARM_TRACK_RANGE} m of its front and track it with a gun or beam to disable a mount. Destroy it and extract.`;
	const integrity = duelIntegrity(contract);
	const condition = integrity < 100 ? ` at ${integrity}% integrity` : '';
	return `One ${rival.name}${condition} holds the crossroads. Use the buildings to break sight and flank it, or stop and track it up close to disable a mount. Destroy the rig and reach pickup.`;
};

// A short inside bend, a long outside road and a cross street through the
// middle give both pilots ways around the pair of freight sheds. Leave an
// apron behind each start so reversing and wide turns are always possible.
export const createDuelField = function (contract: Contract, biome: Biome) {
	const { seed, tier } = contract;
	const random = randomSource(mixSeed(seed, 0x4455454c));
	const turn = random() < .5, east = random() < .5 ? -1 : 1, south = random() < .5 ? -1 : 1;
	const extent = 1660;
	const at = function (x: number, y: number) {
		return { x: extent + east * (turn ? y : x), y: extent + south * (turn ? x : y) };
	};
	const cover: TerrainObstacle[] = [];
	const place = function (kind: TerrainObstacle['kind'], x: number, y: number, width: number, depth: number, height: number) {
		cover.push({ kind, ...at(x, y), width: turn ? depth : width, depth: turn ? width : depth, height });
	};
	const offset = Math.round(random() * 130) - 65;
	const separation = 690 + Math.round(random() * 90);
	// Start missile carriers on the clear road. From behind the sheds a
	// charging opponent can cross minimum range before the first lock.
	const approach = duelRival(tier).frame.chassisId === 'morrow' ? -300 : 0;
	const drop = at(-separation, approach), objective = at(separation, approach);
	const extraction = at(0, 925);
	const roads = [
		[drop, at(-420, -300), at(420, -300), objective],
		[drop, at(-535, 290), at(-315, 510), at(315, 510), at(535, 290), objective],
		[at(0, -660), at(0, -300), at(0, 510), extraction],
	];
	for (const side of [-1, 1]) {
		place('hangar', 232 * side, offset * side, 196, 202, 120);
		place('shed', 425 * side, 120 * side, 96, 132, 77);
		place('tank-bank', 608 * side, -500, 180, 94, 85);
		place('housing', 920 * side, 320, 134, 155, 93);
		place('shed', 520 * side, 690, 192, 108, 78);
		const feature = biome === 'forest' || biome === 'tundra' ? 'tree'
			: biome === 'crystal' ? 'crystal' : biome === 'steppe' ? 'turbine' : 'outcrop';
		for (let i = 0; i < 4; i++) {
			place(feature, side * Math.round(285 + random() * 780), -765 - Math.round(390 * random()), 97, 110, 117);
		}
	}
	const map: TerrainMap = { seed, biome, width: 2 * extent, height: 2 * extent, drop, objective, extraction,
		sites: [objective], landmarks: [], terrain: { roads, obstacles: [] } };
	return { map, cover };
};
