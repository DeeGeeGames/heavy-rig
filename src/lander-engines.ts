import { CylinderGeometry, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type LiftPort = readonly [x: number, z: number];

// One transparent draw for the four exhausts. The hot throat stays fixed to
// the bell as the tail grows, including when a ferry pitches into its dive.
export const createLiftExhaust = function (body: Group, ports: readonly LiftPort[], height: number, radius: number) {
	const jets = ports.map(function ([x, z]) {
		const jet = new CylinderGeometry(radius, radius * .36, 1, 8, 2, true).translate(x, -.5, z);
		const points = jet.getAttribute('position'), colors = new Float32BufferAttribute(new Float32Array(points.count * 4), 4);
		for (let i = 0; i < points.count; i++) {
			const heat = points.getY(i) + 1;
			colors.setXYZW(i, 1, .13 + .79 * heat ** 2, .015 + .5 * heat ** 4, heat);
		}
		jet.setAttribute('color', colors);
		return jet;
	});
	const geometry = mergeGeometries(jets);
	for (const jet of jets) jet.dispose();
	if (!geometry) throw new Error('Incompatible lift exhausts');
	const material = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
	const exhaust = new Mesh(geometry, material);
	exhaust.name = 'lift-exhaust'; exhaust.position.y = height; body.add(exhaust);
	const setThrust = function (level: number) {
		exhaust.visible = level > 0;
		exhaust.scale.y = radius * 3.5 * Math.min(1, Math.max(0, level));
	};
	setThrust(0);
	return { setThrust, dispose: function () { geometry.dispose(); material.dispose(); } };
};
