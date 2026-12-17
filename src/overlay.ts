import { chargeProgress, type DuelPilot } from './duel-maneuver';
import { HEAT_LOCK, HEAT_RECOVERY, usableMount, type ReactorState } from './combat-resources';
import { restartSeconds, sectionArcs, type RigArmor } from './rig-armor';
import { BASTION_PLATE_HALF_ARC, SPECTER_MARK_SECONDS, hasBastionPlate, mortarInRange, mortarProfile } from './frame-tactics';
import { ARTILLERY_TARGETING_SECONDS } from './artillery';
import { pendingSearchWaypoints, SEARCH_COLOR, type SearchWaypoint } from './battlefield-intel';
import { pointInSquadSight } from './battlefield-fog';
import type { OrthographicCamera, Vector3 } from 'three';
import { inFiringArc } from './torso-arc';
import { getWeapon, withinWeaponRange } from './arsenal';
import { mechScale, type Gaits } from './gait';
import { toScreen } from './projection-3d';
import { groundHeight } from './terrain-elevation';
import { ARENA, isEnemyMech, playerFiringSolution, artilleryAimStatus, missileTracking, insideMissileMinimumRange, distance, ENEMY_STATS, getEnemyDefense, isJammed, surveyed, targetMarked, type AimPoint, type Point, type CombatStateView, type Unit } from './simulation';
import { isPriorityTarget, missionStructures, EXTRACTION_RADIUS, EXTRACTION_SECONDS, RECOVERY_SECONDS, BEACON_SECONDS } from './missions';
import { missionFacilityName, missionSiteName } from './mission-site-labels';
import { drawTacticalRadar, fieldContacts } from './tactical-radar';
import { BROOD_VOLUMES, isFixedEmplacement, playerVolume, siloTargetElevation, type BroodKind } from './combat-spatial';
import { getFrame, type FrameId } from './frames';
import { commanderRouteTime } from './commander-transfer';
import { missionPickup } from './campaign-types';

export interface ScreenRect { left: number; right: number; top: number; bottom: number }
export const targetElevation = function (target: Point & { catalog?: { frameId: FrameId }; silo?: { deployment: number }; brood?: BroodKind }): number {
	if (target.brood) return BROOD_VOLUMES[target.brood].halfHeight;
	if (target.silo) return siloTargetElevation(target.silo.deployment);
	if (target.catalog) return playerVolume(target, target.catalog.frameId).elevation;
	if (!('kind' in target)) return 45;
	const kind = target.kind;
	return kind === 'helicopter' || kind === 'vtol' || kind === 'tank' || kind === 'artillery' ? ENEMY_STATS[kind].elevation : 45;
};
const indicatorElevation = function (enemy: Unit) {
	return enemy.catalog || enemy.silo || enemy.brood ? targetElevation(enemy) : ENEMY_STATS[enemy.kind].elevation;
};
export interface OverlayOptions {
	chargingMuzzles?: ReadonlyMap<number, readonly Vector3[]> | undefined;
	enemyLabelHeights?: ReadonlyMap<number, number>;
	squadmateLabelHeights?: ReadonlyMap<string, number>;
	obstructions?: readonly ScreenRect[];
	radar?: CanvasRenderingContext2D | null | undefined;
	gaits: Gaits;
	camera: OrthographicCamera;
	couchMode?: boolean;
	showIndicatorInfo: boolean;
	armorHit?: number;
	armorHitHeight?: number;
	relayHit?: number;
}

export const edgeMarker = function (point: Point, width: number, height: number, obstructions: readonly ScreenRect[] = []): { point: Point; angle: number } | undefined {
	const left = Math.min(45, width / 2); const right = width - left;
	const top = Math.min(80, height / 2); const bottom = Math.max(top, height - 130);
	const padded = obstructions.map(function (rect) { return { left: rect.left - 18, right: rect.right + 18, top: rect.top - 32, bottom: rect.bottom + 18 }; });
	if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom && !padded.some(function (rect) { return point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom; })) return undefined;
	const preferred = { x: width / 2, y: Math.max(top, Math.min(bottom, height * 0.52)) };
	const blocked = function (candidate: Point) { return padded.some(function (rect) { return candidate.x >= rect.left && candidate.x <= rect.right && candidate.y >= rect.top && candidate.y <= rect.bottom; }); };
	const origins = [preferred, ...padded.map(function (rect) { return { x: preferred.x, y: Math.max(top, Math.min(bottom, rect.top - 1)) }; }), { x: preferred.x, y: top }];
	let origin = origins.find(function (candidate) { return !blocked(candidate); });
	if (!origin) {
		// A short cockpit can cover the full center line. Find the nearest open
		// interval to either side, then project the same ray through that opening.
		const columns = [left, right, ...padded.flatMap(function (rect) { return [rect.left - 1, rect.right + 1]; })]
			.filter(function (x) { return x >= left && x <= right; })
			.sort(function (a, b) { return Math.abs(a - preferred.x) - Math.abs(b - preferred.x); });
		const rows = [preferred.y, top, bottom, ...padded.flatMap(function (rect) { return [rect.top - 1, rect.bottom + 1]; })];
		for (const y of rows) {
			if (y < top || y > bottom) continue;
			const x = columns.find(function (column) { return !blocked({ x: column, y }); });
			if (x !== undefined) { origin = { x, y }; break; }
		}
		if (!origin) return undefined;
	}
	const dx = point.x - origin.x; const dy = point.y - origin.y;
	if (dx === 0 && dy === 0) return undefined;
	const horizontal = dx > 0 ? (right - origin.x) / dx : dx < 0 ? (left - origin.x) / dx : Infinity;
	const vertical = dy > 0 ? (bottom - origin.y) / dy : dy < 0 ? (top - origin.y) / dy : Infinity;
	let factor = Math.max(0, Math.min(horizontal, vertical));
	for (const rect of padded) {
		if ((dx === 0 && (origin.x < rect.left || origin.x > rect.right)) || (dy === 0 && (origin.y < rect.top || origin.y > rect.bottom))) continue;
		const tx = dx === 0 ? [-Infinity, Infinity] : [(rect.left - origin.x) / dx, (rect.right - origin.x) / dx];
		const ty = dy === 0 ? [-Infinity, Infinity] : [(rect.top - origin.y) / dy, (rect.bottom - origin.y) / dy];
		const entry = Math.max(Math.min(...tx), Math.min(...ty));
		const exit = Math.min(Math.max(...tx), Math.max(...ty));
		if (entry > 0 && entry <= exit) factor = Math.min(factor, entry);
	}
	return { point: { x: origin.x + dx * factor, y: origin.y + dy * factor }, angle: Math.atan2(dy, dx) };
};

// Sites in similar directions can land on the same edge pixel. Keep their
// bearings but make room for both the arrow and its detail label.
const placeObjectiveMarker = function (anchor: Point, width: number, height: number, halfLabel: number, obstructions: readonly ScreenRect[], placed: ScreenRect[]) {
	const halfWidth = Math.max(14, halfLabel + 5);
	const bottom = halfLabel ? 33 : 14;
	const rectAt = function ({ x, y }: Point): ScreenRect {
		return { left: x - halfWidth, right: x + halfWidth, top: y - 14, bottom: y + bottom };
	};
	const available = function (rect: ScreenRect) {
		const overlaps = function (other: ScreenRect) {
			return rect.left < other.right && rect.right > other.left && rect.top < other.bottom && rect.bottom > other.top;
		};
		return rect.left >= 4 && rect.right <= width - 4 && rect.top >= 4 && rect.bottom <= height - 4
			&& !obstructions.some(overlaps) && !placed.some(overlaps);
	};
	const original = rectAt(anchor);
	if (available(original)) { placed.push(original); return anchor; }
	let nearest: Point | undefined;
	let distanceSquared = Infinity;
	const offsets = [0, -1, 1, -2, 2];
	for (const row of offsets) for (const column of offsets) {
		const x = Math.max(halfWidth + 4, Math.min(width - halfWidth - 4, anchor.x + column * halfWidth * 2));
		const y = anchor.y + row * (14 + bottom);
		const shift = (x - anchor.x) ** 2 + (y - anchor.y) ** 2;
		if (shift >= distanceSquared || !available(rectAt({ x, y }))) continue;
		nearest = { x, y }; distanceSquared = shift;
	}
	placed.push(nearest ? rectAt(nearest) : original);
	return nearest ?? anchor;
};

// Keep the existing presentation helper signature for callers. Guidance follows selection.
const hasMissileLock = function (state: CombatStateView, id: number) {
	return state.player.targetId === id && state.player.missileLock?.targetId === id && state.player.missileLock.progress >= 1 - 1e-9;
};
export const targetSolution = function (state: CombatStateView, target: Unit, aim: AimPoint): { guided: boolean; inRange: boolean } {
	const range = distance(target, state.player);
	const directRange = 'elevation' in aim ? distance(aim, state.player) : range;
	const guided = !insideMissileMinimumRange(range) && missileTracking(state, target.id) === 'TRACKING' && hasMissileLock(state, target.id);
	return { guided, inRange: state.loadout.some(function (mount, index) {
		if (!usableMount(mount)) return false;
		if (mortarProfile(state.frame, mount.slot ?? index)) return mortarInRange(directRange);
		const weapon = getWeapon(mount.weapon);
		if (weapon.kind === 'missile') return withinWeaponRange(range, weapon.range) && !insideMissileMinimumRange(range);
		return withinWeaponRange(directRange, weapon.range);
	}) };
};

const getWeaponFeedback = function (state: CombatStateView, target: Point, id: number, aim: AimPoint): string {
	const solutions = playerFiringSolution(state, id, aim);
	const clear = solutions.filter(function (item) { return item.status === 'READY' || item.status === 'CHARGE' || item.status === 'FIRING'; }).length;
	const text = clear ? `${clear}/${solutions.length} READY` : '';
	const tracking = missileTracking(state, id);
	if (tracking === 'TRACKING' && !insideMissileMinimumRange(distance(state.player, target))) {
		const label = hasMissileLock(state, id) ? 'LOCKED' : 'ACQUIRING';
		return text ? `${text} · ${label}` : label;
	}
	if (text) return text;
	const status = solutions[0]?.status;
	if (status === 'ARC') return 'OUT OF ARC';
	if (status === 'MIN') return 'TOO CLOSE';
	if (status === 'FAR') return 'OUT OF RANGE';
	if (status === 'COVER') return 'BLOCKED';
	if (status === 'TRACK') return 'ALIGNING';
	return status ?? 'NO WEAPONS';
};

interface MissionNavigation { point: Point; label: string; color: string; search?: true; showInView?: boolean }
const closestPoint = function <T>(player: Point, values: readonly T[], pointOf: (entry: T) => Point): T | undefined {
	return values.reduce<T | undefined>(function (nearest, value) {
		return !nearest || distance(pointOf(value), player) < distance(pointOf(nearest), player) ? value : nearest;
	}, undefined);
};
const nearestSearch = function (player: Point, search: readonly SearchWaypoint[]) {
	return closestPoint(player, search, function (waypoint) { return waypoint.point; });
};
const searchNavigation = function (waypoint: SearchWaypoint): MissionNavigation {
	return { point: waypoint.point, label: `SCOUT ${waypoint.number}`, color: SEARCH_COLOR, search: true };
};
export const missionNavigations = function (state: CombatStateView, enemies = fieldContacts(state), search = pendingSearchWaypoints(state)): MissionNavigation[] {
	const mission = state.mission; if (!mission) return [];
	if (mission.map.rigBay?.kind === 'interior') {
		if (mission.bayExitOpen) return [{ point: mission.map.extraction, label: 'BAY EXIT', color: '#b9f5ca' }];
		if (mission.bayReturnToPad) return [{ point: mission.map.drop, label: 'START PAD', color: '#b9f5ca' }];
		if (enemies.length) return [{ point: mission.map.objective, label: 'MOTOR POOL', color: '#ffd199' }];
		return [];
	}
	if (mission.stage === 'extract') return [{ point: missionPickup(mission), label: 'EXTRACT', color: '#b9f5ca' }];
	if (mission.convoy) {
		const dispatch = mission.map.convoyRoute?.[0] ?? mission.map.drop;
		const truck = mission.convoy.haulers.find(function (hauler) { return hauler.hp > 0 && !hauler.delivered; });
		return [mission.convoy.released ? { point: truck ?? mission.map.objective, label: 'CONVOY', color: '#82e6c9' }
			: { point: dispatch, label: 'DISPATCH', color: '#82e6c9' }];
	}
	const kind = mission.contract.kind;
	if (mission.raidTargets) return mission.raidTargets.flatMap(function (site, index) {
		return site.hp > 0 ? [{ point: site, label: `RAID ${index + 1}`, color: '#ffd199', showInView: !pointInSquadSight(state, site) }] : [];
	});
	if (mission.captureSites) return mission.captureSites.flatMap(function (site, index) {
		return site.complete ? [] : [{ point: site, label: kind === 'recovery' ? 'RECOVER' : `BEACON ${index + 1}`, color: '#ffd199' }];
	});
	if (kind === 'clearance' && !mission.warzone) {
		const entries = search.map(searchNavigation);
		const pending = new Set(search.map(function (waypoint) { return waypoint.number; }));
		const groups = new Map<number, number>();
		for (const waypoint of mission.intel?.waypoints ?? []) {
			for (const id of waypoint.enemyIds) groups.set(id, waypoint.number);
		}
		const closest = new Map<number | undefined, Unit>();
		for (const enemy of enemies) {
			const group = groups.get(enemy.id);
			// A group with unseen members keeps its coarse marker. Exact locations come from sight only.
			if (group !== undefined && pending.has(group)) continue;
			const previous = closest.get(group);
			if (!previous || distance(enemy, state.player) < distance(previous, state.player)) closest.set(group, enemy);
		}
		for (const [group, enemy] of closest) entries.push({ point: enemy, label: group === undefined ? 'HOSTILE' : `HOSTILE ${group}`, color: '#ffd199' });
		if (entries.length) return entries;
	}
	const target = kind === 'assassination' ? enemies.find(function (enemy) { return enemy.id === mission.targetId; })
		: mission.warzone ? closestPoint(state.player, enemies, function (enemy) { return enemy; }) : undefined;
	const route = mission.map.commanderRoute;
	if (route && !target) {
		const routeTime = commanderRouteTime(mission, state.time);
		if (routeTime < route.departure.time) return [{ point: route.departure, label: 'MOTOR POOL', color: '#ffd199' }];
		if (routeTime < route.crossing.time) return [{ point: route.crossing, label: 'CROSSING', color: '#ffd199' }];
		return [{ point: route.destination, label: 'GARRISON', color: '#ffd199' }];
	}
	const waypoint = kind === 'assassination' ? search.find(function (entry) { return entry.enemyIds.some(function (id) { return id === mission.targetId; }); })
		: mission.warzone ? nearestSearch(state.player, search) : undefined;
	if (waypoint && (!target || mission.warzone && distance(waypoint.point, state.player) < distance(target, state.player))) return [searchNavigation(waypoint)];
	if (mission.fog && !target && (kind === 'assassination' || kind === 'clearance')) return [{ point: mission.map.objective, label: 'SEARCH AREA', color: SEARCH_COLOR }];
	if (target?.brood === 'matriarch') return [{ point: target, label: 'MATRIARCH', color: '#cdff9a' }];
	return [{ point: target ?? mission.structure ?? mission.map.objective, label: kind === 'defend' ? 'DEFEND' : kind === 'demolition' ? 'FACILITY' : kind === 'assassination' ? 'PRIORITY' : 'HOSTILE', color: kind === 'defend' ? '#a3ddd0' : '#ffd199' }];
};

export const missionNavigation = function (state: CombatStateView) {
	return closestPoint(state.player, missionNavigations(state), function (entry) { return entry.point; });
};

const bracket = function (ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, length: number) {
	ctx.beginPath();
	for (const horizontal of [-1, 1]) for (const vertical of [-1, 1]) {
		const px = x + horizontal * width / 2; const py = y + vertical * height / 2;
		ctx.moveTo(px - horizontal * length, py); ctx.lineTo(px, py); ctx.lineTo(px, py - vertical * length);
	}
	ctx.stroke();
};

const artilleryClock = function (seconds: number) { return `${(Math.max(1, Math.ceil(seconds * 10 - 1e-9)) / 10).toFixed(1)}s`; };

const drawArtilleryTargeting = function (ctx: CanvasRenderingContext2D, enemies: readonly Unit[], anchor: Point, width: number, height: number, fontSize: number, options: OverlayOptions) {
	let remaining = Infinity;
	let guns = 0;
	for (const enemy of enemies) {
		if (enemy.artilleryAim?.targetId !== 0 || enemy.hp <= 0) continue;
		remaining = Math.min(remaining, enemy.artilleryAim.remaining);
		guns++;
	}
	if (!guns) return;
	ctx.save();
	const showInfo = options.showIndicatorInfo;
	const title = 'ARTILLERY TARGETING YOU';
	const titleFont = `700 ${fontSize + 6}px "Barlow Condensed", sans-serif`;
	const timerFont = `600 ${fontSize}px monospace`;
	const timer = showInfo ? `${guns > 1 ? `×${guns}  ` : ''}${artilleryClock(remaining)}` : '';
	const barHeight = fontSize + 18;
	let timerWidth = 0;
	let barWidth = barHeight + 18;
	if (showInfo) {
		ctx.font = timerFont;
		timerWidth = ctx.measureText(timer).width;
		ctx.font = titleFont;
		barWidth = Math.ceil(barHeight + ctx.measureText(title).width + timerWidth + 30);
	}
	barWidth = Math.min(width - 8, barWidth);
	const left = Math.round(Math.max(4, Math.min(width - barWidth - 4, anchor.x - barWidth / 2)));
	const panels = (options.obstructions ?? []).filter(function (rect) { return rect.right > left - 6 && rect.left < left + barWidth + 6; });
	const rows = [anchor.y, ...panels.flatMap(function (rect) { return [rect.top - barHeight - 6, rect.bottom + 6]; })]
		.map(function (row) { return Math.round(Math.max(4, Math.min(height - barHeight - 4, row))); })
		.sort(function (a, b) { return Math.abs(a - anchor.y) - Math.abs(b - anchor.y); });
	const top = rows.find(function (row) { return panels.every(function (rect) { return row >= rect.bottom || row + barHeight <= rect.top; }); }) ?? rows[0] ?? 4;
	const middle = top + barHeight / 2;
	const icon = left + (showInfo ? barHeight : barWidth) / 2;
	ctx.fillStyle = '#151c20f5'; ctx.fillRect(left, top, barWidth, barHeight);
	ctx.strokeStyle = '#a5814c'; ctx.lineWidth = 1; ctx.strokeRect(left + .5, top + .5, barWidth - 1, barHeight - 1);
	ctx.fillStyle = '#ffc574'; ctx.beginPath();
	ctx.moveTo(icon, middle - 9); ctx.lineTo(icon + 9, middle + 7); ctx.lineTo(icon - 9, middle + 7); ctx.closePath(); ctx.fill();
	ctx.fillStyle = '#35251a'; ctx.fillRect(icon - 1, middle - 3, 2, 5); ctx.fillRect(icon - 1, middle + 3, 2, 2);
	if (showInfo) {
		ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillStyle = '#ffd399'; ctx.font = timerFont;
		ctx.fillText(timer, left + barWidth - 10, middle);
		ctx.textAlign = 'left'; ctx.font = titleFont; ctx.fillStyle = '#fff0d8';
		ctx.fillText(title, left + barHeight + 2, middle, Math.max(1, barWidth - barHeight - timerWidth - 26));
	}
	ctx.fillStyle = '#ffc574';
	ctx.fillRect(left, top + barHeight - 2, barWidth * (1 - Math.min(1, remaining / ARTILLERY_TARGETING_SECONDS)), 2);
	ctx.restore();
};

const drawStatusStrip = function (ctx: CanvasRenderingContext2D, position: Point, font: number, warning: boolean, label: string, progress: number) {
	ctx.save();
	ctx.translate(position.x, position.y);
	ctx.font = `bold ${font}px monospace`;
	const half = Math.ceil(ctx.measureText(label).width / 2) + 7;
	ctx.fillStyle = warning ? '#451d19' : '#102a30';
	ctx.fillRect(-half, -font / 2 - 4, 2 * half, font + 11);
	ctx.fillStyle = warning ? '#ffbe96' : '#97f4ef';
	ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(label, 0, 0);
	ctx.fillStyle = warning ? '#ff704b' : '#65ede1';
	ctx.fillRect(-half, font / 2 + 4, 2 * half * progress, 3);
	ctx.restore();
};

// World labels use the same projection as ground picking and the 3D scene.
// Tactical diagrams remain screen-space, so they stay legible while moving.
export const drawOverlay = function (ctx: CanvasRenderingContext2D, width: number, height: number, state: CombatStateView, aim: AimPoint, options: OverlayOptions) {
	ctx.clearRect(0, 0, width, height);
	if (width <= 0 || height <= 0) return;
	ctx.save();
	const at = function (point: Point, heightAboveGround = 0) {
		return toScreen(point, options.camera, width, height, groundHeight(state.mission?.map.terrain, point) + heightAboveGround);
	};
	const ground = at(state.player); const above = at(state.player, 1);
	const scale = Math.hypot(above.x - ground.x, above.y - ground.y);
	const minimumText = options.couchMode ? 16 : width > 700 ? 13 : 11;
	const showInfo = options.showIndicatorInfo;
	const vignette = ctx.createRadialGradient(width / 2, height / 2, height * 0.3, width / 2, height / 2, Math.max(width, height) * 0.7);
	vignette.addColorStop(0, '#12182a00'); vignette.addColorStop(1, '#12182a6f'); ctx.fillStyle = vignette; ctx.fillRect(0, 0, width, height);
	if ((options.armorHit ?? 0) > 0) {
		ctx.save(); ctx.globalAlpha = Math.min(0.55, options.armorHit ?? 0);
		ctx.strokeStyle = '#ff9b7a'; ctx.lineWidth = 7;
		ctx.strokeRect(2, 2, width - 4, height - 4); ctx.restore();
	}
	const text = function (content: string, point: Point, elevation: number, color: string, size = 10, offsetY = 0) {
		if (!showInfo) return;
		const anchor = at(point, elevation);
		const fontSize = Math.max(minimumText, size * scale); const y = anchor.y + offsetY * scale;
		ctx.font = `600 ${fontSize}px monospace`; ctx.textAlign = 'center';
		const length = ctx.measureText(content).width;
		ctx.fillStyle = '#0b171cdb'; ctx.fillRect(anchor.x - length / 2 - 4, y - fontSize, length + 8, fontSize + 5);
		ctx.fillStyle = color; ctx.fillText(content, anchor.x, y);
	};
	const mission = state.mission;
	const enemies = fieldContacts(state);
	const search = pendingSearchWaypoints(state);
	const navigation = missionNavigations(state, enemies, search);
	const relay = mission?.map.objective ?? { x: ARENA.relayX, y: ARENA.relayY };
	const showRelay = !mission || mission.contract.kind === 'defend';
	if (showRelay) text((options.relayHit ?? 0) > 0 ? 'UPLINK UNDER FIRE' : mission ? missionSiteName(mission.map, 0)?.toUpperCase() ?? 'DEFEND UPLINK' : 'UPLINK / 09', relay, 206, (options.relayHit ?? 0) > 0 || state.relay < 30 ? '#ffac83' : '#aee2d5', 10);
	if (showInfo && (options.armorHit ?? 0) > 0) {
		const elevation = options.armorHitHeight ?? 124;
		// Taller frames can fill the view when zoomed in. Keep the entire
		// feedback label on screen even when its model-relative anchor cannot.
		const inset = Math.max(minimumText, 12 * scale) + 6;
		const offset = options.armorHitHeight === undefined ? 0 : Math.max(0, inset - at(state.player, elevation).y) / scale;
		text('ARMOR HIT', state.player, elevation, '#ffb697', 12, offset);
	}
	if (showRelay) {
		const relayLabel = at(relay, 196);
		ctx.fillStyle = '#112329dd'; ctx.fillRect(relayLabel.x - 31, relayLabel.y, 62, 3);
		ctx.fillStyle = state.relay < 30 ? '#f49769' : '#9bccbc'; ctx.fillRect(relayLabel.x - 31, relayLabel.y, 62 * state.relay / 100, 3);
	}
	for (const [index, hauler] of (mission?.convoy?.haulers ?? []).entries()) {
		if (!hauler.hp || hauler.delivered) continue;
		const label = at(hauler, 50);
		text(`HAULER ${index + 1}`, hauler, 66, '#9cead4');
		ctx.fillStyle = '#112329dd'; ctx.fillRect(label.x - 12, label.y, 24, 3);
		ctx.fillStyle = hauler.hp < hauler.maxHp * .35 ? '#ffad80' : '#82e6c9';
		ctx.fillRect(label.x - 12, label.y, 24 * hauler.hp / hauler.maxHp, 3);
	}
	const drawTargetReticle = function (target: Point, id: number, elevation: number, targetWidth: number, targetHeight: number) {
		const anchor = at(target, elevation);
		const tracking = missileTracking(state, id);
		const guided = tracking !== 'NO GUIDANCE';
		const tooClose = guided && insideMissileMinimumRange(distance(state.player, target));
		const lock = state.player.missileLock;
		const progress = lock?.targetId === id ? Math.max(0, Math.min(1, lock.progress)) : 0;
		const locked = !tooClose && tracking === 'TRACKING' && progress >= 1 - 1e-9;
		ctx.strokeStyle = guided ? '#91ada480' : '#f3c37d'; ctx.lineWidth = 1.5;
		bracket(ctx, anchor.x, anchor.y, targetWidth, targetHeight, 10);
		if (!guided) return { locked, guided, labelOffset: targetHeight / 2 + 11 * scale };
		const radius = Math.max(targetWidth, targetHeight) * 0.85 * (1.35 - 0.35 * progress);
		ctx.strokeStyle = locked || tooClose ? '#ff6863' : '#f3c37d'; ctx.lineWidth = options.couchMode ? 2.5 : 2;
		ctx.beginPath();
		if (locked) {
			ctx.moveTo(anchor.x, anchor.y - radius); ctx.lineTo(anchor.x + radius, anchor.y);
			ctx.lineTo(anchor.x, anchor.y + radius); ctx.lineTo(anchor.x - radius, anchor.y); ctx.closePath();
			ctx.moveTo(anchor.x + radius + 5, anchor.y); ctx.lineTo(anchor.x + radius + 13, anchor.y);
			ctx.moveTo(anchor.x - radius - 5, anchor.y); ctx.lineTo(anchor.x - radius - 13, anchor.y);
		} else {
			// Invalid tracking must open the diamond immediately, including during grace.
			const closure = 0.15 + 0.85 * (tracking === 'TRACKING' && !tooClose ? progress : Math.min(progress, 0.88));
			for (let corner = 0; corner < 4; corner++) {
				const angle = corner * Math.PI / 2 - Math.PI / 2;
				const tip = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
				const previous = { x: Math.cos(angle - Math.PI / 2) * radius, y: Math.sin(angle - Math.PI / 2) * radius };
				const next = { x: Math.cos(angle + Math.PI / 2) * radius, y: Math.sin(angle + Math.PI / 2) * radius };
				ctx.moveTo(anchor.x + tip.x + (previous.x - tip.x) * closure / 2, anchor.y + tip.y + (previous.y - tip.y) * closure / 2);
				ctx.lineTo(anchor.x + tip.x, anchor.y + tip.y);
				ctx.lineTo(anchor.x + tip.x + (next.x - tip.x) * closure / 2, anchor.y + tip.y + (next.y - tip.y) * closure / 2);
			}
		}
		ctx.stroke();
		return { locked, guided, labelOffset: radius + minimumText + 6 };
	};
	const structures = missionStructures(mission);
	const selectedStructure = structures.find(function (target) { return target.id === state.player.targetId && target.body.hp > 0 && pointInSquadSight(state, target.body); });
	const selectedFacility = selectedStructure?.body;
	const selected = enemies.find(function (enemy) { return enemy.hp > 0 && enemy.id === state.player.targetId; });
	const selectedSize = (selected?.commander ? 90 : 74) * scale;
	const selectedReticle = selected ? drawTargetReticle(selected, selected.id, indicatorElevation(selected), selectedSize, selectedSize) : undefined;
	const facilityReticle = selectedFacility && selectedStructure ? drawTargetReticle(selectedFacility, selectedStructure.id, 45, 130 * scale, 110 * scale) : undefined;
	for (const [index, { id, body: facility }] of structures.entries()) {
		if (!pointInSquadSight(state, facility)) continue;
		const siteName = missionFacilityName(mission, id)?.toUpperCase();
		const silhouetteHeight = mission?.contract.reserveFlight || siteName && mission?.contract.kind === 'raid' && id === -4 ? 144 : 124;
		const labelHeight = id === selectedStructure?.id && facilityReticle?.guided ? Math.max(silhouetteHeight, 45 + facilityReticle.labelOffset / scale) : silhouetteHeight;
		const sent = mission?.reserveFlight?.status === 'inbound' || mission?.reserveFlight?.status === 'eliminated';
		const standing = sent ? 'TRANSMITTER / SIGNAL SENT' : siteName ?? (mission?.contract.kind === 'raid' ? `RAID SITE ${index + 1}` : 'TARGET FACILITY');
		const destroyed = siteName ? `${siteName} / DESTROYED` : 'FACILITY DESTROYED';
		text(facility.hp > 0 ? `${standing} / ${Math.ceil(facility.hp / facility.maxHp * 100)}%` : destroyed, facility, labelHeight, facility.hp > 0 ? '#ffd199' : '#a5b6ac', 11);
		const label = at(facility, labelHeight - 10);
		ctx.fillStyle = '#112329dd'; ctx.fillRect(label.x - 42, label.y, 84, 4);
		ctx.fillStyle = '#e5a778'; ctx.fillRect(label.x - 42, label.y, 84 * Math.max(0, facility.hp / facility.maxHp), 4);
	}
	for (const [index, site] of (showInfo ? mission?.captureSites ?? [] : []).entries()) {
		const duration = mission?.contract.kind === 'recovery' ? RECOVERY_SECONDS : BEACON_SECONDS;
		const label = mission?.contract.kind === 'recovery' ? 'DATA CACHE' : `BEACON ${index + 1}`;
		text(site.complete ? `${label} / ${mission?.contract.kind === 'recovery' ? 'RECOVERED' : 'ACTIVE'}` : `${label} / ${site.holdTime > 0 ? `HOLD ${(duration - site.holdTime).toFixed(1)}s` : 'ENTER ZONE'}`, site, 90, site.complete ? '#b9f5ca' : '#ffd199', 11);
	}
	if (showInfo && mission?.stage === 'extract') {
		const remaining = Math.max(0, EXTRACTION_SECONDS - mission.extractTime);
		const pickup = missionPickup(mission);
		const outside = distance(state.player, pickup) > EXTRACTION_RADIUS;
		const label = mission.extractTime === 0 ? 'EXTRACTION / ENTER THE GREEN ZONE'
			: outside ? remaining === 0 ? 'PICKUP READY / ENTER THE ZONE' : `SQUAD HOLDING ${remaining.toFixed(1)}s / ENTER THE ZONE`
				: `SECURING PICKUP ${remaining.toFixed(1)}s · HOLD POSITION`;
		text(label, pickup, 40, '#b9f5ca', 12);
	}
	const inbound = state.warnings.filter(function (warning) { return pointInSquadSight(state, warning); });
	for (const warning of showInfo ? inbound : []) {
		const flight = warning.drop?.flight;
		const group = flight ? inbound.filter(function (w) { return w.drop?.flight === flight; }) : [warning];
		if (warning !== group[0]) continue;
		const names = group.map(function (w) {
			const frame = w.frameId ? getFrame(w.frameId) : undefined;
			return frame ? `${frame.chassisName} ${frame.variant}` : w.kind.toUpperCase();
		});
		const roster = names.length > 1 && names.every(function (name) { return name === names[0]; }) ? `${names.length} × ${names[0]}` : names.join(' + ');
		const wing = group[1];
		const center = wing ? { x: (warning.x + wing.x) / 2, y: (warning.y + wing.y) / 2 } : warning;
		text(warning.commander ? 'COMMAND SIGNAL' : `${flight ? 'DROPSHIP' : 'INBOUND'} ${roster}`, center, 10, '#f3bd80', 10, -20);
	}
	const stripPosition = function (anchor: Point) {
		const edge = edgeMarker(anchor, width, height, options.obstructions);
		// Leave room for the bearing arrow on the edge of the display.
		return edge ? { x: edge.point.x - Math.cos(edge.angle) * 52, y: edge.point.y - Math.sin(edge.angle) * 32 } : anchor;
	};
	const drawShutdown = function (rig: { armor?: RigArmor | undefined }, reactor: ReactorState, cooling: number, anchor: Point, hostile: boolean) {
		const seconds = restartSeconds(rig, reactor.heat, cooling);
		const label = `${hostile ? 'OFFLINE' : 'SHUTDOWN'} ${(Math.ceil(seconds * 10) / 10).toFixed(1)}s`;
		drawStatusStrip(ctx, stripPosition(anchor), minimumText, !hostile, label, (reactor.heat - HEAT_RECOVERY) / (HEAT_LOCK - HEAT_RECOVERY));
	};
	const drawCharge = function (rig: Point & DuelPilot, id: number, anchor: Point) {
		const { windup } = rig;
		if (!windup) return;
		// Follow the posed barrels while showing only the next release on the strip.
		const floor = groundHeight(mission?.map.terrain, rig);
		ctx.save();
		for (const charge of rig.charges ?? []) {
			const muzzle = options.chargingMuzzles?.get(id)?.[charge.slot];
			if (!muzzle) continue;
			const { x, y } = toScreen({ x: rig.x + muzzle.x, y: rig.y + muzzle.z }, options.camera, width, height, floor + muzzle.y);
			const progress = chargeProgress(charge, state.time);
			const color = charge.kind === 'ppc' ? '#a88cff' : charge.kind === 'rocket' ? '#ff613f' : '#ffc158';
			const radius = minimumText * (.8 + progress);
			const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
			glow.addColorStop(0, '#fffbea'); glow.addColorStop(.24, color); glow.addColorStop(1, color + '00');
			ctx.fillStyle = glow; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
			ctx.beginPath(); ctx.arc(x, y, radius * (1 - .8 * progress), 0, Math.PI * 2);
			ctx.strokeStyle = '#fffbe4'; ctx.lineWidth = 1.5; ctx.stroke();
		}
		ctx.restore();
		const hostile = id !== 0;
		const label = (hostile ? '! ' : '') + (windup.kind === 'rocket' ? 'SALVO' : windup.kind.toUpperCase());
		drawStatusStrip(ctx, stripPosition(anchor), minimumText, hostile, label, chargeProgress(windup, state.time));
	};
	if (state.player.hp > 0 && (state.player.windup || state.player.overheated)) {
		const anchor = { x: ground.x, y: ground.y + Math.max(28, 38 * scale) };
		if (state.player.overheated) drawShutdown(state.player, state.player, getFrame(state.frame).cooling, anchor, false);
		else drawCharge(state.player, 0, anchor);
	}
	const strikes = state.strikes.filter(function (strike) { return strike.friendly || pointInSquadSight(state, strike); });
	for (const enemy of enemies) {
		const defense = getEnemyDefense(state, enemy);
		const vehicle = enemy.kind === 'tank' || enemy.kind === 'helicopter' || enemy.kind === 'vtol' || isFixedEmplacement(enemy.kind);
		const modelLabelHeight = enemy.brood ? enemy.brood === 'matriarch' ? 112 : 56
			: options.enemyLabelHeights?.get(enemy.id) ?? (vehicle ? ENEMY_STATS[enemy.kind].elevation + 38 : (enemy.commander ? 152 : enemy.kind === 'siege' ? 126 : 112) * mechScale(enemy.kind));
		const elevation = indicatorElevation(enemy);
		const labelHeight = enemy === selected && selectedReticle?.guided ? Math.max(modelLabelHeight, elevation + selectedReticle.labelOffset / scale) : modelLabelHeight;
		const anchor = at(enemy, labelHeight);
		const marked = showInfo && targetMarked(state, enemy.id);
		const jammed = showInfo && isJammed(state, enemy, true);
		if (enemy.windup || enemy.reactor?.overheated && isEnemyMech(enemy)) {
			const rows = showInfo ? 2.5 + (marked || jammed ? 1 : 0) : 1;
			const position = { x: anchor.x, y: anchor.y - rows * (minimumText + 6) };
			if (enemy.reactor?.overheated) {
				const cooling = enemy.catalog ? getFrame(enemy.catalog.frameId).cooling : ENEMY_STATS[enemy.kind].cooling;
				drawShutdown(enemy, enemy.reactor, cooling, position, true);
			} else drawCharge(enemy, enemy.id, position);
		}
		if (marked || jammed) {
			const rows = 1 + (isPriorityTarget(state, enemy) ? 1 : 0) + (enemy.attack ? 1 : 0);
			text(marked && jammed ? 'MARKED +20% / JAMMED' : marked ? 'MARKED +20%' : 'JAMMED', enemy, labelHeight, '#91eadd', 10, -rows * (minimumText + 6) / scale);
		}
		if (enemy.hp >= enemy.maxHp && enemy !== selected && !isPriorityTarget(state, enemy) && !defense.exposed) {
			if (enemy.catalog || isFixedEmplacement(enemy.kind)) {
				ctx.beginPath(); ctx.moveTo(anchor.x - 5, anchor.y - 5); ctx.lineTo(anchor.x + 5, anchor.y - 5); ctx.lineTo(anchor.x, anchor.y + 2); ctx.closePath();
				ctx.fillStyle = '#ff9c78'; ctx.fill(); ctx.strokeStyle = '#261414'; ctx.lineWidth = 1; ctx.stroke();
			}
			continue;
		}
		const barWidth = isPriorityTarget(state, enemy) ? options.couchMode ? 100 : 76 : options.couchMode ? 56 : 42;
		ctx.fillStyle = '#0a151be6'; ctx.fillRect(anchor.x - barWidth / 2 - 1, anchor.y - 1, barWidth + 2, 5);
		ctx.fillStyle = isPriorityTarget(state, enemy) ? '#f3ad7e' : '#dfaa82'; ctx.fillRect(anchor.x - barWidth / 2, anchor.y, barWidth * Math.max(0, enemy.hp) / enemy.maxHp, 3);
		if (enemy.brood === 'matriarch') {
			const label = enemy.spitting ? 'MATRIARCH / ACID SPIT' : defense.enraged ? 'MATRIARCH / FRENZY' : 'MATRIARCH';
			text(label, enemy, labelHeight, '#cdff9a', 11, -(minimumText + 6) / scale);
			if (enemy.spitting) {
				const point = at(enemy.spitting.aim, 2);
				ctx.strokeStyle = '#cdff9a'; ctx.lineWidth = 2;
				ctx.beginPath();
				ctx.ellipse(point.x, point.y, 35 * scale, 19 * scale, 0, 0, Math.PI * 2);
				ctx.stroke();
			}
		} else if (isPriorityTarget(state, enemy)) text(mission ? defense.enraged ? 'PRIORITY / OVERDRIVE' : 'PRIORITY TARGET' : defense.enraged ? 'IRON CROWN / OVERDRIVE' : 'IRON CROWN', enemy, labelHeight, '#ffd5a5', 11, -(minimumText + 6) / scale);
		if (enemy.catalog && !enemy.reactor?.overheated && enemy.reactor && enemy.reactor.heat > 0) {
			ctx.fillStyle = '#182021'; ctx.fillRect(anchor.x - barWidth / 2, anchor.y + 4, barWidth, 2);
			ctx.fillStyle = enemy.reactor.heat >= 80 ? '#ff614d' : '#ecdf91';
			ctx.fillRect(anchor.x - barWidth / 2, anchor.y + 4, barWidth * enemy.reactor.heat / 100, 2);
		}
		if (enemy.attack) {
			const label = defense.exposed ? `EXPOSED ${enemy.attack.remaining.toFixed(1)}s` : 'BARRAGE COMMITTED';
			text(label, enemy, labelHeight, defense.exposed ? '#adf7d7' : '#ffd5a5', 11, -(enemy.commander ? minimumText * 2 + 15 : minimumText + 6) / scale);
		}
	}
	for (const mate of showInfo ? state.squadmates : []) {
		const heightAboveRig = options.squadmateLabelHeights?.get(mate.pilotId);
		if (heightAboveRig === undefined) continue;
		const anchor = at(mate, heightAboveRig);
		if (anchor.x < 0 || anchor.x > width || anchor.y < 0 || anchor.y > height) continue;
		if (options.obstructions?.some(function (rect) { return anchor.x >= rect.left && anchor.x <= rect.right && anchor.y >= rect.top && anchor.y <= rect.bottom; })) continue;
		const active = mate.hp > 0;
		if (active && mate.overheated) drawShutdown(mate, mate, getFrame(mate.frameId).cooling, { x: anchor.x, y: anchor.y - minimumText - 12 }, false);
		const jammed = active && isJammed(state, mate);
		const marked = active && targetMarked(state, state.squadmates.indexOf(mate) + 1, true);
		text(`${mate.callsign.toUpperCase()}${active ? [jammed ? 'JAMMED' : '', marked ? 'MARKED' : ''].filter(Boolean).map(function (status) { return ` / ${status}`; }).join('') : ' / OFFLINE'}`, mate, heightAboveRig, active ? '#84e3eb' : '#a8bcc0', 9);
	}
	// Flash only the panel that took the hit. The four arcs turn with the
	// torso, independently of the legs or the direction of travel.
	const flashPanel = function (point: Point & { armor?: RigArmor | undefined }, turret: number) {
		const armor = point.armor;
		if (!armor || state.time - armor.hitAt >= .52) return;
		const section = armor.lastHit;
		const [start, end] = sectionArcs[section];
		const anchor = at(point, 0);
		const size = Math.max(18, 53 * scale);
		ctx.save();
		ctx.globalAlpha = Math.min(1, (.52 + armor.hitAt - state.time) * 3);
		ctx.beginPath();
		for (let i = 0; i <= 16; i++) {
			const angle = turret + (start + (end - start) * (i / 16)) * Math.PI / 180 + Math.PI / 4;
			const x = anchor.x + Math.cos(angle) * size;
			const y = anchor.y + Math.sin(angle) * size / Math.sqrt(3);
			if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
		}
		ctx.strokeStyle = '#152320be'; ctx.lineWidth = 5; ctx.stroke();
		ctx.strokeStyle = armor[section] === 0 ? '#ff5f43' : '#ffd285'; ctx.lineWidth = 2.5; ctx.stroke();
		ctx.restore();
	};
	flashPanel(state.player, state.player.turret);
	if (selected?.catalog) {
		flashPanel(selected, selected.angle);
		const focus = state.player.armTrack;
		if (focus?.targetId === selected.id) {
			const angle = selected.angle + (focus.arm === 'left' ? -Math.PI / 2 : Math.PI / 2);
			const socket = at({ x: selected.x + Math.cos(angle) * 26, y: selected.y + Math.sin(angle) * 26 }, indicatorElevation(selected) * 1.25);
			const start = -Math.PI / 2;
			ctx.beginPath();
			ctx.arc(socket.x, socket.y, 7 + (1 - focus.progress) * 9, start, start + Math.PI * 2 * focus.progress);
			ctx.strokeStyle = '#102325df'; ctx.lineWidth = 4; ctx.stroke();
			ctx.strokeStyle = focus.progress === 1 ? '#96ffdf' : '#ffdb90'; ctx.lineWidth = 2; ctx.stroke();
		}
	}
	if (showInfo && selected && selectedReticle) {
		const elevation = indicatorElevation(selected);
		const reticle = selectedReticle;
		const solution = targetSolution(state, selected, aim);
		const defense = getEnemyDefense(state, selected);
		const frame = selected.catalog ? getFrame(selected.catalog.frameId) : undefined;
		const mount = selected.silo && selected.loadout?.[0];
		const role = selected.brood ? selected.brood === 'drone' ? 'DRONE / MELEE' : 'MATRIARCH / ACID'
			: selected.unmanned ? 'UNMANNED TANK' : mount ? `SILO TURRET / ${getWeapon(mount.weapon).name}`
			: frame ? `${frame.chassisName} ${frame.variant}` : isPriorityTarget(state, selected) ? 'PRIORITY TARGET' : selected.kind === 'artillery' ? 'ARTILLERY EMPLACEMENT' : selected.kind === 'tank' ? 'TANK / FLANK ARMOR' : selected.kind === 'siege' ? defense.exposed ? 'SIEGE / EXPOSED' : 'SIEGE / FLANK ARMOR' : selected.kind.toUpperCase();
		text(role, selected, elevation, '#ffe1aa', 10, reticle.labelOffset / scale);
		text(`${Math.round(distance(selected, state.player))} M / ${getWeaponFeedback(state, selected, selected.id, aim)}`, selected, elevation, reticle.locked ? '#ff6863' : solution.inRange ? '#ebc184' : '#98a8a7', 8, (reticle.labelOffset + minimumText + 7) / scale);
	}
	if (showInfo && selectedFacility && selectedStructure && facilityReticle) {
		const reticle = facilityReticle;
		text(`${Math.round(distance(selectedFacility, state.player))} M / ${getWeaponFeedback(state, selectedFacility, selectedStructure.id, aim)}`, selectedFacility, 45, reticle.locked ? '#ff6863' : '#ebc184', 10, reticle.labelOffset / scale);
	}
	// A precise sight remains useful when aiming ahead of a moving contact.
	const mortar = mortarProfile(state.frame);
	const aimGround = mortar && !('elevation' in aim) ? selected ?? selectedFacility ?? aim : aim;
	const cursor = 'elevation' in aim ? toScreen(aim, options.camera, width, height, aim.elevation) : at(aimGround, 0);
	const groundArc = function (point: Point, radius: number, start: number, end: number, color: string) {
		ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.beginPath();
		for (let i = 0; i <= 34; i++) {
			const heading = start + (end - start) * i / 34;
			const p = at({ x: point.x + Math.cos(heading) * radius, y: point.y + Math.sin(heading) * radius });
			if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
		}
		ctx.stroke();
	};
	if (mortar) {
		const status = selected && (selected.kind === 'helicopter' || selected.kind === 'vtol') ? 'GROUND ONLY' : artilleryAimStatus(state, aimGround);
		const color = status === 'BRACED / READY' ? '#93e8d8' : '#eeb88d';
		const range = distance(state.player, aimGround);
		const bearing = Math.atan2(aimGround.y - state.player.y, aimGround.x - state.player.x);
		const bounds = state.mission?.map ?? ARENA;
		const showFootprint = mortarInRange(range) && (status === 'BRACED / READY' || status.startsWith('BRACING') || status === 'STOP TO BRACE');
		for (const offset of showFootprint ? mortar.offsets : []) {
			const point = { x: Math.max(0, Math.min(bounds.width, aimGround.x - Math.sin(bearing) * offset)),
				y: Math.max(0, Math.min(bounds.height, aimGround.y + Math.cos(bearing) * offset)) };
			groundArc(point, mortar.radius, 0, Math.PI * 2, `${color}a0`);
		}
		text(`${Math.round(range)} M / ${status}`, aimGround, 0, color, 10, 30);
	}
	if (hasBastionPlate(state.frame)) {
		const bearing = state.player.turret;
		groundArc(state.player, 54, bearing - BASTION_PLATE_HALF_ARC, bearing + BASTION_PLATE_HALF_ARC, '#83ddffb0');
	}
	const designation = state.player.designation;
	const watched = state.frame === 'specter-c' && designation && (selected ?? selectedFacility);
	if (watched && designation.seconds < SPECTER_MARK_SECONDS - 1e-9) {
		text(`DESIGNATING ${Math.floor(100 * designation.seconds / SPECTER_MARK_SECONDS)}%`, watched, 0, '#96e6db', 10, 24);
	}
	if (selectedStructure && selectedFacility && targetMarked(state, selectedStructure.id)) text('MARKED +20%', selectedFacility, 0, '#96e6db', 10, 24);
	const impairments = [isJammed(state, state.player) ? 'JAMMED' : '', targetMarked(state, 0, true) ? 'MARKED' : ''].filter(Boolean);
	if (impairments.length) text(impairments.join(' / '), state.player, 0, '#96e6db', 10, 21);
	if (!mortar && !selected && !selectedFacility && !inFiringArc(state.player, state.player.angle, aim)) text('OUT OF ARC', aim, 0, '#ffd199', 10, 24);
	ctx.strokeStyle = selected || selectedFacility ? '#f6c77c' : '#d9e5d1'; ctx.lineWidth = 1;
	bracket(ctx, cursor.x, cursor.y, 15, 15, 4);
	ctx.fillStyle = '#f1e9c7'; ctx.fillRect(cursor.x - 1, cursor.y - 1, 2, 2);
	const objectiveMarkerBounds: ScreenRect[] = [];
	const marker = function (point: Point, color: string, label?: string, flags: { scouting?: boolean; labelAbove?: boolean; alwaysLabel?: boolean; showInView?: boolean; pack?: boolean } = {}) {
		const { scouting, labelAbove, alwaysLabel, showInView, pack } = flags;
		const anchor = at(point, 40);
		const edge = edgeMarker(anchor, width, height, options.obstructions);
		if (!edge && !scouting && !showInView) return;
		// A target just inside the HUD margin already has a visible reticle.
		if (point === selected && edge && distance(anchor, edge.point) < 30 && !scouting && !showInView) return;
		const content = showInfo || scouting || alwaysLabel ? label : undefined;
		if (content) ctx.font = `${minimumText}px monospace`;
		const half = content ? ctx.measureText(content).width / 2 : 0;
		const position = pack && edge ? placeObjectiveMarker(edge.point, width, height, half, options.obstructions ?? [], objectiveMarkerBounds) : edge?.point ?? anchor;
		ctx.save(); ctx.translate(position.x, position.y);
		ctx.fillStyle = '#0b1c23dd'; ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fill();
		if (scouting || !edge) {
			ctx.strokeStyle = color; ctx.lineWidth = 1.5;
			ctx.rotate(Math.PI / 4); ctx.strokeRect(-4.5, -4.5, 9, 9); ctx.rotate(-Math.PI / 4);
			if (edge) {
				ctx.rotate(edge.angle); ctx.beginPath(); ctx.moveTo(8, -4); ctx.lineTo(12, 0); ctx.lineTo(8, 4); ctx.stroke();
			}
		} else if (edge) {
			ctx.rotate(edge.angle); ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-4, -4); ctx.lineTo(-2, 0); ctx.lineTo(-4, 4); ctx.closePath(); ctx.fill();
		}
		ctx.restore();
		if (content) {
			ctx.textAlign = 'center';
			const labelY = position.y + (labelAbove ? -16 : 26);
			const candidates = [position.x, ...(options.obstructions ?? []).flatMap(function (rect) { return [rect.left - half - 8, rect.right + half + 8]; })];
			const labelX = candidates.map(function (x) { return Math.max(half + 8, Math.min(width - half - 8, x)); }).find(function (x) {
				return !(options.obstructions ?? []).some(function (rect) { return x + half + 3 > rect.left && x - half - 3 < rect.right && labelY + 5 > rect.top && labelY - minimumText < rect.bottom; });
			});
			if (labelX === undefined) return;
			ctx.fillStyle = '#0b1c23ed'; ctx.fillRect(labelX - half - 3, labelAbove ? labelY - minimumText : position.y + 13, half * 2 + 6, minimumText + 5);
			ctx.fillStyle = color; ctx.fillText(content, labelX, labelY);
		}
	};
	const survey = enemies.filter(function (enemy) { return surveyed(state, enemy) && edgeMarker(at(enemy, 40), width, height, options.obstructions); })
		.sort(function (a, b) { return distance(a, state.player) - distance(b, state.player) || a.id - b.id; });
	for (const enemy of enemies) {
		const detailed = survey.indexOf(enemy) >= 0 && survey.indexOf(enemy) < 2;
		const category = enemy.catalog ? getFrame(enemy.catalog.frameId).chassisName : enemy.silo ? 'silo turret' : enemy.brood ?? enemy.kind;
		marker(enemy, detailed ? '#94ebe4' : isPriorityTarget(state, enemy) ? '#ffd3a3' : '#eead7c',
			detailed ? `${category.toUpperCase()} ${Math.round(distance(enemy, state.player))} M` : undefined);
	}
	for (const warning of inbound) marker(warning, '#d29b66');
	const drawNavigation = function (entry: MissionNavigation) {
		marker(entry.point, entry.color, `${entry.label} ${Math.round(distance(entry.point, state.player))} M`, {
			scouting: Boolean(entry.search), alwaysLabel: Boolean(mission?.map.commanderRoute || mission?.map.rigBay?.kind === 'interior'),
			showInView: Boolean(entry.showInView), pack: navigation.length > 1,
		});
	};
	const crossing = mission?.map.commanderRoute?.crossing;
	if (mission?.stage === 'active' && crossing && crossing.time > commanderRouteTime(mission, state.time) && !navigation.some(function (entry) { return entry.point === crossing; })) {
		marker(crossing, '#d4c49b', `CROSSING ${Math.round(distance(crossing, state.player))} M`, { labelAbove: true, alwaysLabel: true });
	}
	const transmitter = mission?.reserveFlight?.status === 'standby' ? mission.structure : undefined;
	if (transmitter) marker(transmitter, '#f1b398', `TRANSMITTER ${Math.round(distance(transmitter, state.player))} M`, { labelAbove: true });
	if (navigation.length) navigation.forEach(drawNavigation);
	else if (showRelay) marker(relay, '#a3ddd0', 'UPLINK');
	if (!transmitter && mission && mission.contract.kind !== 'assassination' && mission.contract.kind !== 'clearance') {
		const waypoint = nearestSearch(state.player, search);
		if (waypoint) drawNavigation(searchNavigation(waypoint));
	}
	for (const [index, strike] of (showInfo ? strikes : []).entries()) {
		if (strikes.some(function (other, otherIndex) { return other.friendly === strike.friendly && Boolean(other.emplacement) === Boolean(strike.emplacement) && otherIndex !== index && distance(other, strike) < 12 && (other.life < strike.life || other.life === strike.life && otherIndex < index); })) continue;
		if (!strike.emplacement) text(`${strike.friendly ? 'FRIENDLY' : 'INCOMING'} ${strike.life.toFixed(1)}s`, strike, 8, strike.friendly ? '#94ebe4' : '#ffd2a6', 11, -14);
		else {
			// The camera looks along the map diagonal. Label the far lip so the impact center stays visible.
			const inset = strike.radius * Math.SQRT1_2;
			text(`IMPACT ${artilleryClock(strike.life)}`, { x: strike.x - inset, y: strike.y - inset }, 0, '#ffcfb4', 11, -7 / scale);
		}
	}
	drawArtilleryTargeting(ctx, state.enemies, { x: ground.x, y: ground.y + Math.max(24, 32 * scale) }, width, height, minimumText, options);
	if (options.radar && !options.radar.canvas.hidden) {
		drawTacticalRadar(options.radar, state, aim, Boolean(options.couchMode), { enemies, structures, search, navigation: navigation.filter(function (entry) { return !entry.search; }), relay: showRelay ? relay : undefined, warnings: inbound, strikes });
	}
	ctx.restore();
};
