import { createStackGround } from './stack-field';
import { createDropship } from './launch-ships';
import type { TerrainBakeSource } from './terrain-bake';
import { createStackBuildings, stackShadowLayer } from './stack-buildings';
import type { BuildingCover } from './player-cover-contour';
import { Color, Mesh, MeshStandardMaterial, Points, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type BufferGeometry, type DirectionalLight, type Group, type OrthographicCamera, type PerspectiveCamera, type WebGLRenderer, type Scene } from 'three';
import { createPlateCache, stackDensity, type PlateSamples } from './stack-plates';
import { stackPaint } from './stack-paint';

const makeInk = function (frame: { pixelScale: { value: number }; sunward: { value: Vector3 } }, source?: MeshStandardMaterial, maul = false, flight = false) {
	const coat = source && stackPaint.get(source);
	const uniforms = { ...frame, tint: { value: new Color() }, glow: { value: new Color() }, daylight: { value: 1 } };
	const material = new ShaderMaterial({
		uniforms: { ...UniformsUtils.merge([UniformsLib.fog, UniformsLib.lights]), ...uniforms, ...coat?.uniforms },
		toneMapped: false, lights: true, fog: true, clipping: true,
		defines: { FLIGHT: flight ? 1 : 0, OUTLINE: source ? 0 : 1, DENSITY: stackDensity.toFixed(1), GOLD: maul ? 1 : 0 },
		vertexShader: `
			#include <common>
			#include <colorspace_pars_fragment>
			#include <fog_pars_vertex>
			#include <clipping_planes_pars_vertex>
			#if OUTLINE == 0
				#include <shadowmap_pars_vertex>
			#endif
			attribute vec3 pigment, sourceColor;
			uniform float pixelScale, daylight;
			uniform vec3 sunward, tint, glow;
			${coat?.shader ?? 'vec3 stackCoat(vec3 paint, vec3 local) { return paint; }'}
			varying vec3 ink;
			void main() {
				vec3 local = (position.xzy + .5) / DENSITY;
				vec4 mvPosition = modelViewMatrix * vec4(local, 1.);
				// The flight camera and turntable use perspective. Keep point
				// coverage and the outline centered as the camera moves.
				bool perspective = isPerspectiveMatrix(projectionMatrix);
				float distanceScale = perspective ? max(1., -mvPosition.z) : 1.;
				float pitch = length(modelViewMatrix[0].xyz) / DENSITY;
				float footprint = pixelScale * pitch / distanceScale;
				gl_PointSize = max(1.32, 1.72 * footprint);
				#if OUTLINE == 1
					// At oblique angles a large rim can poke through the next
					// row of texels on a flat roof. Push it behind that row.
					float bias = max(5., 5. * pitch);
					if (perspective) mvPosition.xy *= 1. + bias / distanceScale;
					mvPosition.z -= bias;
					gl_PointSize += clamp(footprint * 2.55, 1.4, 5.);
					ink = vec3(.06, .085, .145);
				#else
					vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
					vec3 viewNormal = mat3(viewMatrix) * worldNormal;
					vec3 transformedNormal = viewNormal;
					vec4 worldPosition = modelMatrix * vec4(local, 1.);
					#include <shadowmap_vertex>
					float sun = dot(worldNormal, sunward);
					float power = .66 + .15 * worldNormal.y + .47 * max(0., sun) + .11 * min(0., sun);
					if (viewNormal.z < .1) power *= .81;
					vec3 paint = stackCoat(pigment, local);
					#if GOLD == 1
						if (pigment.r > pigment.g * 1.4) paint = pigment.r * vec3(1.13,.862,.39);
					#endif
					ink = paint * power;
					ink += vec3(0.,0.,.07)*max(0.,1.-power);
					ink *= daylight;
					if (pigment.g > .88 && pigment.b > .81 || pigment.r > .99 && pigment.b < .2 && pigment.g < .45) ink = paint;
					ink = ink * tint + glow;
				#endif
				gl_Position = projectionMatrix * mvPosition;
				#include <fog_vertex>
				#include <clipping_planes_vertex>
			}`,
		fragmentShader: `
			#include <common>
			#include <fog_pars_fragment>
			#include <clipping_planes_pars_fragment>
			#if OUTLINE == 0
				#include <bsdfs>
				#include <lights_pars_begin>
				#include <shadowmap_pars_fragment>
				#include <shadowmask_pars_fragment>
			#endif
			varying vec3 ink;
			void main() {
				#include <clipping_planes_fragment>
				gl_FragColor = vec4(ink, 1.);
				#if OUTLINE == 0
					gl_FragColor.rgb *= mix(.76, 1., step(.5, getShadowMask()));
				#endif
				#if FLIGHT == 1
					// The flight target stores linear light before its final color pass.
					gl_FragColor = sRGBTransferEOTF(gl_FragColor);
				#endif
				#include <fog_fragment>
			}`,
	});
	return { material, uniforms };
};

export interface StackViews {
	add: (root: Group) => void;
	remove: (root: Group) => void;
}

const samples: PlateSamples = new WeakMap();

// The model hierarchy remains authoritative for articulation, weapon exits,
// shadows, cover and sight. Substitute point sprites for the color pass only.
export const createActorStacks = function (scene: Scene, camera: OrthographicCamera | PerspectiveCamera, sun: DirectionalLight, flight = false) {
	const frame = { pixelScale: { value: 1 }, sunward: { value: new Vector3() } };
	// Flight shots already draw one depth contour around the entire scene.
	const line = flight ? undefined : makeInk(frame);
	const cache = createPlateCache(samples);
	const bind = function (root: Group) {
		const gold = root.name.startsWith('authored-maul') && root.userData['mechSkin'] === 'original';
		const surfaces = new Map<MeshStandardMaterial, ReturnType<typeof makeInk>>();
		let clippedRim: ReturnType<typeof makeInk> | undefined;
		const parts: { source: Mesh; fill: Points<BufferGeometry, ShaderMaterial>; rim: Points | undefined; mask: number }[] = [];
		for (const { source, finish, geometry, unit, warden } of cache.parts(root)) {
			const plate = cache.get({ geometry, unit, warden });
			if (!plate) continue;
			let surface = surfaces.get(finish);
			if (!surface) {
				surface = makeInk(frame, finish, gold, flight);
				surface.material.clippingPlanes = finish.clippingPlanes;
				surfaces.set(finish, surface);
			}
			if (line && finish.clippingPlanes && !clippedRim) {
				clippedRim = makeInk(frame);
				clippedRim.material.clippingPlanes = finish.clippingPlanes;
			}
			const rimMaterial = finish.clippingPlanes && clippedRim ? clippedRim.material : line?.material;
			const fill = new Points(plate, surface.material), rim = rimMaterial && new Points(plate, rimMaterial);
			fill.scale.setScalar(unit); rim?.scale.setScalar(unit);
			fill.receiveShadow = true;
			parts.push({ source, fill, rim, mask: source.layers.mask });
		}
		return {
			show: function () {
				for (const [finish, surface] of surfaces) {
					surface.uniforms.daylight.value = Math.min(1, .62 + .12 * sun.intensity);
					// Collapsing armor and burning aircraft retain their live scorch
					// and emissive response through the transition to a wreck.
					surface.uniforms.tint.value.copyLinearToSRGB(finish.color);
					surface.uniforms.glow.value.copy(finish.emissive).multiplyScalar(finish.emissiveIntensity);
					surface.material.visible = finish.visible;
				}
				for (const part of parts) {
					part.mask = part.source.layers.mask;
					part.source.layers.set(stackShadowLayer);
					part.source.add(part.fill);
					if (part.rim) {
						part.rim.visible = part.fill.material.visible;
						part.source.add(part.rim);
					}
				}
			},
			hide: function () {
				for (const part of parts) {
					part.source.layers.mask = part.mask;
					part.source.remove(part.fill);
					if (part.rim) part.source.remove(part.rim);
				}
			},
			dispose: function () {
				for (const surface of surfaces.values()) surface.material.dispose();
				clippedRim?.material.dispose();
			},
		};
	};
	const rigs = new Map<Group, ReturnType<typeof bind>>();
	const remove = function (root: Group) { rigs.get(root)?.dispose(); rigs.delete(root); };
	const draw = function (renderer: WebGLRenderer) {
		const shadow = sun.shadow.camera.layers;
		const mask = shadow.mask;
		shadow.enable(stackShadowLayer);
		frame.pixelScale.value = (renderer.getRenderTarget()?.width ?? renderer.domElement.width) * camera.projectionMatrix.elements[0] * .5;
		frame.sunward.value.copy(sun.position).sub(sun.target.position).normalize();
		try {
			for (const [root, rig] of rigs) if (root.visible) rig.show();
			renderer.render(scene, camera);
		} finally {
			for (const [root, rig] of rigs) if (root.visible) rig.hide();
			shadow.mask = mask;
		}
	};
	const clear = function () {
		for (const rig of rigs.values()) rig.dispose();
		rigs.clear();
		cache.clear();
	};
	return {
		add: function (root: Group) { if (!rigs.has(root)) rigs.set(root, bind(root)); },
		prime: function (root: Group) { for (const part of cache.parts(root)) cache.get(part); },
		remove, draw, clear, preload: cache.preload,
		dispose: function () { clear(); line?.material.dispose(); },
	};
};

export const createStackRenderer = function (renderer: WebGLRenderer, scene: Scene, camera: OrthographicCamera, sun: DirectionalLight) {
	const actors = createActorStacks(scene, camera, sun);
	const ground = createStackGround(), buildings = createStackBuildings(scene, sun);
	let dropshipReady = false;
	return {
		add: actors.add, remove: actors.remove, preload: actors.preload,
		// A company with only pods has never sampled a dropship. Prepare
		// its hull at the scene change, before the first hostile wave.
		prepareDropship: function () {
			if (dropshipReady) return;
			const ship = createDropship();
			try { actors.prime(ship.root); dropshipReady = true; }
			finally { ship.dispose(); }
		},
		draw: function (cover: readonly BuildingCover[] | undefined, terrain: TerrainBakeSource | undefined) {
			try {
				ground.show(terrain, sun.intensity);
				buildings.show(cover);
				actors.draw(renderer);
			} finally {
				ground.hide();
				buildings.hide();
			}
		},
		reset: function () { ground.release(); buildings.release(); },
		dispose: function () { buildings.dispose(); ground.dispose(); actors.dispose(); },
	};
};
