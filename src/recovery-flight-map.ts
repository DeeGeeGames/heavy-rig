import { missionPickup, type MissionMap, type MissionRuntime } from './campaign-types';
import { recoveryFlightPlan, reserveFlightTime } from './recovery-reserve';
import type { Point } from './simulation';

export const showSurveyedPickup = function (mission: MissionRuntime) {
	return !mission.fieldPickup || mission.stage === 'extract' || mission.reserveFlight?.status === 'standby';
};

export const showReserveApproach = function (mission: MissionRuntime | undefined, time: number) {
	if (!mission) return false;
	const flight = mission.reserveFlight;
	return flight?.status === 'standby'
		|| flight?.status === 'inbound' && time < flight.dispatchedAt + reserveFlightTime(mission.map, missionPickup(mission));
};

// Link the reserve's actual entry edge to pickup on each map projection.
export const drawRecoveryFlightPath = function (ctx: CanvasRenderingContext2D, map: MissionMap, project: (point: Point) => Point, pickup = map.extraction) {
	const lead = recoveryFlightPlan(map, pickup)[0];
	if (!lead) return;
	const { start, arrival: end } = lead;
	const tx = start.x < 0 ? -start.x / (end.x - start.x) : start.x > map.width ? (map.width - start.x) / (end.x - start.x) : 0;
	const ty = start.y < 0 ? -start.y / (end.y - start.y) : start.y > map.height ? (map.height - start.y) / (end.y - start.y) : 0;
	const entry = Math.max(tx, ty);
	const edge = project({
		x: start.x + (end.x - start.x) * entry,
		y: start.y + (end.y - start.y) * entry,
	});
	const arrival = project(end);
	const dx = arrival.x - edge.x, dy = arrival.y - edge.y;
	ctx.save();
	ctx.strokeStyle = '#ff997f'; ctx.lineWidth = 1.6;
	ctx.setLineDash([4, 3]);
	ctx.beginPath(); ctx.moveTo(edge.x, edge.y); ctx.lineTo(arrival.x, arrival.y); ctx.stroke();
	ctx.setLineDash([]);
	ctx.translate(edge.x + dx * .25, edge.y + dy * .25);
	ctx.rotate(Math.atan2(dy, dx));
	ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(1, 0); ctx.lineTo(-5, 4); ctx.stroke();
	ctx.restore();
	return tx > ty ? (start.x < 0 ? 'west' : 'east') : (start.y < 0 ? 'north' : 'south');
};
