import type { MissionTier } from './reputation';
import type { MissionRuntime } from './campaign-types';
import { terrainPathClear, type TerrainObstacle } from './field-terrain';
import { sceneryFlightBounds } from './scenery-flight';
import type { Point, Unit } from './simulation';
import { VEHICLE_ALTITUDE } from './vehicle-dimensions';
import { isEnemyMech, slideAlongRigs } from './rig-contact';
import { getFrame } from './frames';
import { restartSeconds, rigDriveFactor } from './rig-armor';

export const TRANSFER_TITLE = 'Intercept the commander in transit';
const DEPARTURE_SECONDS = 10;

export const transferBriefing = function (tier: MissionTier) {
	const target = tier === 1 ? 'command helicopter' : tier === 2 ? 'command tank' : 'command rig';
	return `The ${target} departs the motor pool ${DEPARTURE_SECONDS} seconds after touchdown. Catch it there or intercept it at the marked crossing. If it gets through, destroy it at the receiving garrison. Reach pickup to collect the full fee.`;
};

interface ScheduledPoint extends Point { readonly time: number }
export interface CommanderRoute {
	readonly departure: ScheduledPoint;
	readonly crossing: ScheduledPoint;
	readonly destination: ScheduledPoint;
	readonly stops: readonly ScheduledPoint[];
	readonly speed: number;
}

export const commanderRouteTime = function (mission: MissionRuntime, time: number) {
	return time - (mission.commanderTransferDelay ?? 0);
};

export const planCommanderTransfer = function (tier: MissionTier, depot: Point, bend: Point, nearBank: Point, farBank: Point, garrison: Point): CommanderRoute {
	const speed = tier === 1 ? 95 : tier === 2 ? 32 : tier <= 4 ? 80 : tier <= 6 ? 64 : 52;
	const next = function (from: ScheduledPoint, to: Point): ScheduledPoint {
		return { ...to, time: from.time + Math.hypot(to.x - from.x, to.y - from.y) / speed };
	};
	const departure = { ...depot, time: DEPARTURE_SECONDS };
	const turn = next(departure, bend);
	const entry = next(turn, nearBank);
	const crossing = next(entry, { x: (nearBank.x + farBank.x) / 2, y: (nearBank.y + farBank.y) / 2 });
	const exit = next(crossing, farBank), destination = next(exit, garrison);
	return { departure, crossing, destination, stops: [departure, turn, entry, crossing, exit, destination], speed };
};

// The survey and fixed-step movement follow the same timetable on a reserved road.
const transferPosition = function (route: CommanderRoute, time: number) {
	const now = Math.min(time, route.destination.time);
	let previous = route.departure;
	for (const stop of route.stops) {
		if (stop.time <= previous.time) continue;
		if (now <= stop.time) {
			const fraction = Math.max(0, (now - previous.time) / (stop.time - previous.time));
			return { x: previous.x + (stop.x - previous.x) * fraction, y: previous.y + (stop.y - previous.y) * fraction,
				heading: Math.atan2(stop.y - previous.y, stop.x - previous.x), speed: now > route.departure.time && now < route.destination.time ? route.speed : 0 };
		}
		previous = stop;
	}
	return { x: route.destination.x, y: route.destination.y, heading: Math.atan2(route.destination.y - route.crossing.y, route.destination.x - route.crossing.x), speed: 0 };
};

export const transferAirspaceClear = function (route: CommanderRoute, obstacle: TerrainObstacle) {
	const swept = sceneryFlightBounds(obstacle);
	if (swept === obstacle || swept.height < VEHICLE_ALTITUDE.helicopter - 10) return true;
	const field = { obstacles: [swept] };
	return route.stops.every(function (at, i) {
		const previous = route.stops[i - 1];
		return !previous || terrainPathClear(field, previous, at, 36);
	});
};

export const moveTransferringCommander = function (enemy: Unit, route: CommanderRoute, time: number, speedMultiplier: number, dt: number, blockers: readonly Point[]) {
	const at = transferPosition(route, time);
	const previous = transferPosition(route, time - dt * speedMultiplier);
	if (isEnemyMech(enemy) && slideAlongRigs(previous, at, blockers, enemy) !== at) {
		if (enemy.catalog) enemy.catalog.speed = enemy.catalog.motorSpeed = enemy.catalog.throttle = 0;
		return false;
	}
	enemy.x = at.x; enemy.y = at.y; enemy.hullAngle = at.heading;
	if (!enemy.engaged) enemy.angle = at.heading;
	if (enemy.catalog) {
		enemy.catalog.speed = at.speed * speedMultiplier; enemy.catalog.motorSpeed = enemy.catalog.speed;
		enemy.catalog.throttle = at.speed > 0 ? 1 : 0;
	}
	return true;
};

const arrivalSeconds = function (remaining: number, commander?: Unit) {
	if (!commander?.catalog) return Math.ceil(remaining);
	const driving = remaining / rigDriveFactor(commander);
	const reactor = commander.reactor;
	if (!reactor?.overheated) return Math.ceil(driving);
	return Math.ceil(driving + restartSeconds(commander, reactor.heat, getFrame(commander.catalog.frameId).cooling));
};

export const transferObjective = function (route: CommanderRoute, time: number, commander?: Unit) {
	if (time < route.departure.time) return `Intercept the commander · Motor pool departure in ${Math.ceil(route.departure.time - time)}s`;
	if (time < route.crossing.time) return `Commander in transit · Crossing in ~${arrivalSeconds(route.crossing.time - time, commander)}s`;
	if (time < route.destination.time) return `Commander past crossing · Garrison in ~${arrivalSeconds(route.destination.time - time, commander)}s`;
	return 'Commander reached garrison · Destroy the priority target';
};

export const drawCommanderRoute = function (ctx: CanvasRenderingContext2D, route: CommanderRoute, project: (p: Point) => Point) {
	ctx.save();
	ctx.strokeStyle = '#ffd199'; ctx.lineWidth = 1.8; ctx.setLineDash([4, 3]);
	ctx.beginPath();
	for (const [index, stop] of route.stops.entries()) {
		const at = project(stop);
		if (index === 0) ctx.moveTo(at.x, at.y); else ctx.lineTo(at.x, at.y);
	}
	ctx.stroke(); ctx.setLineDash([]);
	const crossing = project(route.crossing), before = project(route.departure), after = project(route.destination);
	ctx.translate(crossing.x, crossing.y); ctx.rotate(Math.atan2(after.y - before.y, after.x - before.x));
	ctx.beginPath(); ctx.moveTo(-4, -4); ctx.lineTo(2, 0); ctx.lineTo(-4, 4); ctx.stroke();
	ctx.restore();
};
