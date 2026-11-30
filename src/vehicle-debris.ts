import { Color, DodecahedronGeometry, InstancedMesh, MeshStandardMaterial, Object3D } from 'three';
import type { FieldTerrain } from './field-terrain';
import type { Wreck } from './simulation';
import { groundHeight } from './terrain-elevation';
import { randomSource } from './universe';
import type { VehicleDefeat, VehicleWreckPose } from './vehicle-destruction';
import { VEHICLE_SCALE } from './vehicle-dimensions';

const fragments = 13;
const palette = ['#54494a', '#3e4348', '#6c5c50', '#343537', '#76685b'].map(function (color) { return new Color(color); });

export const createVehicleDebrisAssets = function () {
	const geometry = new DodecahedronGeometry(1);
	const surface = new MeshStandardMaterial({ roughness: .88, metalness: .25, flatShading: true });
	const part = new Object3D();
	return {
		create: function () {
			const root = new InstancedMesh(geometry, surface, fragments);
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
		dispose: function () { geometry.dispose(); surface.dispose(); },
	};
};
