import { Color, Group, InstancedMesh, Mesh, Object3D } from 'three';
import { createShipParts } from './launch-ship-parts';
import type { FieldTerrain } from './field-terrain';
import type { Wreck } from './simulation';
import { groundHeight } from './terrain-elevation';
import { randomSource } from './universe';
import type { VehicleDefeat, VehicleWreckPose } from './vehicle-destruction';
import { VEHICLE_SCALE } from './vehicle-dimensions';

const fragments = 13;
const palette = ['#846e60', '#596066', '#9e7756', '#5d5451', '#8c8475'].map(function (color) { return new Color(color); });

export const createVehicleDebrisAssets = function () {
	// A crumpled armor panel still attached to its sheared frame. All
	// thirteen pieces share one vertex-painted casting and one draw.
	const parts = createShipParts('#f7f1e5', '#858f96');
	const template = new Group();
	parts.hull(template, 'torn-plate', parts.steel, 'x', 0, [[-.88, .25, .36, .63], [.46, .54, .31, .88], [.83, .09, .24, .54]]);
	parts.box(template, 'sheared-frame', parts.accent, -.06, -.21, .14, 1.94, .95, 1.12).rotation.y = -.18;
	parts.box(template, 'flange', parts.trim, -.48, .26, .02, .23, 1.1, 1.7).rotation.z = .14;
	parts.batch(template);
	const panel = template.children[0];
	if (!(panel instanceof Mesh)) throw new Error('Missing wreckage casting');
	const part = new Object3D();
	return {
		create: function () {
			const root = new InstancedMesh(panel.geometry, parts.solid, fragments);
			root.name = 'vehicle-wreckage-pile'; root.castShadow = true; root.receiveShadow = true;
			let previous: { wreck: Wreck; terrain: FieldTerrain | undefined; breakup: number } | undefined;
			return {
				root,
				place: function (wreck: Wreck, vehicle: VehicleDefeat, pose: VehicleWreckPose, terrain: FieldTerrain | undefined) {
					const { breakup } = pose;
					if (previous?.wreck === wreck && previous.terrain === terrain && previous.breakup === breakup) return;
					previous = { wreck, terrain, breakup };
					const random = randomSource(Math.round(wreck.x * 31 + wreck.y * 79));
					const scale = VEHICLE_SCALE[vehicle.kind];
					const spread = (.57 + .43 * breakup) * scale;
					const emerge = Math.min(1, breakup * 2.1) * scale;
					root.position.set(wreck.x, groundHeight(terrain, wreck), wreck.y);
					for (let i = 0; i < fragments; i++) {
						const core = i < 5, angle = pose.heading + i * 2.4 + random() * .52;
						const radius = (core ? 6 + random() * 13 : 24 + random() * 15) * spread;
						const x = Math.cos(angle) * radius, z = Math.sin(angle) * radius;
						const height = core ? 4 + random() * 6 : 1.3 + random() * 2.1;
						const hop = core ? 0 : Math.sin(Math.PI * breakup) * (3 + random() * 7) * scale;
						const ground = groundHeight(terrain, { x: wreck.x + x, y: wreck.y + z }) - root.position.y;
						part.position.set(x, ground + height * .72 * emerge + hop, z);
						part.rotation.set(random() * .42 - .21, angle + random(), random() * .48 - .24);
						part.scale.set((core ? 12 + random() * 10 : 5 + random() * 9) * emerge, height * emerge, (core ? 8 + random() * 7 : 3 + random() * 4) * emerge);
						part.updateMatrix(); root.setMatrixAt(i, part.matrix);
						const tint = palette[i % palette.length]; if (tint) root.setColorAt(i, tint);
					}
					root.instanceMatrix.needsUpdate = true;
					if (root.instanceColor) root.instanceColor.needsUpdate = true;
					root.computeBoundingSphere();
				},
				dispose: function () { root.dispose(); },
			};
		},
		dispose: parts.dispose,
	};
};
