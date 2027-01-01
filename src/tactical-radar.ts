import { isFieldContact } from './enemy-perimeter';
import { enemySpotted, SEARCH_COLOR, type SearchWaypoint } from './battlefield-intel';
import { pointInSquadSight } from './battlefield-fog';
import { FIELD_ROAD_MARKINGS } from './field-terrain-3d';
import { isPriorityTarget, type missionStructures } from './missions';
import { ARENA, ENEMY_STATS, type ArtilleryStrike, type CombatStateView, type Point, type Unit } from './simulation';
import { drawTerrainContours } from './terrain-contours';
import { groundHeight } from './terrain-elevation';
import { drawTerrainObstacles } from './terrain-map-colors';
import { drawConvoyRoute } from './convoy';
import { drawRecoveryFlightPath, showReserveApproach, showSurveyedPickup } from './recovery-flight-map';
import { drawCommanderRoute } from './commander-transfer';
import { drawTacticalMapFog } from './tactical-map-fog';
import { fieldDiamond, fieldDisc, symbolInk } from './field-symbols';
import { missionPickup } from './campaign-types';

export const fieldContacts = function (state: CombatStateView) {
	const bounds = state.mission?.map ?? ARENA;
	return state.enemies.filter(function (enemy) { return enemy.hp > 0 && !enemy.batteryOffline && isFieldContact(enemy, bounds) && enemySpotted(state, enemy); });
};

export const spottedPosts = function (state: CombatStateView) {
	return state.mission?.routePosts?.filter(function (post) { return post.hp > 0 && !post.scenery && pointInSquadSight(state, post); }) ?? [];
};

interface RadarScene {
	enemies: readonly Unit[];
	structures: ReturnType<typeof missionStructures>;
	navigation: readonly { point: Point; color: string }[];
	search: readonly SearchWaypoint[];
	relay: Point | undefined;
	warnings: readonly Point[];
	strikes: readonly ArtilleryStrike[];
}

export const drawTacticalRadar = function (ctx: CanvasRenderingContext2D, state: CombatStateView, aim: Point, couchMode: boolean, { enemies, structures, navigation, search, relay, warnings, strikes }: RadarScene) {
	const { canvas } = ctx;
	const width = canvas.clientWidth;
	const height = canvas.clientHeight;
	if (width <= 2 || height <= 49) return;
	const dpr = Math.min(window.devicePixelRatio || 1, 2);
	const pixelWidth = Math.round(width * dpr);
	const pixelHeight = Math.round(height * dpr);
	if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
		canvas.width = pixelWidth;
		canvas.height = pixelHeight;
	}
	ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
	ctx.clearRect(0, 0, width, height);
	const w = width - 2, h = height - 49;
	const x = 1, y = 24;
	const mission = state.mission;
	ctx.fillStyle = symbolInk; ctx.fillRect(0, 0, width, height);
	ctx.fillStyle = '#8eeadd'; ctx.fillRect(0, 0, 3, y);
	ctx.font = `600 ${couchMode ? 14 : 11}px monospace`; ctx.textAlign = 'left'; ctx.fillStyle = '#e0fff4'; ctx.fillText('TACTICAL', x + 9, y - 8);
	ctx.textAlign = 'right'; ctx.fillStyle = '#8eeadd'; ctx.fillText('N ↑', x + w - 8, y - 8);
	ctx.fillStyle = '#1b302d'; ctx.fillRect(x, y, w, h);
	const bounds = mission?.map ?? ARENA;
	const point = function (value: Point) { return { x: x + value.x / bounds.width * w, y: y + value.y / bounds.height * h }; };
	const dot = function (value: Point, color: string, radius: number, outline = false) {
		const at = point(value);
		if (!outline) fieldDisc(ctx, at, radius + 1, symbolInk);
		fieldDisc(ctx, at, radius, color, outline);
	};
	ctx.save(); ctx.beginPath(); ctx.rect(x + 1, y + 1, w - 2, h - 2); ctx.clip();
	if (mission?.map.terrain) {
		drawTerrainContours(ctx, mission.map, x, y, w, h);
		drawTerrainObstacles(ctx, mission.map, x, y, w, h);
		for (const [i, road] of mission.map.terrain.roads.entries()) {
			ctx.strokeStyle = i === 0 ? FIELD_ROAD_MARKINGS.haul : FIELD_ROAD_MARKINGS.service;
			ctx.setLineDash(i === 0 ? [] : [3, 2]); ctx.beginPath();
			for (const [j, node] of road.entries()) { const p = point(node); if (j === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
			ctx.stroke();
		}
		ctx.setLineDash([]);
	}
	if (mission) drawTacticalMapFog(ctx, mission, state.time, x, y, w, h);
	ctx.fillStyle = '#8eeadd16';
	for (let i = 1; i < 4; i++) {
		ctx.fillRect(x + Math.round(w * i / 4), y, 1, h);
		ctx.fillRect(x, y + Math.round(h * i / 4), w, 1);
	}
	if (relay) dot(relay, '#91c5b8', 4, true);
	if (mission) {
		if (mission.stage === 'active' && mission.map.commanderRoute) drawCommanderRoute(ctx, mission.map.commanderRoute, point);
		if (mission.map.convoyRoute) {
			drawConvoyRoute(ctx, mission.map.convoyRoute, point);
			for (const truck of mission.convoy?.haulers ?? []) dot(truck, truck.hp <= 0 ? '#c9836b' : '#a7ffdd', 3);
		}
		if (mission.reserveFlight && showSurveyedPickup(mission)) {
			const pickup = missionPickup(mission);
			if (showReserveApproach(mission, state.time)) drawRecoveryFlightPath(ctx, mission.map, point, pickup);
			dot(pickup, '#b9f5ca', 4, true);
		}
		for (const { body } of structures) {
			const operationColor = mission.reserveFlight ? '#f1b398' : '#ffd199';
			const color = !pointInSquadSight(state, body) ? '#a5b6ac' : body.hp > 0 ? operationColor : '#829c99';
			if (mission.reserveFlight) {
				const at = point(body);
				ctx.strokeStyle = color; ctx.lineWidth = 1;
				ctx.strokeRect(Math.round(at.x) - 2.5, Math.round(at.y) - 2.5, 6, 6);
			} else dot(body, color, 4, true);
		}
		for (const site of mission.captureSites ?? []) dot(site, site.complete ? '#b9f5ca' : '#ffd199', 4, true);
		dot(mission.map.drop, '#a5b6ac', 3, true);
		for (const entry of navigation) dot(entry.point, entry.color, 6, true);
	}
	for (const waypoint of search) {
		const at = point(waypoint.point);
		fieldDisc(ctx, at, 4, symbolInk);
		fieldDiamond(ctx, at, 4, SEARCH_COLOR, 1);
	}
	const p = point(state.player); const a = point(aim);
	ctx.strokeStyle = '#c9d9c04d'; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(a.x, a.y); ctx.stroke();
	for (const mate of state.squadmates) {
		const at = point(mate);
		const left = Math.round(at.x) - 2, top = Math.round(at.y) - 2;
		ctx.fillStyle = symbolInk; ctx.fillRect(left - 1, top - 1, 7, 7);
		ctx.fillStyle = mate.hp > 0 ? '#8eeadd' : '#a8bcc0'; ctx.fillRect(left, top, 5, 5);
		if (mate.hp <= 0) { ctx.fillStyle = symbolInk; ctx.fillRect(left + 1, top + 1, 3, 3); }
	}
	const posts = spottedPosts(state);
	for (const post of posts) dot(post, post.kind === 'radio' ? '#ffcf6b' : '#e78a5f', 1.5);
	for (const enemy of enemies) {
		const priority = isPriorityTarget(state, enemy);
		const airborne = ENEMY_STATS[enemy.kind].elevation > 42;
		dot(enemy, priority ? '#ffd6a7' : airborne ? '#ffb694' : '#ff9268', priority ? 4 : enemy.heavy ? 3 : 2, airborne);
	}
	// Keep the pilot visible in a tight formation even when contacts share a map cell.
	ctx.save(); ctx.translate(Math.round(p.x), Math.round(p.y)); ctx.rotate(state.player.angle);
	ctx.fillStyle = '#fff1ba'; ctx.strokeStyle = symbolInk; ctx.lineWidth = 2;
	ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(-3, -4); ctx.lineTo(-1, 0); ctx.lineTo(-3, 4); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
	for (const warning of warnings) dot(warning, '#e5a46f', 4, true);
	for (const strike of strikes) dot(strike, strike.friendly ? '#94ebe4' : '#ff8154', strike.radius / bounds.width * w, true);
	ctx.restore();
	ctx.font = `${couchMode ? 14 : 11}px monospace`; ctx.textAlign = 'left'; ctx.fillStyle = '#91a9a3'; ctx.fillText(`${String(enemies.length + posts.length).padStart(2, '0')} CONTACTS`, x + 9, y + h + 15);
	if (mission?.map.terrain?.elevation) {
		ctx.textAlign = 'right'; ctx.fillText(`ALT ${Math.round(groundHeight(mission.map.terrain, state.player))} M`, x + w - 9, y + h + 15);
	}
};
