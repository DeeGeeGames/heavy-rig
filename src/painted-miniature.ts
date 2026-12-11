import { BoxGeometry, Color, InstancedMesh, Mesh, MeshStandardMaterial, NeutralToneMapping, PCFShadowMap, ShaderMaterial, UniformsLib, UniformsUtils, type Object3D, type WebGLRenderer } from 'three';
import { prepareMiniatureEdges } from './miniature-edges';

export const configureMiniatureRenderer = function (renderer: WebGLRenderer) {
	renderer.toneMapping = NeutralToneMapping;
	renderer.toneMappingExposure = 1.08;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = PCFShadowMap;
};

type Finish = 'armor' | 'structure';
const painted = new WeakSet<MeshStandardMaterial>();

// Terrain can use this noise on its own in the atlas or underneath the finish.
export const paintWashGLSL = `
	#ifndef MINIATURE_WASH
	#define MINIATURE_WASH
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
	}
	#endif`;

// gl_VertexID cycles over independent triangle corners. Screen derivatives
// hold the drybrush to about one pixel, then fade it on subpixel details.
const armor = {
	varyings: 'varying vec3 corner, ridge; varying vec2 stripe;',
	attributes: 'attribute vec3 paintEdges; attribute vec2 paintStripe;',
	vertex: `
		corner = vec3(0.);
		corner[gl_VertexID % 3] = 1.;
		ridge = paintEdges;
		stripe = paintStripe;`,
	scale: '.12',
	coat: `
		vec3 widths = max(fwidth(corner), vec3(.0001));
		vec3 mask = (1. - smoothstep(vec3(.015), vec3(.84 + brush * .35), corner / widths))
			* ridge * (1. - smoothstep(vec3(.19), vec3(.85), widths));
		float edgeCatch = max(max(mask.x, mask.y), mask.z) * (.095 + .58 * upper + .43 * facingKey) * (.19 + brush * 1.26);
		float pigmentValue = dot(basePigment, vec3(.22, .70, .08));
		float grit = paintWash(paintAxis * vec2(5.3, 9.1) + 3.06);
		float lightfall = .66 + .47 * upper + .6 * (brush - .5) + .31 * (grit - .5);
		vec3 midtone = .016 + pow(max(basePigment, vec3(.0002)), vec3(.89)) * .96;
		diffuseColor.rgb = mix(basePigment, midtone, .5 * smoothstep(0., .15, pigmentValue)) * lightfall;
		float s = stripe.x * 1.19 + (grit - .5) * .018;
		float aa = max(.006, fwidth(s) * .68);
		if (stripe.y > .3 && pigmentValue > .17) {
			float band = 1. - smoothstep(.045 - aa, .045 + aa, abs(s - .50));
			band = max(band, 1. - smoothstep(.014 - aa, .014 + aa, abs(s - .595)));
			band *= (1. - .38 * smoothstep(.68, .92, grit)) * smoothstep(.3, .5, stripe.y);
			diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.019, .033, .036), band);
		}`,
	highlight: `
		// Cool bounce on shadowed armor, leaving the darkest joints inked in.
		float shadow = 1. - smoothstep(.03, .22, dot(outgoingLight, vec3(.22, .70, .08)));
		float ink = 1. - smoothstep(.008, .087, pigmentValue);
		outgoingLight += vec3(.017, .031, .038) * (.28 + .61 * upper + .19 * wash) * shadow * (1. - .67 * ink);
		outgoingLight += basePigment * vec3(.126, .195, .197) * (.50 + .5 * upper);
		outgoingLight += edgeCatch * (vec3(.171, .17, .135) + basePigment * .57) * (.55 + .45 * smoothstep(0., .12, pigmentValue));
		vec3 paintEye = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
		outgoingLight += pow(1. - saturate(dot(normal, paintEye)), 3.) * vec3(.023, .032, .038);`,
};

const structure = {
	varyings: 'varying vec2 boxUv;',
	attributes: 'attribute vec2 paintBoxUv;',
	vertex: 'boxUv = paintBoxUv;',
	scale: '.037',
	coat: `
		float grit = paintWash(paintAxis * vec2(10.3, 13.8) + 3.06);
		diffuseColor.rgb *= .92 + .12 * upper + .34 * (brush - .5) + .159 * (grit - .5);
		#ifdef USE_INSTANCING
			// Only boxes have face-local UVs. The unbound attribute on other
			// batches is constant, so cylinders and foliage skip this wash.
			vec2 widths = fwidth(boxUv);
			float edgeCatch = 0.;
			if (min(widths.x, widths.y) > .00001) {
				vec2 cut = (.5 - abs(boxUv - .5)) / widths;
				edgeCatch = (1. - smoothstep(.05, 1.6, min(cut.x, cut.y))) * (.35 + .85 * brush)
					* (.21 + upper * .78 + facingKey * .56) * (1. - smoothstep(.06, .53, max(widths.x, widths.y)));
				float damp = mix(.48, .98, smoothstep(0., .37, boxUv.y + .22 * (wash - .5)));
				diffuseColor.rgb *= mix(damp, 1., abs(paintNormal.y));
			}
		#endif`,
	highlight: `
		outgoingLight += vec3(.006, .009, .014) * (.79 + .35 * upper);
		#ifdef USE_INSTANCING
			outgoingLight += edgeCatch * (vec3(.076, .071, .062) + basePigment * .20);
		#endif`,
};

// Layer matte paint over the existing material, including faction and custom
// liveries. Grain stays in the part's local space as the rig articulates.
const finishMaterial = function (material: MeshStandardMaterial, finish: Finish) {
	if (painted.has(material)) return;
	painted.add(material);
	const before = material.onBeforeCompile;
	const key = material.customProgramCacheKey();
	const paint = finish === 'armor' ? armor : structure;
	const varyings = `varying vec3 miniaturePoint;\n${paint.varyings}`;
	material.onBeforeCompile = function (shader, renderer) {
		before.call(this, shader, renderer);
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', `#include <common>\n${varyings}\n${paint.attributes}`)
			.replace('#include <begin_vertex>', `#include <begin_vertex>
		${paint.vertex}
		vec3 miniatureScale = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
		#ifdef USE_INSTANCING
			miniatureScale *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
		#endif
		miniaturePoint = position * miniatureScale * ${paint.scale};`);
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>\n${varyings}\n${paintWashGLSL}`)
			.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= .29;')
			.replace('#include <lights_physical_fragment>', `
		vec2 paintAxis = miniaturePoint.xz + vec2(.77, .49) * miniaturePoint.y;
		float wash = paintWash(paintAxis) * .65 + paintWash(paintAxis * vec2(1.7, 5.4)) * .35;
		float brush = .56 * wash + .44 * paintWash(paintAxis * vec2(3.3, 2.5) + 8.);
		vec3 paintNormal = inverseTransformDirection(normal, viewMatrix);
		float upper = smoothstep(-.66, .98, paintNormal.y);
		float facingKey = 0.;
		#if NUM_DIR_LIGHTS > 0
			facingKey = saturate(dot(normal, directionalLights[0].direction));
		#endif
		vec3 basePigment = diffuseColor.rgb;
		${paint.coat}
		roughnessFactor = max(roughnessFactor, .78);
		#include <lights_physical_fragment>`)
			.replace('#include <opaque_fragment>', `${paint.highlight}\n#include <opaque_fragment>`);
	};
	material.customProgramCacheKey = function () { return `${key}/miniature/${finish}`; };
	material.needsUpdate = true;
};

export const finishMiniature = function (root: Object3D, finish: Finish) {
	root.traverse(function (object) {
		if (!(object instanceof Mesh)) return;
		for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
			if (!(material instanceof MeshStandardMaterial) || material.transparent) continue;
			if (finish === 'armor') prepareMiniatureEdges(object);
			// Boxes, tanks and curved roofs can share a material. Alias only the
			// box UVs, reusing the existing buffer without splitting the batch.
			else if (object instanceof InstancedMesh && object.geometry instanceof BoxGeometry) {
				object.geometry.setAttribute('paintBoxUv', object.geometry.getAttribute('uv'));
			}
			finishMaterial(material, finish);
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
				float opacity = .49 * (1. - smoothstep(.03, 1., length(at)));
				gl_FragColor = vec4(pigment, opacity);
				#include <colorspace_fragment>
				#include <fog_fragment>
			}`,
	});
};
