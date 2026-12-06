import { facilityVolume, hitVolumeFraction, playerVolume } from './combat-spatial';
import { terrainShotFraction } from './field-terrain';
import { floodOffsets, floodSplay, HEADLIGHT_OPTICS, headlightMounts, type HeadlightKind } from './headlight-optics';
import type { CombatStateView, Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import { snapMechHeading } from './torso-arc';

export const NIGHT_AWARENESS_RANGE = 326.25;

export const nightHeadlightSight = function (state: CombatStateView) {
	const { mission, player, frame } = state;
	if (mission?.map.timeOfDay !== 'night' || player.hp <= 0 || !player.headlightsOn) return undefined;
	const terrain = mission.map.terrain;
	const { x, y, elevation, halfHeight } = playerVolume(player, frame, terrain);
	const ground = elevation - halfHeight;
	// Static terrain handles the district geometry. Objective models are
	// separate from that mesh and use their own rough combat volumes as cover.
	const structures = [...(mission.structure ? [mission.structure] : []), ...(mission.raidTargets ?? [])];
	const cover = structures.filter(function (structure) { return structure.hp > 0; }).map(function (structure) {
		return facilityVolume(structure, 50, terrain);
	});
	if (mission.contract.kind === 'defend') cover.push(facilityVolume(mission.map.objective, 43, terrain));
	const { flood: [floodOffset], search: [searchOffset] } = headlightMounts(frame);
	const hull = snapMechHeading(player.angle), turret = snapMechHeading(player.turret);
	// Use the same horizontal optics as the mounted lamps. Gameplay uses
	// stable hull and torso bearings and approximate lens heights, not animated
	// Three.js transforms, so fixed-step sight works without a renderer.
	const lamp = function (kind: HeadlightKind, heading: number, offset: number, splay: number, height: number) {
		const forward = 14;
		return {
			origin: { x: x + Math.cos(heading) * forward - Math.sin(heading) * offset,
				y: y + Math.sin(heading) * forward + Math.cos(heading) * offset, elevation: ground + height },
			dx: Math.cos(heading + splay), dy: Math.sin(heading + splay), optics: HEADLIGHT_OPTICS[kind],
		};
	};
	const lamps = [...floodOffsets(floodOffset).map(function (offset) {
		return lamp('flood', hull, offset, floodSplay(offset), halfHeight * .78);
	}), lamp('search', turret, searchOffset, 0, halfHeight * 1.65)];
	const range = Math.max(...lamps.map(function ({ origin, optics }) { return Math.hypot(origin.x - x, origin.y - y) + optics.reach; }));
	const coverage = function (point: Point, cellPadding = 0): 'lit' | 'edge' | undefined {
		let edge = false;
		let targetElevation: number | undefined;
		for (const { origin, dx, dy, optics } of lamps) {
			const x = point.x - origin.x, y = point.y - origin.y, distanceSquared = x * x + y * y;
			const along = x * dx + y * dy, across = Math.abs(x * dy - y * dx);
			const width = along * optics.horizontal;
			if (along <= 0 || distanceSquared > (optics.reach + cellPadding) ** 2 || across > width + cellPadding) continue;
			targetElevation ??= groundHeight(terrain, point) + 12;
			const target = { x: point.x, y: point.y, elevation: targetElevation };
			let hit = terrain ? terrainShotFraction(terrain, origin, target) : undefined;
			for (const volume of cover) {
				// The near face can be spotted even though targeting uses its centre.
				if (point.x === volume.x && point.y === volume.y) continue;
				const entry = hitVolumeFraction(origin, target, volume);
				if (entry !== undefined && (hit === undefined || entry < hit)) hit = entry;
			}
			if (hit === undefined && distanceSquared <= optics.reach ** 2 && across <= width) return 'lit';
			// Survey softens the edge by a fraction of a cell. Do not treat
			// those cells as live sight for contacts or transient effects.
			if (cellPadding > 0 && (hit === undefined || (1 - hit) * Math.sqrt(distanceSquared) <= cellPadding)) edge = true;
		}
		return edge ? 'edge' : undefined;
	};
	return { x, y, range, coverage, contains: function (point: Point) { return coverage(point) === 'lit'; } };
};
