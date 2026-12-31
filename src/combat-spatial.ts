import { vec3, type Vector3D } from 'ecspresso';
import { castShape3D, type CastTarget3D, type Segment3D } from 'ecspresso/plugins/physics/collision3D';
import { getFrame, type FrameId } from './frames';
import type { FieldTerrain } from './field-terrain';
import { groundHeight } from './terrain-elevation';
import { SILO_HEAD_HEIGHT, siloLiftOffset } from './silo-turret-rig';
import type { EnemyKind, Point, PresetEnemyKind, Unit } from './simulation';
import type { SpatialPoint } from './weapon-rig';
import { VEHICLE_SCALE, VEHICLE_TARGET_ELEVATION } from './vehicle-dimensions';

export interface HitVolume extends SpatialPoint { radius: number; halfHeight: number }
export const ENEMY_RADIUS = 25;
export const EMPLACEMENT_RADIUS = 47;
export const RIG_RADIUS = 27;
export const BROOD_VOLUMES = {
	drone: { radius: 20, halfHeight: 18 },
	matriarch: { radius: 40, halfHeight: 42 },
} as const;
export type BroodKind = keyof typeof BROOD_VOLUMES;
const ENEMY_VOLUMES: Readonly<Record<PresetEnemyKind, { elevation: number; halfHeight: number }>> = {
	scout: { elevation: 36, halfHeight: 36 }, striker: { elevation: 45, halfHeight: 45 }, siege: { elevation: 65, halfHeight: 65 },
	tank: { elevation: VEHICLE_TARGET_ELEVATION.tank, halfHeight: 30 * VEHICLE_SCALE.tank }, artillery: { elevation: 36, halfHeight: 36 },
	helicopter: { elevation: VEHICLE_TARGET_ELEVATION.helicopter, halfHeight: 20 }, vtol: { elevation: VEHICLE_TARGET_ELEVATION.vtol, halfHeight: 22 },
};
export const aircraftGroundClearance = function (kind: 'helicopter' | 'vtol') {
	const body = ENEMY_VOLUMES[kind];
	return body.elevation - body.halfHeight;
};
export const isFixedEmplacement = function (kind: EnemyKind) {
	return kind === 'artillery' || kind === 'silo-turret';
};
export const enemyRadius = function (enemy: Unit) {
	if (enemy.brood) return BROOD_VOLUMES[enemy.brood].radius;
	return enemy.kind === 'artillery' ? EMPLACEMENT_RADIUS : enemy.catalog ? RIG_RADIUS : ENEMY_RADIUS;
};
export const siloTargetElevation = function (deployment: number) {
	return Math.max(0, SILO_HEAD_HEIGHT + siloLiftOffset(deployment)) / 2;
};
export const enemyVolume = function (enemy: Unit, terrain?: FieldTerrain): HitVolume {
	const point = { x: enemy.x, y: enemy.y };
	if (enemy.brood) {
		const volume = BROOD_VOLUMES[enemy.brood];
		return { ...point, ...volume, elevation: groundHeight(terrain, point) + volume.halfHeight };
	}
	if (enemy.catalog) return playerVolume(point, enemy.catalog.frameId, terrain);
	if (enemy.silo) {
		const halfHeight = siloTargetElevation(enemy.silo.deployment);
		return { ...point, radius: enemyRadius(enemy), halfHeight, elevation: groundHeight(terrain, point) + halfHeight };
	}
	const volume = ENEMY_VOLUMES[enemy.kind];
	return { ...point, radius: enemyRadius(enemy), halfHeight: volume.halfHeight, elevation: groundHeight(terrain, point) + volume.elevation };
};
export const playerVolume = function (point: Point, frame: FrameId, terrain?: FieldTerrain): HitVolume {
	const { chassisId, size } = getFrame(frame);
	const height = chassisId === 'longbow' ? 145 : chassisId === 'maul' || chassisId === 'rook' ? 125 : chassisId === 'blackstep' ? 116 : 90;
	const halfHeight = height * size / 2;
	return { x: point.x, y: point.y, elevation: groundHeight(terrain, point) + halfHeight, halfHeight, radius: RIG_RADIUS };
};
export const facilityVolume = function (point: Point, radius: number, terrain?: FieldTerrain): HitVolume {
	return { x: point.x, y: point.y, elevation: groundHeight(terrain, point) + 75, halfHeight: 75, radius };
};
export const spatialDistance = function (a: SpatialPoint, b: SpatialPoint): number { return Math.hypot(a.x - b.x, a.y - b.y, a.elevation - b.elevation); };
// Combat uses the map's x/y plane and keeps elevation on the third axis.
const position = function (point: SpatialPoint) { return vec3(point.x, point.y, point.elevation); };
export const hitSegment = function (from: SpatialPoint, to: SpatialPoint): Segment3D {
	return { from: position(from), to: position(to) };
};
export const hitPoint = function (point: Readonly<Vector3D>): SpatialPoint {
	return { x: point.x, y: point.y, elevation: point.z };
};
const ellipsoid = function (volume: HitVolume) {
	return { position: position(volume), shape: { radii: vec3(volume.radius, volume.radius, volume.halfHeight) } };
};
// ECSpresso breaks ties only on equal fractions. Different radii can round
// simultaneous hits in opposite directions, so quantize before it orders them.
const fractionScale = 1e12;
export const hitFractionTolerance = 1 / fractionScale;
// Keep the contact as the typed ID so a batch can reuse the same geometry
// while checking live health before each cast. Retracted silos have no volume.
export const volumeTargets = function <T extends { volume: HitVolume }>(contacts: readonly T[]): CastTarget3D<T>[] {
	const targets: CastTarget3D<T>[] = [];
	for (const contact of contacts) {
		if (contact.volume.halfHeight <= 0) continue;
		const hull = ellipsoid(contact.volume);
		targets.push({ id: contact, intersect: function (path) {
			const hit = castShape3D(path, hull);
			return hit && Math.round(hit.fraction * fractionScale) / fractionScale;
		} });
	}
	return targets;
};
export const hitVolumeFraction = function (from: SpatialPoint, to: SpatialPoint, target: HitVolume): number | undefined {
	if (target.halfHeight <= 0) return undefined;
	return castShape3D(hitSegment(from, to), ellipsoid(target))?.fraction;
};
export const pointAlong = function (from: SpatialPoint, to: SpatialPoint, fraction: number): SpatialPoint {
	return { x: from.x + (to.x - from.x) * fraction, y: from.y + (to.y - from.y) * fraction, elevation: from.elevation + (to.elevation - from.elevation) * fraction };
};
export const projectAim = function (body: Point, heading: number, target: SpatialPoint): SpatialPoint {
	const range = Math.hypot(target.x - body.x, target.y - body.y);
	return { x: body.x + Math.cos(heading) * range, y: body.y + Math.sin(heading) * range, elevation: target.elevation };
};
