import { DoubleSide, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector2 } from 'three';
import { podBerthZ } from './launch-berths';
import type { TransportKind } from './transports';
import { drapeGroundGeometry } from './terrain-decals';
import { groundHeight } from './terrain-elevation';
import type { FieldTerrain } from './field-terrain';
import type { Point } from './simulation';

// Half outlines from nose to stern, mirrored about the ship centreline.
const outlines = {
	dropship: [[95, -233], [165, -185], [182, -185], [209, -197], [237, -197], [252, -179], [252, -117], [235, -100], [195, -100], [195, 102], [236, 102], [252, 119], [252, 181], [236, 198], [185, 198], [176, 210]],
	shuttle: [[64, -233], [106, -222], [169, -220], [194, -200], [194, -128], [169, -108], [145, -108], [145, 36], [178, 36], [194, 100], [194, 174], [188, 195], [140, 195], [140, 210]],
	pod: [[72, -110], [102, -82], [124, -105], [124, -90], [155, -78], [155, -54], [130, -42], [130, 42], [155, 54], [155, 78], [124, 90], [124, 105], [96, 109]],
} satisfies Record<TransportKind, [number, number][]>;

export const createDropshipShadow = function (yaw: number, kind: TransportKind = 'dropship') {
	const half = outlines[kind];
	const zOffset = kind === 'pod' ? podBerthZ : 0;
	const outline = half.map(function ([x, z]) { return new Vector2(x, -z - zOffset); });
	outline.push(...[...half].reverse().map(function ([x, z]) { return new Vector2(-x, -z - zOffset); }));
	const shape = new Shape(outline);
	shape.closePath();
	const geometry = new ShapeGeometry(shape).rotateX(-Math.PI / 2);
	const paint = new MeshBasicMaterial({ color: '#141a20', side: DoubleSide, transparent: true, opacity: .45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
	const root = new Mesh(geometry, paint); root.name = 'transport-ground-shadow'; root.rotation.y = yaw;
	return {
		root,
		update: function (terrain: FieldTerrain | undefined, hull: Point, altitude: number) {
			paint.opacity = Math.max(kind === 'pod' ? 0 : .15, .45 - altitude * .0005);
			root.visible = paint.opacity > 0;
			if (!root.visible) return;
			const at = { x: hull.x + 15 + altitude * .37, y: hull.y + 8 + altitude * .32 };
			root.position.set(at.x, groundHeight(terrain, at) + 1.05, at.y);
			drapeGroundGeometry(geometry, terrain, at, -root.rotation.y);
		},
		dispose: function () { root.removeFromParent(); geometry.dispose(); paint.dispose(); },
	};
};
