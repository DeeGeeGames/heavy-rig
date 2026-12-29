import { RIG_RADIUS, type HitVolume } from './combat-spatial';
import { terrainShotFraction, type FieldTerrain } from './field-terrain';
import type { MissionRuntime } from './campaign-types';
import type { Point, Shot, Unit } from './simulation';
import { groundHeight } from './terrain-elevation';
import { isVehicleKind } from './vehicle-dimensions';
import type { SpatialPoint } from './weapon-rig';

export const RADIO_SECONDS = 4;
export const FUEL_BLAST_RADIUS = 100;

const profiles = {
	nest: { label: 'MG nest', radius: 24, height: 30, hp: 32, range: 360, gun: { height: 23, reach: 22, damage: .22 } },
	infantry: { label: 'Infantry', radius: 26, height: 16, hp: 12, range: 260, gun: { height: 10, reach: 8, damage: .12 } },
	truck: { label: 'Patrol truck', radius: 21, height: 25, hp: 34, range: 320, gun: { height: 20, reach: 16, damage: .18 } },
	radio: { label: 'Radio post', radius: 22, height: 64, hp: 28, range: 420, gun: undefined },
	fuel: { label: 'Fuel dump', radius: 26, height: 32, hp: 16, range: 0, gun: undefined },
} as const;
export type RoutePostKind = keyof typeof profiles;
export interface RoutePostPlacement extends Point { kind: RoutePostKind; facing: number; patrolEnd?: Point }
export const isRoutePostKind = function (kind: unknown): kind is RoutePostKind {
	return typeof kind === 'string' && Object.hasOwn(profiles, kind);
};
export const getRoutePostProfile = function <K extends RoutePostKind>(kind: K) { return profiles[kind]; };

export interface RoutePost extends Point {
	readonly id: number;
	readonly kind: RoutePostKind;
	readonly maxHp: number;
	hp: number;
	facing: number;
	angle: number;
	flash: number;
	cooldown: number;
	round: number;
	scatter: number;
	alarm: number;
	broadcast?: { time: number; answered: boolean };
	destroyedAt?: number;
	readonly patrol?: { start: Point; end: Point };
	returning?: boolean;
}

export const createRoutePost = function (id: number, placement: RoutePostPlacement): RoutePost {
	const { x, y, kind, facing, patrolEnd } = placement;
	const { hp } = profiles[kind];
	return {
		id, kind, x, y, facing, angle: facing, hp, maxHp: hp, flash: 0, cooldown: 0, round: 0, scatter: 0, alarm: 0,
		...(patrolEnd ? { patrol: { start: { x, y }, end: patrolEnd } } : {}),
	};
};

export const routePostVolume = function (post: RoutePost, terrain?: FieldTerrain): HitVolume {
	const { height, radius } = profiles[post.kind];
	return { x: post.x, y: post.y, radius, halfHeight: height / 2, elevation: groundHeight(terrain, post) + height / 2 };
};

const separation = function (a: Point, b: Point) { return Math.hypot(a.x - b.x, a.y - b.y); };
const turn = function (heading: number, goal: number, limit: number) {
	const delta = Math.atan2(Math.sin(goal - heading), Math.cos(goal - heading));
	return Math.abs(delta) <= limit ? goal : heading + Math.sign(delta) * limit;
};

// Trucks turn at the ends of a surveyed lane. Contact never pulls them off patrol.
const advancePatrol = function (post: RoutePost, dt: number) {
	if (!post.patrol) return;
	const goal = post.returning ? post.patrol.start : post.patrol.end;
	const bearing = Math.atan2(goal.y - post.y, goal.x - post.x);
	post.facing = turn(post.facing, bearing, dt * 2.8);
	if (post.facing !== bearing) return;
	const remaining = separation(post, goal);
	const travel = Math.min(remaining, dt * 34);
	post.x += Math.cos(bearing) * travel;
	post.y += Math.sin(bearing) * travel;
	if (travel === remaining) post.returning = !post.returning;
};

// Pull one idle vehicle from the posted garrison. No extra spawns, commander,
// formation leader, or interaction with the contract's kill requirement.
const callPatrol = function (post: RoutePost, enemies: readonly Unit[], priorityId: number | undefined, time: number) {
	let nearest: Unit | undefined;
	for (const enemy of enemies) {
		if (!isVehicleKind(enemy.kind) || enemy.hp <= 0 || enemy.engaged || enemy.commander || enemy.id === priorityId
			|| enemy.stationary || enemy.unmanned || enemy.entry) continue;
		if (!nearest || separation(enemy, post) < separation(nearest, post)) nearest = enemy;
	}
	if (nearest) nearest.engaged = true;
	post.broadcast = { time, answered: Boolean(nearest) };
};

interface Approach {
	mission: MissionRuntime;
	rigs: readonly HitVolume[];
	enemies: readonly Unit[];
	time: number;
	dt: number;
	damageScale: number;
}

export const operateRoutePost = function (post: RoutePost, { mission, rigs, enemies, time, dt, damageScale }: Approach): Shot | 'overrun' | undefined {
	const { terrain, timeOfDay } = mission.map;
	const profile = profiles[post.kind];
	post.flash = Math.max(0, post.flash - dt);
	post.cooldown = Math.max(0, post.cooldown - dt);
	advancePatrol(post, dt);
	let target: HitVolume | undefined;
	let range = timeOfDay === 'night' ? Math.min(280, profile.range) : profile.range;
	const elevation = groundHeight(terrain, post) + (profile.gun?.height ?? profile.height * .8);
	const eye = { x: post.x, y: post.y, elevation };
	for (const rig of rigs) {
		const distance = separation(post, rig);
		if (distance < RIG_RADIUS + profile.radius * .55) return 'overrun';
		if (distance > range || terrain && terrainShotFraction(terrain, eye, rig) !== undefined) continue;
		range = distance;
		target = rig;
	}
	if (post.kind === 'radio' && !post.broadcast) {
		post.alarm = target && mission.stage === 'active' ? post.alarm + dt / RADIO_SECONDS : 0;
		if (post.alarm >= 1 - 1e-9) {
			post.alarm = 1;
			callPatrol(post, enemies, mission.targetId, time);
		}
	}
	const gun = profile.gun;
	if (!gun) return;
	if (post.kind === 'infantry') {
		post.scatter = Math.max(0, Math.min(1, post.scatter + dt * (target && range < 135 ? 2.5 : -1)));
	}
	const bearing = target ? Math.atan2(target.y - post.y, target.x - post.x) : post.facing;
	post.angle = turn(post.angle, bearing, dt * 3.5);
	if (!target || post.scatter > .5) { post.round = 0; return; }
	if (post.cooldown > 0 || post.angle !== bearing) return;

	// Four short tracers, then a pause. Aim where the rig is now, so a quick
	// crossing takes far less fire than standing still in overlapping lanes.
	const origin: SpatialPoint = { x: post.x + Math.cos(bearing) * gun.reach, y: post.y + Math.sin(bearing) * gun.reach, elevation };
	const speed = 780;
	const flight = Math.hypot(range - gun.reach, target.elevation - elevation) / speed;
	post.flash = .12;
	post.round = (post.round + 1) % 4;
	post.cooldown = post.round ? .14 : 1.5;
	return {
		...origin, origin, age: 0, owner: post.id, kind: 'enemy', weapon: 'machine-gun', target: undefined, dashTracer: true,
		vx: (target.x - origin.x) / flight, vy: (target.y - origin.y) / flight, vElevation: (target.elevation - elevation) / flight,
		life: profile.range / speed + .08, damage: gun.damage * damageScale,
	};
};
