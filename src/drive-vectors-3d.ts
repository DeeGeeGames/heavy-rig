import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Scene } from 'three';
import { fieldClippingPlanes } from './field-clipping';
import { ARENA, type CombatStateView, type Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import type { FieldTerrain } from './field-terrain';

const projectionSeconds = 1.1;
const minimumLength = 6;
const overlapTolerance = 0.85;
const shaftSegments = 12;
const layerVertices = (shaftSegments + 1) * 2 + 3;

const createArrow = function (scene: Scene, fill: string, order: number) {
	const geometry = new BufferGeometry();
	const positions = new Float32BufferAttribute(layerVertices * 2 * 3, 3).setUsage(DynamicDrawUsage);
	const colors = new Float32BufferAttribute(layerVertices * 2 * 4, 4);
	const indices: number[] = [];
	for (const [layer, color] of [new Color('#251e17'), new Color(fill)].entries()) {
		const start = layer * layerVertices;
		for (let i = 0; i < layerVertices; i++) colors.setXYZW(start + i, color.r, color.g, color.b, layer === 0 ? .78 : 1);
		for (let i = 0; i < shaftSegments; i++) {
			const a = start + i * 2;
			indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
		}
		const head = start + (shaftSegments + 1) * 2;
		indices.push(head, head + 1, head + 2);
	}
	geometry.setIndex(indices);
	geometry.setAttribute('position', positions);
	geometry.setAttribute('color', colors);
	const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, toneMapped: false });
	const mesh = new Mesh(geometry, material);
	mesh.visible = false;
	mesh.frustumCulled = false;
	mesh.renderOrder = order;
	scene.add(mesh);
	const at = { x: 0, y: 0 };
	return {
		update: function (origin: Readonly<Point>, vector: Readonly<Point> | undefined, terrain: FieldTerrain | undefined, field: { width: number; height: number }) {
			const speed = vector ? Math.hypot(vector.x, vector.y) : 0;
			const length = speed * projectionSeconds;
			mesh.visible = length > minimumLength;
			if (!mesh.visible || !vector) return;
			const dx = vector.x / speed, dy = vector.y / speed;
			material.opacity = Math.min(1, (length - minimumLength) / 22);
			material.clippingPlanes = fieldClippingPlanes(field);
			let index = 0;
			const vertex = function (distance: number, side: number) {
				at.x = origin.x + distance * dx - side * dy;
				at.y = origin.y + distance * dy + side * dx;
				positions.setXYZ(index++, at.x, groundHeight(terrain, at) + 1.5, at.y);
			};
			// Both arrows share a silhouette. Lay the shaded backing first,
			// then drape the narrower fill over it in the same mesh.
			for (const backing of [true, false]) {
				const shaft = backing ? 3.6 : 1.85;
				const halfHead = Math.min(backing ? 9.2 : 6.8, length * (backing ? .30 : .23));
				const tip = length - (backing ? 0 : 2.6);
				const shoulder = Math.max(0, tip - Math.min(17, length * .32));
				for (let i = 0; i <= shaftSegments; i++) {
					const distance = shoulder * i / shaftSegments;
					vertex(distance, -shaft); vertex(distance, shaft);
				}
				vertex(shoulder, -halfHead); vertex(shoulder, halfHead); vertex(tip, 0);
			}
			positions.needsUpdate = true;
		},
		dispose: function () { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
	};
};

export const createDriveVectors = function (scene: Scene) {
	const throttle = createArrow(scene, '#99b7c4', 11);
	const velocity = createArrow(scene, '#ffcb82', 12);
	return {
		update: function (state: CombatStateView, visible: boolean) {
			const { player, mission } = state;
			const vectors = visible ? player.driveVectors : undefined;
			const field = mission?.map ?? ARENA;
			// At matching speed and heading the target is fully covered. Treat
			// a sub-unit endpoint gap as coincident to avoid a flickering seam.
			const covered = vectors !== undefined && Math.hypot(vectors.actual.x - vectors.target.x, vectors.actual.y - vectors.target.y) * projectionSeconds < overlapTolerance;
			throttle.update(player, covered ? undefined : vectors?.target, mission?.map.terrain, field);
			velocity.update(player, covered ? vectors?.target : vectors?.actual, mission?.map.terrain, field);
		},
		dispose: function () { velocity.dispose(); throttle.dispose(); },
	};
};
