import { Color, DataTexture, Float32BufferAttribute, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, BufferGeometry, Line, LineBasicMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA, coneRange, type CombatStateView } from './simulation';
import { drapeGroundGeometry, invalidateGroundGeometry } from './terrain-decals';
import { groundHeight } from './terrain-elevation';
import { fieldClippingPlanes } from './field-clipping';
import { armorColor, sectionArcs, type Section } from './rig-armor';
import { CONE_HALF_ANGLE, TARGETING_LIMIT } from './torso-arc';

const radius = 192;
const backing = new Color('#0e1824');
const ivory = new Color('#defff5');

const tint = function (part: BufferGeometry, color: Color, opacity: number) {
	const colors = new Float32BufferAttribute(part.getAttribute('position').count * 4, 4);
	for (let i = 0; i < colors.count; i++) colors.setXYZW(i, color.r, color.g, color.b, opacity);
	part.setAttribute('color', colors);
	return part;
};

// The unfiltered strip follows the draped ring from inside to outside. This
// keeps the steps fixed to the targeting limits as the ground or range changes.
const bandedFill = function (geometry: RingGeometry, opacities: readonly number[]) {
	const { thetaSegments, phiSegments } = geometry.parameters;
	const uv = geometry.getAttribute('uv');
	for (let i = 0; i < uv.count; i++) uv.setXY(i, Math.floor(i / (thetaSegments + 1)) / phiSegments, .5);
	// Three reads the green channel of alpha maps.
	const bytes = Uint8Array.from(opacities.flatMap(function (alpha) { return [0, Math.round(alpha * 255), 0, 255]; }));
	const alphaMap = new DataTexture(bytes, opacities.length, 1);
	alphaMap.needsUpdate = true;
	return new Mesh(geometry, new MeshBasicMaterial({
		color: '#65efda', alphaMap, transparent: true, depthWrite: false, toneMapped: false, clippingPlanes: fieldClippingPlanes(ARENA),
	}));
};

export const createFiringArc = function () {
	const parts: BufferGeometry[] = [];
	const paint = new Color();
	let offset = 0;
	const band = function (section: Section, width: number, color: Color, opacity: number) {
		const [start, end] = sectionArcs[section];
		// Rotating the XY ring onto the ground negates its angles. Leave
		// two degrees clear at each end, including the dark backing.
		const radians = Math.PI / 180;
		const part = new RingGeometry(radius - width / 2, radius + width / 2, 32, 1,
			(2 - end) * radians, (end - start - 4) * radians).rotateX(-Math.PI / 2);
		parts.push(tint(part, color, opacity));
		const first = offset;
		offset += part.getAttribute('position').count;
		return { section, first, end: offset, color: armorColor(1) };
	};
	const sections = (['front', 'left', 'right', 'rear'] as const).map(function (section) {
		band(section, 7.5, backing, .9);
		return band(section, 4, paint.set(armorColor(1)), 1);
	});
	const geometry = mergeGeometries(parts);
	for (const part of parts) part.dispose();
	if (!geometry) throw new Error('Cannot batch firing arc geometry');
	const colors = geometry.getAttribute('color');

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
	// Armor follows the torso. The shaded sector and all three ticks follow the legs.
	const marks = [0, -TARGETING_LIMIT, TARGETING_LIMIT].flatMap(function (angle) {
		const length = angle === 0 ? 20 : 34;
		const width = angle === 0 ? 4 : 5;
		const block = function (size: number, span: number, offset: number, color: Color) {
			return tint(new PlaneGeometry(size, span).rotateX(-Math.PI / 2)
				.translate(radius + offset, 0, 0).rotateY(-angle), color, 1);
		};
		// Square caps distinguish the traverse stops from the short heading tick.
		const stem = [block(length + 4, width + 4, 0, backing), block(length, width, 0, ivory)];
		if (angle === 0) return stem;
		const cap = length / 2 - 3;
		return [block(10, 16, cap, backing), ...stem, block(6, 12, cap, ivory)];
	});
	const ticks = mergeGeometries(marks);
	for (const mark of marks) mark.dispose();
	if (!ticks) throw new Error('Cannot batch firing arc markings');
	const tick = new Mesh(ticks,
		new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
	tick.renderOrder = 11;
	mesh.add(tick);
	const sector = bandedFill(
		new RingGeometry(0, radius, 64, 16, -TARGETING_LIMIT, 2 * TARGETING_LIMIT).rotateX(-Math.PI / 2),
		[.12, .12, .12, .16, .16, .16, .16, .16, .21, .21, .21, .21, .21, .21, .21, .3],
	);
	sector.renderOrder = 7;
	tick.add(sector);

	return {
		mesh,
		update: function (state: CombatStateView, visible: boolean) {
			mesh.visible = visible;
			if (!visible) return;
			const { player, mission } = state;
			const terrain = mission?.map.terrain;
			mesh.position.set(player.x, groundHeight(terrain, player) + 1.5, player.y);
			mesh.rotation.y = -player.turret;
			tick.rotation.y = player.turret - player.angle;
			drapeGroundGeometry(geometry, terrain, player, player.turret);
			drapeGroundGeometry(tick.geometry, terrain, player, player.angle);
			drapeGroundGeometry(sector.geometry, terrain, player, player.angle);
			material.clippingPlanes = tick.material.clippingPlanes = sector.material.clippingPlanes = fieldClippingPlanes(mission?.map ?? ARENA);
			for (const band of sections) {
				const color = armorColor(player.armor?.[band.section] ?? 1);
				if (color === band.color) continue;
				band.color = color;
				paint.set(color);
				for (let i = band.first; i < band.end; i++) colors.setXYZ(i, paint.r, paint.g, paint.b);
				colors.needsUpdate = true;
			}
		},
		dispose: function () {
			mesh.removeFromParent(); geometry.dispose(); material.dispose();
			tick.geometry.dispose(); tick.material.dispose();
			sector.geometry.dispose(); sector.material.alphaMap?.dispose(); sector.material.dispose();
		},
	};
};

// Share the draped vertices with the outline so both follow the same slopes.
export const createAssistCone = function () {
	const arc = 12, rings = 96;
	const geometry = new RingGeometry(0, 1, arc, rings).rotateX(-Math.PI / 2);
	let previousRange = 0;
	const vertices = geometry.getAttribute('position');
	const perimeter = new BufferGeometry().setAttribute('position', vertices);
	const indices: number[] = [];
	for (let i = 0; i < rings; i++) indices.push(i * (arc + 1));
	for (let i = 0; i <= arc; i++) indices.push(rings * (arc + 1) + i);
	for (let i = rings - 1; i >= 0; i--) indices.push(i * (arc + 1) + arc);
	perimeter.setIndex(indices);
	const style = { transparent: true, depthWrite: false, toneMapped: false, clippingPlanes: fieldClippingPlanes(ARENA) };
	const mesh = bandedFill(geometry, [.16, .13, .13, .13, .1, .1, .1, .16]);
	const edge = new Line(perimeter, new LineBasicMaterial({ ...style, color: '#8eeadd', opacity: .94 }));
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
			mesh.visible = true;
			const heading = direction;
			const range = coneRange(state);
			if (range !== previousRange) {
				previousRange = range;
				for (let i = 0; i <= arc; i++) {
					const angle = CONE_HALF_ANGLE * (1 - 2 * i / arc);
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
			mesh.removeFromParent(); geometry.dispose(); perimeter.dispose(); mesh.material.alphaMap?.dispose(); mesh.material.dispose(); edge.material.dispose();
		},
	};
};
