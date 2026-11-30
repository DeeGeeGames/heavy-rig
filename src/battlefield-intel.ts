import { isFieldContact } from './enemy-perimeter';
import { SPECTER_SURVEY_RANGE } from './frame-tactics';
import type { CombatStateView, Point, Unit } from './simulation';

export const VISUAL_CONTACT_RANGE = 850;
export const SEARCH_COLOR = '#a6cfff';
const SEARCH_GRID = 128;
// From the grid-snapped center, an unmoved group still fits within visual range.
const CLUSTER_DIAMETER = 750;
const SEARCH_CONFIRM_RANGE = 160;

export interface SearchWaypoint {
	readonly number: number;
	readonly point: Point;
	readonly enemyIds: readonly number[];
}

export interface BattlefieldIntel {
	readonly waypoints: readonly SearchWaypoint[];
	readonly spotted: ReadonlySet<number>;
}

const range = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
const canSpot = function (state: CombatStateView, enemy: Unit): boolean {
	const detects = function (body: Point & { hp: number }, frame: CombatStateView['frame']) {
		return body.hp > 0 && range(body, enemy) <= (frame === 'specter' ? SPECTER_SURVEY_RANGE : VISUAL_CONTACT_RANGE);
	};
	return detects(state.player, state.frame) || state.squadmates.some(function (mate) { return detects(mate, mate.frameId); });
};
const searchPoint = function (group: readonly Point[]): Point {
	const gridMean = function (axis: keyof Point) {
		return Math.round(group.reduce(function (sum, point) { return sum + point[axis]; }, 0) / group.length / SEARCH_GRID) * SEARCH_GRID;
	};
	return { x: gridMean('x'), y: gridMean('y') };
};

export const createBattlefieldIntel = function (enemies: readonly Unit[]): BattlefieldIntel {
	const groups: Unit[][] = [];
	for (const enemy of enemies) {
		// Buried turrets remain ambushes. They become contacts on deployment.
		if (enemy.silo) continue;
		// Use geography, not formation IDs. A formation can straddle two sites.
		// Checking every member prevents a line of patrols from spanning one huge waypoint.
		const group = groups.find(function (members) { return members.every(function (member) { return range(enemy, member) <= CLUSTER_DIAMETER; }); });
		if (group) group.push(enemy);
		else groups.push([enemy]);
	}
	return { spotted: new Set(), waypoints: groups.map(function (group, index) {
		return { number: index + 1, point: searchPoint(group), enemyIds: group.map(function (enemy) { return enemy.id; }) };
	}) };
};

export const updateBattlefieldIntel = function (state: CombatStateView) {
	const mission = state.mission;
	const intel = mission?.intel;
	if (!mission || !intel) return;
	const sources = [state.player, ...state.squadmates].filter(function (body) { return body.hp > 0; });
	let spotted: Set<number> | undefined;
	const enemies = state.enemies;
	for (const enemy of enemies) {
		if (enemy.hp <= 0 || enemy.silo || intel.spotted.has(enemy.id) || !isFieldContact(enemy, mission.map)) continue;
		if (!canSpot(state, enemy)) continue;
		spotted ??= new Set(intel.spotted);
		spotted.add(enemy.id);
	}
	const known = spotted ?? intel.spotted;
	let waypoints: SearchWaypoint[] | undefined;
	if (mission.stage === 'active') for (const [index, waypoint] of intel.waypoints.entries()) {
		if (!sources.some(function (body) { return range(body, waypoint.point) <= SEARCH_CONFIRM_RANGE; })) continue;
		const remaining = enemies.filter(function (enemy) { return enemy.hp > 0 && waypoint.enemyIds.includes(enemy.id) && !known.has(enemy.id); });
		if (remaining.length === 0) continue;
		// A damaged or long-range patrol may have moved before it was spotted.
		// Correct a stale search area only after the squad reaches it.
		const lead = remaining.reduce<Unit | undefined>(function (nearest, enemy) {
			if (nearest && nearest.id === mission.targetId) return nearest;
			return enemy.id === mission.targetId || !nearest || range(enemy, waypoint.point) < range(nearest, waypoint.point) ? enemy : nearest;
		}, undefined);
		if (!lead) continue;
		const next = searchPoint([lead]);
		waypoints ??= [...intel.waypoints];
		waypoints[index] = { ...waypoint, point: next };
	}
	if (spotted || waypoints) mission.intel = { spotted: known, waypoints: waypoints ?? intel.waypoints };
};

// This gates intel, not physical presence or collisions. Silos and vehicles
// entering the field still use isFieldContact to gate their exact markers.
export const enemySpotted = function (state: CombatStateView, enemy: Unit): boolean {
	const intel = state.mission?.intel;
	return !intel || Boolean(enemy.silo) || intel.spotted.has(enemy.id) || canSpot(state, enemy);
};

export const pendingSearchWaypoints = function (state: CombatStateView): SearchWaypoint[] {
	const mission = state.mission;
	if (mission?.stage !== 'active' || !mission.intel) return [];
	const hidden = new Set(state.enemies.filter(function (enemy) { return enemy.hp > 0 && !enemySpotted(state, enemy); }).map(function (enemy) { return enemy.id; }));
	return mission.intel.waypoints.filter(function (waypoint) { return waypoint.enemyIds.some(function (id) { return hidden.has(id); }); });
};
