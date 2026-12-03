import type { MissionMap } from './campaign-types';
import type { Point } from './simulation';

export const CONVOY_REQUIRED = 2;
export const CONVOY_SITES = ['Convoy dispatch', 'Freight junction', 'Landing yard'] as const;
export const CONVOY_RELEASE_RADIUS = 175;
const SPEED = 58;
const SPACING = 85;

export interface Hauler extends Point {
	id: number;
	hp: number;
	maxHp: number;
	heading: number;
	nextNode: number;
	delivered: boolean;
}
export interface ConvoyState {
	released: boolean;
	haulers: Hauler[];
}

// Each truck uses its own distance along the surveyed road. A disabled truck
// stays where it fell, while the rest of the column can still reach the yard.
const drive = function (hauler: Hauler, road: readonly Point[], metres: number) {
	while (metres > 0 && !hauler.delivered) {
		const next = road[hauler.nextNode];
		if (!next) { hauler.delivered = true; return; }
		const dx = next.x - hauler.x, dy = next.y - hauler.y;
		const distance = Math.hypot(dx, dy);
		if (distance > 0) hauler.heading = Math.atan2(dy, dx);
		if (distance > metres) {
			hauler.x += dx * metres / distance;
			hauler.y += dy * metres / distance;
			return;
		}
		hauler.x = next.x;
		hauler.y = next.y;
		hauler.nextNode++;
		hauler.delivered = hauler.nextNode === road.length;
		metres -= distance;
	}
};
export const createConvoy = function (map: MissionMap): ConvoyState {
	const road = map.convoyRoute, origin = road?.[0], next = road?.[1];
	if (!road || !origin || !next) throw new RangeError('Convoy escort requires a surveyed freight road');
	const heading = Math.atan2(next.y - origin.y, next.x - origin.x);
	const haulers = [2, 1, 0].map(function (offset, index): Hauler {
		const truck = { ...origin, id: -10 - index, hp: 100, maxHp: 100, heading, nextNode: 1, delivered: false };
		drive(truck, road, SPACING * offset);
		return truck;
	});
	return { released: false, haulers };
};
export const advanceConvoy = function (convoy: ConvoyState, road: readonly Point[], player: Point, dt: number) {
	const dispatch = road[0];
	if (!dispatch) return;
	if (!convoy.released) {
		if (Math.hypot(player.x - dispatch.x, player.y - dispatch.y) > CONVOY_RELEASE_RADIUS) return;
		convoy.released = true;
	}
	for (const hauler of convoy.haulers) if (hauler.hp > 0 && !hauler.delivered) drive(hauler, road, SPEED * dt);
};
export const liveHaulers = function (convoy: ConvoyState | undefined) {
	return convoy?.released ? convoy.haulers.filter(function (hauler) { return hauler.hp > 0 && !hauler.delivered; }) : [];
};
export const convoyGuardPoint = function (convoy: ConvoyState, slot: number): Point | undefined {
	const trucks = convoy.haulers.filter(function (hauler) { return hauler.hp > 0 && !hauler.delivered; });
	const truck = trucks[slot % trucks.length];
	if (!truck) return undefined;
	const side = slot % 2 === 0 ? 75 : -75;
	return { x: truck.x - Math.sin(truck.heading) * side, y: truck.y + Math.cos(truck.heading) * side };
};
export const drawConvoyRoute = function (ctx: CanvasRenderingContext2D, route: readonly Point[], project: (p: Point) => Point) {
	ctx.save(); ctx.strokeStyle = '#73e3c5'; ctx.lineWidth = 2.2; ctx.setLineDash([5, 2]);
	ctx.beginPath();
	for (const [index, point] of route.entries()) {
		const at = project(point);
		if (index === 0) ctx.moveTo(at.x, at.y);
		else ctx.lineTo(at.x, at.y);
	}
	ctx.stroke(); ctx.restore();
};
