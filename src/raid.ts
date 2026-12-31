import type { Contract, MissionMap, MissionStructure } from './campaign-types';
import { isAuthoredContract } from './contract-chains';
import { terrainPointClear } from './field-terrain';
import { FACILITY_RADIUS } from './missions';
import type { Point } from './simulation';
import { groundHeight, groundNormal } from './terrain-elevation';
import { mixSeed, randomSource } from './universe';

export const RAID_WEAK_RADIUS = 26;
export const RAID_WEAK_HEIGHT = 48;
export const RAID_BREACH_FRACTION = .55;
const components = ['Fuel manifold', 'Munition stack', 'Power transformer', 'Pipe junction'] as const;

export interface RaidWeakPoint extends MissionStructure {
	readonly id: number;
	readonly siteIndex: number;
	readonly component: typeof components[number];
	breachedAt?: number;
}

export const isSupplyRaid = function (contract: Contract) {
	return contract.kind === 'raid' && contract.fieldLayout === 'spread-sites' && !isAuthoredContract(contract);
};

// Use the open apron reserved around each installation. Face a flank of the
// approach so the vulnerable part and the main target have separate sight lines.
export const raidWeakPoints = function (map: MissionMap, guards: readonly Point[]): RaidWeakPoint[] {
	const random = randomSource(mixSeed(map.seed, 0x5745414b));
	const { terrain, sites } = map;
	return sites.flatMap(function (site, siteIndex) {
		const component = components[siteIndex];
		if (!component) return [];
		const approach = sites[siteIndex === 3 ? 0 : siteIndex - 1] ?? map.drop;
		const bearing = Math.atan2(approach.y - site.y, approach.x - site.x);
		const side = random() < .5 ? 1 : -1;
		const level = groundHeight(terrain, site);
		for (const offset of [1, -1, 1.5, -1.5, .55, -.55, 2, -2, 0, 2.5, -2.5, Math.PI]) {
			const angle = bearing + side * offset;
			const dx = Math.cos(angle) * 108, dy = Math.sin(angle) * 108;
			// The isometric camera looks from +X,+Y. A part on the far side
			// must clear the entire building silhouette along the screen X axis.
			if (dx + dy < 0 && Math.abs(dx - dy) * Math.SQRT1_2 < FACILITY_RADIUS + RAID_WEAK_RADIUS) continue;
			const at = { x: site.x + dx, y: site.y + dy };
			if (guards.some(function (guard) { return Math.hypot(guard.x - at.x, guard.y - at.y) < 88; })) continue;
			if (terrain && (!terrainPointClear(terrain, at, 30) || groundNormal(terrain, at).elevation < .97
				|| Math.abs(groundHeight(terrain, at) - level) > 12)) continue;
			// Keep the original facility IDs (-2 onward) and objective count intact.
			return [{ ...at, id: -2 - sites.length - siteIndex, siteIndex, component, hp: 20, maxHp: 20 }];
		}
		return [];
	});
};
