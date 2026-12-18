import { CylinderGeometry, Group, Mesh, ShaderMaterial, UniformsLib, UniformsUtils } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type LiftPort = readonly [x: number, z: number];

// One transparent draw for the four exhausts. The hot throat stays fixed to
// the bell as the tail grows, including when a ferry pitches into its dive.
export const createLiftExhaust = function (body: Group, ports: readonly LiftPort[], height: number, radius: number) {
	const jets = ports.map(function ([x, z]) {
		return new CylinderGeometry(radius, radius * .36, 1, 8, 1, true).translate(x, -.5, z);
	});
	const geometry = mergeGeometries(jets);
	for (const jet of jets) jet.dispose();
	if (!geometry) throw new Error('Incompatible lift exhausts');
	const material = new ShaderMaterial({
		transparent: true, depthWrite: false, toneMapped: false, fog: true,
		uniforms: UniformsUtils.clone(UniformsLib.fog),
		vertexShader: `
			varying vec2 jet;
			#include <fog_pars_vertex>
			void main() {
				jet = uv;
				vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
				gl_Position = projectionMatrix * mvPosition;
				#include <fog_vertex>
			}
		`,
		fragmentShader: `
			varying vec2 jet;
			#include <fog_pars_fragment>
			void main() {
				float tooth = .09 * mod(floor(jet.x * 24.), 2.);
				float heat = min(1., floor(6. * jet.y + tooth * 6.) / 5.);
				gl_FragColor = vec4(1., .13 + .79 * heat * heat, .015 + .5 * pow(heat, 4.), heat);
				#include <colorspace_fragment>
				#include <fog_fragment>
			}
		`,
	});
	const exhaust = new Mesh(geometry, material);
	exhaust.name = 'lift-exhaust'; exhaust.position.y = height; body.add(exhaust);
	const setThrust = function (level: number) {
		exhaust.visible = level > 0;
		exhaust.scale.y = radius * 3.5 * Math.min(1, Math.max(0, level));
	};
	setThrust(0);
	return { setThrust, dispose: function () { geometry.dispose(); material.dispose(); } };
};
