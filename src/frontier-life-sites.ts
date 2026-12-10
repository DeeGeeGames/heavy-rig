import { barrierPoint, barrierSections, interpolateSection } from './barrier-shape';
import { aircraftGroundClearance } from './combat-spatial';
import type { MissionMap } from './campaign-types';
import { terrainPathClear, terrainPointClear, type FieldTerrain, type TerrainObstacle } from './field-terrain';
import type { Point } from './simulation';
import { groundHeight, groundNormal } from './terrain-elevation';

interface Segment { readonly start: Point; readonly end: Point; readonly route: number; readonly length: number }
type FieldMap = MissionMap & { terrain: FieldTerrain };
export type LinePoint = (along: number, verge: number) => Point;

export const distance = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };

const segments = function (routes: readonly (readonly Point[])[]) {
	return routes.flatMap(function (road, route) {
		return road.flatMap(function (end, i): Segment[] {
			const start = road[i - 1];
			if (!start) return [];
			const length = distance(start, end);
			return length > 0 ? [{ start, end, route, length }] : [];
		});
	});
};

const distanceToSegment = function (point: Point, { start, end, length }: Segment) {
	const dx = end.x - start.x, dy = end.y - start.y;
	const t = Math.min(1, Math.max(0, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (length * length)));
	return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
};

const reserved = function (map: FieldMap, zoneMargin: number, pickupMargin: number) {
	return [
		{ at: map.drop, clearance: zoneMargin }, { at: map.extraction, clearance: zoneMargin },
		...map.sites.map(function (at) { return { at, clearance: 235 }; }),
		{ at: map.objective, clearance: 260 },
		...(map.terrain.elevation?.pickupSites ?? []).map(function (at) { return { at, clearance: pickupMargin }; }),
		...(map.defenseApproach?.staging ?? []).map(function (at) { return { at, clearance: zoneMargin }; }),
	];
};

const mapEdgeClear = function (map: FieldMap, point: Point, margin: number) {
	return point.x > margin && point.x < map.width - margin && point.y > margin && point.y < map.height - margin;
};

const specialLanes = function (map: FieldMap) {
	return segments([map.convoyRoute ?? [], map.commanderRoute?.stops ?? [],
		map.rigBay ? [map.rigBay.gate, map.drop] : []]);
};

export interface WaterMainSite {
	readonly origin: Point;
	readonly at: LinePoint;
	readonly span: number;
	readonly side: number;
}

const waterMainRoute = [[-327, 105], [-174, 105], [-97, 158], [76, 158], [155, 102], [327, 102]] as const;

export const waterVerge = function (along: number) {
	// The pipe doglegs out into the verge, then returns to the same shoulder.
	for (const [i, [x, depth]] of waterMainRoute.entries()) {
		const previous = waterMainRoute[i - 1];
		if (along > x || !previous) continue;
		const [start, verge] = previous;
		return verge + (depth - verge) * (along - start) / (x - start);
	}
	return waterMainRoute[5][1];
};

export const waterMainSite = function (map: FieldMap): WaterMainSite | undefined {
	const roads = segments(map.terrain.roads);
	const reservedPoints = reserved(map, 670, 510), corridors = specialLanes(map);
	// Favour the long service leg of a working haul network, but require an
	// uninterrupted shoulder and leave both junctions clear. A bad fit costs
	// nothing to the road layout or to navigation.
	const routes = roads.filter(function (road) { return road.length >= 540; }).sort(function (a, b) {
		return (Number(b.route === 1) - Number(a.route === 1)) || b.length - a.length;
	});
	const site = map.terrain.site;
	const objectiveFootprint = { obstacles: site ? [site] : [] };
	const landmarks = map.landmarks.filter(function (mark) { return mark.kind === 'depot'; });
	const clear = function (point: Point) {
		return mapEdgeClear(map, point, 110)
			&& reservedPoints.every(function ({ at, clearance }) { return distance(point, at) >= clearance; })
			&& roads.every(function (road) { return distanceToSegment(point, road) > (road.route === 0 ? 78 : 69); })
			&& corridors.every(function (road) { return distanceToSegment(point, road) > 105; })
			&& terrainPointClear(objectiveFootprint, point, 45)
			&& landmarks.every(function (mark) { return distance(point, mark) > mark.radius + 20; });
	};
	for (const { start, end, length } of routes) {
		const dx = (end.x - start.x) / length, dy = (end.y - start.y) / length;
		const direction = Math.abs(dx) >= Math.abs(dy) ? Math.sign(dx) : -Math.sign(dy);
		const east = { x: dx * direction, y: dy * direction };
		const span = Math.min(1, (length - 190) / 654);
		for (const t of [.535, .37, .69]) for (const side of [-1, 1]) {
			const origin = { x: start.x + dx * length * t, y: start.y + dy * length * t };
			const at: LinePoint = function (along, verge) {
				return { x: origin.x + along * east.x - verge * east.y, y: origin.y + along * east.y + verge * east.x };
			};
			const controls = waterMainRoute.map(function ([along, verge]) {
				return at(along * span, side * verge);
			});
			const qualifies = controls.every(function (point, i) {
				const previous = controls[i - 1];
				if (!previous) return clear(point);
				if (!terrainPathClear(map.terrain, previous, point, 22)) return false;
				for (let n = 1; n <= 8; n++) {
					const at = { x: previous.x + (point.x - previous.x) * n / 8, y: previous.y + (point.y - previous.y) * n / 8 };
					if (!clear(at) || groundNormal(map.terrain, at).elevation < .89) return false;
				}
				return true;
			});
			if (qualifies) return { origin: at(0, side * 158), at, span, side };
		}
	}
	return undefined;
};

export const steamVentSite = function (map: FieldMap): Point | undefined {
	const roads = segments(map.terrain.roads), lanes = specialLanes(map);
	const reservedPoints = reserved(map, 400, 310);
	const cuts = map.terrain.obstacles.filter(function (o) { return o.kind === 'fissure' && (o.sections?.length ?? 0) >= 2; });
	// Pick one accessible cut and keep the plume clear of road crossings.
	const center = { x: map.width / 2, y: map.height / 2 };
	cuts.sort(function (a, b) { return distance(a, center) - distance(b, center); });
	for (const cut of cuts) {
		const rows = barrierSections(cut), first = rows[0], last = rows.at(-1);
		if (!first || !last || last.along - first.along < 520) continue;
		const cover = { obstacles: map.terrain.obstacles.filter(function (o) { return o !== cut; }) };
		for (const t of [.288, .66, .5, .18, .81]) {
			const along = first.along + (last.along - first.along) * t;
			// The crane, when present, sits near the end of a road crossing.
			if (along - first.along < 260 || last.along - along < 260) continue;
			const row = interpolateSection(rows, along);
			if (row.high - row.low < 62) continue;
			const at = barrierPoint(cut, along, row.low + (row.high - row.low) * .362);
			if (!mapEdgeClear(map, at, 145) || !terrainPointClear(cover, at, 45)
				|| reservedPoints.some(function ({ at: site, clearance }) { return distance(at, site) < clearance; })
				|| [...roads, ...lanes].some(function (road) { return distanceToSegment(at, road) < 120; })) continue;
			return at;
		}
	}
	return undefined;
};

// Aircraft already route around a shed whose roof reaches their cruising band.
// Keep its rooftop receiver below the belly of every aircraft that can overfly it.
export const listeningPostHeadroom = function (shed: TerrainObstacle) {
	const helicopter = aircraftGroundClearance('helicopter'), vtol = aircraftGroundClearance('vtol');
	const ceiling = shed.height < helicopter ? helicopter : shed.height < vtol ? vtol : Infinity;
	return ceiling - shed.height - 4;
};

export const listeningPostSite = function (map: FieldMap): TerrainObstacle | undefined {
	const roads = segments(map.terrain.roads);
	const reservedPoints = reserved(map, 1500, 1230), lanes = specialLanes(map);
	const compoundBuildings = new Set(map.terrain.compounds?.flatMap(function (compound) { return compound.buildings; }));
	const distanceToRoad = function (candidate: TerrainObstacle) {
		return Math.min(Infinity, ...roads.map(function (road) { return distanceToSegment(candidate, road); }));
	};
	return map.terrain.obstacles.filter(function (shed) {
		if (shed.kind !== 'shed' || shed.height < 62 || listeningPostHeadroom(shed) < 14 || Math.min(shed.width, shed.depth) < 85 || compoundBuildings.has(shed)
			|| !mapEdgeClear(map, shed, 280) || reservedPoints.some(function ({ at, clearance }) { return distance(shed, at) < clearance; })
			|| lanes.some(function (lane) { return distanceToSegment(shed, lane) < 250; })
			|| map.terrain.site && distance(shed, map.terrain.site) < Math.hypot(map.terrain.site.width, map.terrain.site.depth) / 2 + 65) return false;
		const nearRoad = distanceToRoad(shed);
		if (nearRoad < Math.min(shed.width, shed.depth) / 2 + 65 || nearRoad > 640) return false;
		// The lattice and dish stay over the surveyed roof. Leave enough room in
		// the lee for the drifting snow to turn without flowing through another building.
		const lee = { x: shed.x + 145, y: shed.y - 19 };
		const cover = { obstacles: map.terrain.obstacles.filter(function (o) { return o !== shed; }) };
		return terrainPointClear(cover, lee, 85) && Math.abs(groundHeight(map.terrain, lee) - groundHeight(map.terrain, shed)) < 30;
	}).sort(function (a, b) { return distanceToRoad(a) - distanceToRoad(b); })[0];
};
