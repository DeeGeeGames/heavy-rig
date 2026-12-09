import { Color, Mesh, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, ShaderMaterial, UniformsLib, UniformsUtils, type Object3D, type WebGLRenderer } from 'three';

export const configureMiniatureRenderer = function (renderer: WebGLRenderer) {
	renderer.toneMapping = NeutralToneMapping;
	renderer.toneMappingExposure = 1.08;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = PCFShadowMap;
};

type Finish = 'armor' | 'structure';
const painted = new WeakSet<MeshStandardMaterial>();
const wash = `
	varying vec3 miniaturePoint;
	float paintHash(vec2 p) {
		vec3 q = fract(vec3(p.xyx) * .1031);
		q += dot(q, q.yzx + 33.33);
		return fract((q.x + q.y) * q.z);
	}
	float paintWash(vec2 p) {
		vec2 cell = floor(p), t = smoothstep(0., 1., fract(p));
		float a = mix(paintHash(cell), paintHash(cell + vec2(1., 0.)), t.x);
		float b = mix(paintHash(cell + vec2(0., 1.)), paintHash(cell + vec2(1., 1.)), t.x);
		return mix(.5, mix(a, b, t.y), 1. - smoothstep(.4, 1.5, length(fwidth(p))));
	}`;

// The mesh, its livery shader, and the normal/depth pipeline remain intact.
// Low metallic response and a soft, light-catching edge read as paint at scale.
const finishMaterial = function (material: MeshStandardMaterial, finish: Finish) {
	if (painted.has(material) || material.transparent) return;
	painted.add(material);
	const before = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	const edge = finish === 'armor' ? '.16' : '.075';
	const scale = finish === 'armor' ? '.12' : '.037';
	material.onBeforeCompile = function (shader, renderer) {
		before.call(this, shader, renderer);
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 miniaturePoint;')
			.replace('#include <begin_vertex>', `#include <begin_vertex>
	vec3 miniatureScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
	#ifdef USE_INSTANCING
		miniatureScale *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
	#endif
	miniaturePoint = position * miniatureScale * ${scale};`);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${wash}`)
			.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= .29;')
			.replace('#include <lights_physical_fragment>', `
	vec2 paintAxis = miniaturePoint.xz + vec2(.77, .49) * miniaturePoint.y;
	float wash = paintWash(paintAxis) * .65 + paintWash(paintAxis * vec2(1.7, 5.4)) * .35;
	diffuseColor.rgb *= .94 + .12 * wash;
	roughnessFactor = max(roughnessFactor, .78);
	#include <lights_physical_fragment>`)
			.replace('#include <opaque_fragment>', `
	vec3 paintEye = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
	float dryEdge = pow(1. - saturate(dot(normal, paintEye)), 3.);
	vec3 litPaint = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
	outgoingLight += dryEdge * ${edge} * litPaint;
	#include <opaque_fragment>`);
	};
	material.customProgramCacheKey = function () { return `${key}/miniature/${finish}`; };
	material.needsUpdate = true;
};

export const finishMiniature = function (root: Object3D, finish: Finish) {
	root.traverse(function (object) {
		if (!(object instanceof Mesh)) return;
		for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
			if (material instanceof MeshStandardMaterial) finishMaterial(material, finish);
		}
	});
};

export const miniatureContactShadow = function () {
	return new ShaderMaterial({
		uniforms: UniformsUtils.merge([UniformsLib.fog, { pigment: { value: new Color('#17141a') } }]),
		transparent: true, depthWrite: false, toneMapped: false, clipping: true, fog: true,
		vertexShader: `
			varying vec2 at;
			#include <clipping_planes_pars_vertex>
			#include <fog_pars_vertex>
			void main() {
				vec4 mvPosition = modelViewMatrix * vec4(position, 1.);
				gl_Position = projectionMatrix * mvPosition;
				at = uv * 2. - 1.;
				#include <clipping_planes_vertex>
				#include <fog_vertex>
			}`,
		fragmentShader: `
			varying vec2 at;
			uniform vec3 pigment;
			#include <clipping_planes_pars_fragment>
			#include <fog_pars_fragment>
			void main() {
				#include <clipping_planes_fragment>
				float opacity = .31 * (1. - smoothstep(.15, 1., length(at)));
				gl_FragColor = vec4(pigment, opacity);
				#include <colorspace_fragment>
				#include <fog_fragment>
			}`,
	});
};
