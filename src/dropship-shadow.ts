import { DoubleSide, Mesh, MeshBasicMaterial, Shape, ShapeGeometry, Vector2 } from 'three';
import { DROPSHIP_WIDTH, podBerthZ, shuttleBeamScale } from './launch-berths';
import type { TransportKind } from './transports';
import { drapeGroundGeometry } from './terrain-decals';
import { groundHeight } from './terrain-elevation';
import type { FieldTerrain } from './field-terrain';
import type { Point } from './simulation';

// Plan view of the transport, including both outboard lift pods.
const silhouette = [[-78, -207], [78, -207], [110, -155], [110, -92], [135, -92], [140, -148], [175, -130], [180, 101], [157, 143], [128, 136], [119, 95], [108, 95], [107, 196], [-107, 196], [-108, 95], [-119, 95], [-128, 136], [-157, 143], [-180, 101], [-175, -130], [-140, -148], [-135, -92], [-110, -92], [-110, -155]] as const;
const capsule = [[-72, -110], [72, -110], [102, -80], [154, -82], [154, -49], [129, -43], [129, 47], [154, 49], [154, 82], [108, 83], [96, 108], [-96, 108], [-108, 83], [-154, 82], [-154, 49], [-129, 47], [-129, -43], [-154, -49], [-154, -82], [-102, -80]] as const;

export const createDropshipShadow = function (yaw: number, kind?: TransportKind) {
	const beam = DROPSHIP_WIDTH / 360 * (kind === 'shuttle' ? shuttleBeamScale : 1);
	const outline = kind === 'pod'
		? capsule.map(function ([x, z]) { return new Vector2(x, -(z + podBerthZ)); })
		: silhouette.map(function ([x, z]) { return new Vector2(x * beam, -z); });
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
