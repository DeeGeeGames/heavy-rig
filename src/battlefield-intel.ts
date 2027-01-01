import { pointInSquadSight, updateBattlefieldFog } from './battlefield-fog';
import type { CombatStateView, Point, Unit } from './simulation';

export { VISUAL_CONTACT_RANGE } from './battlefield-fog';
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
}

const range = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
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
	return { waypoints: groups.map(function (group, index) {
		return { number: index + 1, point: searchPoint(group), enemyIds: group.map(function (enemy) { return enemy.id; }) };
	}) };
};

export const updateBattlefieldIntel = function (state: CombatStateView) {
	updateBattlefieldFog(state);
	const mission = state.mission;
	const intel = mission?.intel;
	if (mission?.stage !== 'active' || !intel) return;
	const sources = [state.player, ...state.squadmates].filter(function (body) { return body.hp > 0; });
	let waypoints: SearchWaypoint[] | undefined;
	for (const [index, waypoint] of intel.waypoints.entries()) {
		if (!sources.some(function (body) { return range(body, waypoint.point) <= SEARCH_CONFIRM_RANGE; })) continue;
		const remaining = state.enemies.filter(function (enemy) { return enemy.hp > 0 && !enemy.batteryOffline && waypoint.enemyIds.includes(enemy.id) && !pointInSquadSight(state, enemy); });
		if (remaining.length === 0) continue;
		// Patrols can move between sightings. Correct the coarse search area
		// only after the squad reaches the previous one.
		const lead = remaining.reduce<Unit | undefined>(function (nearest, enemy) {
			if (nearest && nearest.id === mission.targetId) return nearest;
			return enemy.id === mission.targetId || !nearest || range(enemy, waypoint.point) < range(nearest, waypoint.point) ? enemy : nearest;
		}, undefined);
		if (!lead) continue;
		const next = searchPoint([lead]);
		waypoints ??= [...intel.waypoints];
		waypoints[index] = { ...waypoint, point: next };
	}
	if (waypoints) mission.intel = { waypoints };
};

// Hulls, targeting and markers share the precise current sight range.
export const enemySpotted = pointInSquadSight;

export const pendingSearchWaypoints = function (state: CombatStateView): SearchWaypoint[] {
	const mission = state.mission;
	if (mission?.stage !== 'active' || !mission.intel) return [];
	const hidden = new Set(state.enemies.filter(function (enemy) { return enemy.hp > 0 && !enemy.batteryOffline && !enemySpotted(state, enemy); }).map(function (enemy) { return enemy.id; }));
	return mission.intel.waypoints.filter(function (waypoint) { return waypoint.enemyIds.some(function (id) { return hidden.has(id); }); });
};
