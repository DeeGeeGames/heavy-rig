import type { BufferGeometry } from 'three';
import type { FieldTerrain } from './field-terrain';
import { groundHeight } from './terrain-elevation';
import type { Point } from './simulation';

interface DecalPose extends Point { heading: number; scaleX: number; scaleZ: number; terrain: FieldTerrain }
const poses = new WeakMap<BufferGeometry, DecalPose>();

// A reshaped decal needs fresh heights even when its world pose is unchanged.
export const invalidateGroundGeometry = function (geometry: BufferGeometry) {
	poses.delete(geometry);
};

// Ground markings use their own flat XZ geometry. Adjust each vertex relative
// to the mesh origin, keeping the marking's existing clearance above the soil.
export const drapeGroundGeometry = function (geometry: BufferGeometry, terrain: FieldTerrain | undefined, origin: Point, heading = 0, scaleX = 1, scaleZ = scaleX) {
	const previous = poses.get(geometry);
	// A rig's position is backed by ECS getters. Read it once for the whole mesh.
	const { x: originX, y: originY } = origin;
	if (terrain?.elevation) {
		if (previous?.terrain === terrain && previous.x === originX && previous.y === originY && previous.heading === heading && previous.scaleX === scaleX && previous.scaleZ === scaleZ) return;
		poses.set(geometry, { x: originX, y: originY, heading, scaleX, scaleZ, terrain });
	} else {
		if (!previous) return;
		poses.delete(geometry);
	}
	const vertices = geometry.getAttribute('position');
	const cos = Math.cos(heading), sin = Math.sin(heading);
	const at = { x: originX, y: originY };
	const base = groundHeight(terrain, at);
	for (let i = 0; i < vertices.count; i++) {
		const x = vertices.getX(i) * scaleX, z = vertices.getZ(i) * scaleZ;
		at.x = originX + x * cos - z * sin;
		at.y = originY + x * sin + z * cos;
		vertices.setY(i, groundHeight(terrain, at) - base);
	}
	vertices.needsUpdate = true;
	geometry.computeBoundingSphere();
};
