import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Scene } from 'three';
import { fieldClippingPlanes } from './field-clipping';
import { ARENA, type CombatStateView, type Point } from './simulation';
import { groundHeight } from './terrain-elevation';
import type { FieldTerrain } from './field-terrain';

const projectionSeconds = 1.1;
const minimumLength = 6;
const overlapTolerance = 0.85;
const shaftSegments = 12;
const headWidths = [1, .66, .33];
const shaftVertices = (shaftSegments + 1) * 2;
const layerVertices = shaftVertices + headWidths.length * 4;

const createArrow = function (scene: Scene, fill: string, order: number) {
	const geometry = new BufferGeometry();
	const positions = new Float32BufferAttribute(layerVertices * 2 * 3, 3).setUsage(DynamicDrawUsage);
	const colors = new Float32BufferAttribute(layerVertices * 2 * 4, 4);
	const indices: number[] = [];
	const quad = function (a: number) { indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); };
	for (const [layer, color] of [new Color('#0e1824'), new Color(fill)].entries()) {
		const start = layer * layerVertices;
		for (let i = 0; i < layerVertices; i++) colors.setXYZW(start + i, color.r, color.g, color.b, layer === 0 ? .9 : 1);
		for (let i = 0; i < shaftSegments; i++) quad(start + i * 2);
		for (let i = 0; i < headWidths.length; i++) quad(start + shaftVertices + i * 4);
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
				const shaft = backing ? 4 : 2;
				const halfHead = Math.min(10.5, length * .3);
				const head = Math.min(18, length * .32);
				const inset = backing ? 0 : Math.min(1.6, head * .1);
				const shoulder = length - head + inset;
				for (let i = 0; i <= shaftSegments; i++) {
					const distance = shoulder * i / shaftSegments;
					vertex(distance, -shaft); vertex(distance, shaft);
				}
				// Inset the color at every step so the dark tip still marks
				// the exact projected endpoint, even on a short vector.
				let from = shoulder;
				for (const [step, width] of headWidths.entries()) {
					const side = halfHead * width - inset;
					const to = length - head + head * (step + 1) / headWidths.length - inset;
					vertex(from, -side); vertex(from, side); vertex(to, -side); vertex(to, side);
					from = to;
				}
			}
			positions.needsUpdate = true;
		},
		dispose: function () { mesh.removeFromParent(); geometry.dispose(); material.dispose(); },
	};
};

export const createDriveVectors = function (scene: Scene) {
	const throttle = createArrow(scene, '#a8cbd8', 11);
	const velocity = createArrow(scene, '#ffc36d', 12);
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
