import { CircleGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, BufferGeometry, Line, LineBasicMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, angleDelta, CONE_HALF_ANGLE, coneRange, type CombatStateView } from './simulation';
import { TORSO_LIMIT } from './torso-arc';
import { drapeGroundGeometry, invalidateGroundGeometry } from './terrain-decals';
import { groundHeight } from './terrain-elevation';
import { fieldClippingPlanes } from './field-clipping';

const radius = 192;
const stopStart = radius * 0.65;
const stopEnd = radius + 9;
const dotCount = 8;
const dotSpacing = 9.5;

export const createFiringArc = function () {
	const parts: BufferGeometry[] = [];
	const teal = new Color('#85efd4');
	const backing = new Color('#142d2c');
	const add = function (part: BufferGeometry, color: Color, opacity: number) {
		const colors = new Float32BufferAttribute(part.getAttribute('position').count * 4, 4);
		for (let i = 0; i < colors.count; i++) colors.setXYZW(i, color.r, color.g, color.b, opacity);
		part.setAttribute('color', colors);
		parts.push(part);
	};
	const band = function (width: number, color: Color, opacity: number) {
		const ring = new RingGeometry(radius - width / 2, radius + width / 2, 100, 1, -TORSO_LIMIT, TORSO_LIMIT * 2);
		add(ring.rotateX(-Math.PI / 2), color, opacity);
	};
	const mark = function (angle: number, start: number, end: number, width: number, color: Color, opacity: number) {
		const plane = new PlaneGeometry(end - start, width);
		add(plane.rotateX(-Math.PI / 2).translate((start + end) / 2, 0, 0).rotateY(-angle), color, opacity);
	};
	const dot = function (angle: number, distance: number, size: number, color: Color, opacity: number) {
		const circle = new CircleGeometry(size, 12);
		add(circle.rotateX(-Math.PI / 2).translate(distance * Math.cos(angle), 0, distance * Math.sin(angle)), color, opacity);
	};

	// The dark backing stabilizes contrast over terrain. Batch it and the
	// colored markings in draw order so the whole indicator uses one mesh.
	band(4, backing, 0.67);
	band(1.8, teal, 0.72);
	mark(0, radius - 8, radius + 8, 2.7, teal, 0.95);
	for (const angle of [-TORSO_LIMIT, TORSO_LIMIT]) {
		mark(angle, stopStart, stopEnd, 7, backing, 0.72);
		mark(angle, stopStart, stopEnd, 3.3, teal, 0.95);
		for (let i = 0; i < dotCount; i++) {
			const distance = stopEnd + (i + 1) * dotSpacing;
			const opacity = 0.95 - 0.30 * i / (dotCount - 1);
			dot(angle, distance, 2.6, backing, opacity * 0.8);
			dot(angle, distance, 1.9, teal, opacity);
		}
	}
	const geometry = mergeGeometries(parts);
	for (const part of parts) part.dispose();
	if (!geometry) throw new Error('Cannot batch firing arc geometry');

	// Keep the markings on the playable surface when a mech turns at its edge.
	const material = new MeshBasicMaterial({
		vertexColors: true,
		transparent: true,
		depthWrite: false,
		toneMapped: false,
		clippingPlanes: fieldClippingPlanes(ARENA),
	});
	const mesh = new Mesh(geometry, material);
	mesh.name = 'player-firing-arc';
	mesh.visible = false;
	mesh.renderOrder = 10;

	return {
		mesh,
		update: function (state: CombatStateView, visible: boolean) {
			mesh.visible = visible;
			if (!visible) return;
			const { player, mission } = state;
			const terrain = mission?.map.terrain;
			mesh.position.set(player.x, groundHeight(terrain, player) + 1.5, player.y);
			mesh.rotation.y = -player.angle;
			drapeGroundGeometry(geometry, terrain, player, player.angle);
			material.clippingPlanes = fieldClippingPlanes(mission?.map ?? ARENA);
		},
		dispose: function () { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
	};
};

// Share the draped vertices with the outline so both follow the same slopes.
export const createAssistCone = function () {
	const arc = 12, rings = 96;
	const geometry = new RingGeometry(0, 1, arc, rings).rotateX(-Math.PI / 2);
	let previousRange = 0, previousHalf = 0;
	const vertices = geometry.getAttribute('position');
	const perimeter = new BufferGeometry().setAttribute('position', vertices);
	const indices: number[] = [];
	for (let i = 0; i < rings; i++) indices.push(i * (arc + 1));
	for (let i = 0; i <= arc; i++) indices.push(rings * (arc + 1) + i);
	for (let i = rings - 1; i >= 0; i--) indices.push(i * (arc + 1) + arc);
	perimeter.setIndex(indices);
	const style = { transparent: true, depthWrite: false, toneMapped: false, clippingPlanes: fieldClippingPlanes(ARENA) };
	const mesh = new Mesh(geometry, new MeshBasicMaterial({ ...style, color: '#64eddb', opacity: .14 }));
	const edge = new Line(perimeter, new LineBasicMaterial({ ...style, color: '#8af8e4', opacity: .8 }));
	mesh.add(edge);
	mesh.visible = false;
	mesh.renderOrder = 8;
	edge.renderOrder = 9;
	edge.frustumCulled = false;

	return {
		mesh,
		update: function (state: CombatStateView, direction: number | undefined) {
			mesh.visible = false;
			if (direction === undefined) return;
			const { player, mission } = state;
			const terrain = mission?.map.terrain;
			const bearing = angleDelta(player.angle, direction);
			const start = Math.max(-TORSO_LIMIT, bearing - CONE_HALF_ANGLE);
			const end = Math.min(TORSO_LIMIT, bearing + CONE_HALF_ANGLE);
			if (start >= end) return;
			mesh.visible = true;
			const heading = player.angle + (start + end) / 2;
			const range = coneRange(state);
			// Keep both boundaries circular as range changes or the torso reaches a stop.
			const half = (end - start) / 2;
			if (range !== previousRange || Math.abs(half - previousHalf) > 1e-9) {
				previousRange = range;
				previousHalf = half;
				for (let i = 0; i <= arc; i++) {
					const angle = half * (1 - 2 * i / arc);
					const dx = Math.cos(angle), dz = Math.sin(angle);
					for (let j = 0; j <= rings; j++) {
						const distance = radius + (range - radius) * j / rings;
						vertices.setXYZ(j * (arc + 1) + i, distance * dx, 0, distance * dz);
					}
				}
				vertices.needsUpdate = true;
				geometry.computeBoundingSphere();
				invalidateGroundGeometry(geometry);
			}
			mesh.rotation.y = -heading;
			mesh.position.set(player.x, groundHeight(terrain, player) + 1.5, player.y);
			drapeGroundGeometry(geometry, terrain, player, heading);
			mesh.material.clippingPlanes = edge.material.clippingPlanes = fieldClippingPlanes(mission?.map ?? ARENA);
		},
		dispose: function () {
			mesh.removeFromParent(); geometry.dispose(); perimeter.dispose(); mesh.material.dispose(); edge.material.dispose();
		},
	};
};
