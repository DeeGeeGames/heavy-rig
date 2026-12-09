import type { MissionMap } from './campaign-types';
import { RIG_RADIUS } from './combat-spatial';
import { terrainPathClear, terrainPointClear, type ObstacleField } from './field-terrain';
import { findPickupLanding, flightClearanceFor, gradedLandingPad } from './landing-site';
import type { Point } from './simulation';

const rangeTo = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
const pickupCandidates = function* (map: MissionMap, from: Point, maxRange: number) {
	const bearing = Math.atan2(map.extraction.y - from.y, map.extraction.x - from.x);
	// Stay roughly one to two views away. Check alternate bearings rather than
	// making the player follow a nearby marker on the far side of a barrier.
	for (const range of [900, 1100, 700, 1300, 1500]) {
		if (range >= maxRange) continue;
		for (let i = 0; i < 24; i++) {
			const heading = bearing + Math.ceil(i / 2) * Math.PI / 12 * (i % 2 ? 1 : -1);
			yield { x: from.x + Math.cos(heading) * range, y: from.y + Math.sin(heading) * range };
		}
	}
};

const clearRally = function (map: MissionMap, field: ObstacleField, at: Point, margin: number) {
	return at.x >= margin && at.x <= map.width - margin && at.y >= margin && at.y <= map.height - margin
		&& terrainPointClear(field, at, margin);
};

// Survey one alternate near each likely objective completion area. Grading
// these limited footprints up front avoids moving terrain during a sortie.
type LandingPad = ReturnType<typeof gradedLandingPad>;

export const surveyFieldPickups = function (map: MissionMap, driveField: ObstacleField, landingField: ObstacleField, radius: number,
	keepTerrain: (pad: LandingPad) => boolean) {
	const clearance = flightClearanceFor(map.biome, map.terrain?.obstacles ?? []);
	const anchors = [map.objective, ...map.sites, map.drop];
	const sites: { at: Point; pad: LandingPad }[] = [];
	for (const anchor of new Set(anchors)) {
		if (rangeTo(anchor, map.extraction) <= 1050 && terrainPathClear(driveField, anchor, map.extraction, RIG_RADIUS)) continue;
		if (sites.some(function ({ at }) { return rangeTo(anchor, at) > 500 && rangeTo(anchor, at) < 1100
			&& terrainPathClear(driveField, anchor, at, RIG_RADIUS); })) continue;
		for (const at of pickupCandidates(map, anchor, Infinity)) {
			if (!clearRally(map, landingField, at, radius + RIG_RADIUS) || !terrainPathClear(driveField, anchor, at, RIG_RADIUS)) continue;
			const site = findPickupLanding(map, landingField, at, clearance);
			if (!site) continue;
			const pad = gradedLandingPad(site);
			if (keepTerrain(pad)) continue;
			sites.push({ at, pad });
			break;
		}
	}
	return sites;
};

export const nearbyFieldPickup = function (map: MissionMap, player: Point, radius: number, driveField: ObstacleField, landingField: ObstacleField): Point {
	const fallback = map.extraction;
	const fromFallback = rangeTo(fallback, player);
	const fallbackDirect = terrainPathClear(driveField, player, fallback, RIG_RADIUS);
	if (fallbackDirect && fromFallback <= 1050) return fallback;
	const clearance = flightClearanceFor(map.biome, map.terrain?.obstacles ?? []);
	const maxRange = fromFallback;
	const surveyed = (map.terrain?.elevation?.pickupSites ?? []).map(function (at) { return { at, range: rangeTo(at, player) }; })
		.filter(function ({ range }) { return range >= 500 && range <= 1500 && range < maxRange; })
		.sort(function (a, b) { return a.range - b.range; });
	const eligible = function (at: Point) {
		return terrainPathClear(driveField, player, at, RIG_RADIUS)
			&& clearRally(map, landingField, at, radius + RIG_RADIUS)
			&& findPickupLanding(map, landingField, at, clearance, map.terrain);
	};
	for (const { at } of surveyed) if (eligible(at)) return at;
	for (const at of pickupCandidates(map, player, maxRange)) if (eligible(at)) return at;
	return fallback;
};
