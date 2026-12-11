import { missionPickup, type MissionMap, type MissionRuntime } from './campaign-types';
import { terrainPathClear } from './field-terrain';
import { sceneryFlightBounds } from './scenery-flight';
import type { Point } from './simulation';
import { VEHICLE_ALTITUDE } from './vehicle-dimensions';

const formationOffsets = [-60, 60] as const;
export const RESERVE_HELICOPTERS = formationOffsets.length;
export const TRANSMITTER_HP = 84;
export const RESERVE_FLIGHT_SPEED = 105;
export const RESERVE_FLIGHT_ETA = 7;
export const RESERVE_TITLE = 'Recover the alarmed cache';
export const RESERVE_BRIEFING = `Hold the cache for five seconds. Destroy the transmitter before the copy finishes to ground two helicopters and let your ship look for a closer pickup. Leave it online and you must use the marked perimeter pad. The flight reaches it in ${RESERVE_FLIGHT_ETA} seconds.`;

// Generated alarm pads are at the perimeter. A supplied field can have a
// deeper extraction zone. Give its flight enough time to enter from outside.
export const reserveFlightTime = function (map: MissionMap, pickup = map.extraction) {
	const nearestEdge = Math.min(pickup.x, pickup.y, map.width - pickup.x, map.height - pickup.y);
	return Math.max(RESERVE_FLIGHT_ETA, Math.ceil((nearestEdge + 100) / RESERVE_FLIGHT_SPEED));
};

interface FlightLeg { start: Point; arrival: Point }
const flightPlans = new WeakMap<MissionMap, { extraction: Point; legs: readonly FlightLeg[] }>();

export const recoveryFlightPlan = function (map: MissionMap, extraction = map.extraction): readonly FlightLeg[] {
	const known = flightPlans.get(map);
	if (known?.extraction === extraction) return known.legs;
	const { objective, width, height } = map;
	const bearing = Math.atan2(objective.y - extraction.y, objective.x - extraction.x);
	const distance = RESERVE_FLIGHT_SPEED * reserveFlightTime(map, extraction);
	const terrain = { obstacles: (map.terrain?.obstacles ?? []).map(sceneryFlightBounds).filter(function (feature) {
		return feature.height >= VEHICLE_ALTITUDE.helicopter - 10;
	}) };
	const outside = function (point: Point) { return Math.max(-point.x, point.x - width, -point.y, point.y - height); };
	// Bring the flight onto the map early. Both rotors need a clear corridor to pickup.
	const approaches = Array.from({ length: 72 }, function (_, i) {
		const angle = bearing + i * Math.PI / 36, dx = Math.cos(angle), dy = Math.sin(angle);
		const legs = formationOffsets.map(function (offset) {
			const arrival = { x: extraction.x - dy * offset, y: extraction.y + dx * offset };
			return { arrival, start: { x: arrival.x + dx * distance, y: arrival.y + dy * distance } };
		});
		const margin = Math.min(...legs.map(function (leg) { return outside(leg.start); }));
		return { legs, margin };
	}).filter(function (approach) { return approach.margin >= 65; })
		.sort(function (a, b) { return Math.abs(a.margin - 120) - Math.abs(b.margin - 120); });
	const best = approaches.find(function ({ legs }) {
		return legs.every(function (leg) { return terrainPathClear(terrain, leg.start, leg.arrival, 36); });
	}) ?? approaches[0];
	if (!best) throw new RangeError('Recovery pickup is too far from the field perimeter');
	flightPlans.set(map, { extraction, legs: best.legs });
	return best.legs;
};

export const reserveFlightStatus = function (mission: MissionRuntime, time: number): string {
	const flight = mission.reserveFlight;
	if (!flight) return '';
	switch (flight.status) {
		case 'standby': return 'Transmitter online';
		case 'grounded': return 'Reserve flight grounded';
		case 'eliminated': return 'Reserve flight eliminated';
		case 'inbound': {
			const remaining = Math.ceil(reserveFlightTime(mission.map, missionPickup(mission)) - (time - flight.dispatchedAt));
			return remaining > 0 ? `Reserve inbound · pickup ETA ${remaining}s` : 'Reserve flight at pickup';
		}
	}
};
