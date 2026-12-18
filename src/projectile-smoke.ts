import { Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { Shot, CombatStateView } from './simulation';
import { smokeSprite } from './weapon-particle-batch';

const LIFETIME = 1;
const SPACING = 4;
const NOZZLE_OFFSET = 13; // The projectile model's exhaust starts 13 units aft of its head.
const JET_SPEED = 1200;
const JET_TIME = 0.24;
const JET_DISTANCE = JET_SPEED * JET_TIME / 2; // Linear slowdown to zero over JET_TIME.
interface Puff { nozzle: Vector3; backward: Vector3; born: number; seed: number }
interface Track { position: Vector3; backward: Vector3; time: number; remaining: number }

const smokeFragment = `
	uniform vec3 smokeColor;
	varying vec2 vUv;
	varying float vOpacity;
	#include <fog_pars_fragment>
	${smokeSprite}
	void main() {
		gl_FragColor = smokeAt(vUv, vec4(smokeColor, vOpacity));
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		#include <fog_fragment>
	}
`;

export const reactorVentMaterial = function () {
	return new ShaderMaterial({
		transparent: true, depthWrite: false, fog: true,
		uniforms: UniformsUtils.merge([UniformsLib.fog, { smokeColor: { value: new Color('#b3c4cf') } }]),
		vertexShader: `
			varying vec2 vUv;
			varying float vOpacity;
			#include <fog_pars_vertex>
			void main() {
				vUv = uv;
				vOpacity = .53;
				vec4 mvPosition = modelViewMatrix[3];
				mvPosition.xy += position.xy * length(modelMatrix[0].xyz) * 1.25;
				gl_Position = projectionMatrix * mvPosition;
				#include <fog_vertex>
			}
		`,
		fragmentShader: smokeFragment,
	});
};

// Smoke belongs to the world, not the projectile mesh: a hit must leave the
// existing streak behind. One instanced draw handles all camera-facing puffs.
export const createProjectileSmoke = function () {
	const geometry = new InstancedBufferGeometry();
	geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
	geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
	geometry.setIndex([0, 1, 2, 0, 2, 3]); geometry.instanceCount = 0;
	const surface = new ShaderMaterial({
		transparent: true, depthWrite: false, fog: true,
		uniforms: UniformsUtils.merge([UniformsLib.fog, { smokeColor: { value: new Color('#c5beb1') } }]),
		vertexShader: `
			attribute vec3 smokeCenter;
			attribute vec2 smokeAgeSeed;
			varying vec2 vUv;
			varying float vOpacity;
			#include <fog_pars_vertex>
			void main() {
				float age = smokeAgeSeed.x;
				float seed = smokeAgeSeed.y;
				float radius = mix(5.4, 12.0, age) * (0.85 + 0.3 * fract(seed));
				vec3 drift = vec3(sin(seed) * 2.0, 9.0, cos(seed) * 2.0) * age;
				vec4 mvPosition = modelViewMatrix * vec4(smokeCenter + drift, 1.0);
				mvPosition.xy += position.xy * radius;
				gl_Position = projectionMatrix * mvPosition;
				vUv = vec2(fract(seed) > .5 ? 1. - uv.x : uv.x, uv.y);
				vOpacity = .23 * (1. - age) * (1. - age);
				#include <fog_vertex>
			}
		`,
		fragmentShader: smokeFragment,
	});
	const root = new Mesh(geometry, surface); root.name = 'projectile-smoke'; root.frustumCulled = false;
	let centers = new InstancedBufferAttribute(new Float32Array(0), 3);
	let ages = new InstancedBufferAttribute(new Float32Array(0), 2);
	let puffs: Puff[] = [];
	let tracks = new Map<Shot, Track>();
	const center = new Vector3();
	let previousState: CombatStateView | undefined;
	let previousTime = 0; let sequence = 0; let disposed = false;
	return {
		root,
		update: function (state: CombatStateView, positions: ReadonlyMap<Shot, Vector3>, inSight?: (x: number, y: number) => boolean) {
			if (disposed) return;
			if (previousState !== state || state.time < previousTime) { puffs = []; tracks.clear(); sequence = 0; }
			previousState = state; previousTime = state.time;
			puffs = puffs.filter(function (puff) { return state.time - puff.born < LIFETIME; });
			const emit = function (position: Vector3, backward: Vector3, born: number) {
				if (state.time - born < LIFETIME) puffs.push({ nozzle: position.addScaledVector(backward, NOZZLE_OFFSET), backward, born, seed: sequence++ * 2.399963 });
			};
			const nextTracks = new Map<Shot, Track>();
			for (const [shot, position] of positions) {
				const previous = tracks.get(shot);
				const backward = new Vector3(-shot.vx, -(shot.vElevation ?? 0), -shot.vy).normalize();
				let remaining = previous?.remaining ?? SPACING;
				if (!previous) emit(position.clone(), backward, state.time);
				else if (state.time > previous.time) {
					const distance = previous.position.distanceTo(position);
					// Space emissions along the actual rendered path, interpolating their
					// age so low frame rates cannot leave gaps or extend smoke lifetime.
					for (; remaining <= distance; remaining += SPACING) {
						const fraction = remaining / distance;
						const heading = previous.backward.clone().lerp(backward, fraction).normalize();
						emit(previous.position.clone().lerp(position, fraction), heading, previous.time + (state.time - previous.time) * fraction);
					}
					remaining -= distance;
				}
				nextTracks.set(shot, { position: position.clone(), backward, time: state.time, remaining });
			}
			tracks = nextTracks;
			if (puffs.length > centers.count) {
				const capacity = Math.max(256, centers.count * 2, puffs.length);
				centers = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(DynamicDrawUsage);
				ages = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2).setUsage(DynamicDrawUsage);
				// Release the old attribute buffers when a larger salvo needs capacity.
				geometry.dispose(); geometry.setAttribute('smokeCenter', centers); geometry.setAttribute('smokeAgeSeed', ages);
			}
			let drawn = 0;
			for (const puff of puffs) {
				const age = state.time - puff.born;
				// Each puff keeps its launch heading and coasts to a stop in world space.
				const jetRemaining = Math.max(0, 1 - age / JET_TIME);
				center.copy(puff.nozzle).addScaledVector(puff.backward, JET_DISTANCE * (1 - jetRemaining * jetRemaining));
				if (inSight && !inSight(center.x, center.z)) continue;
				centers.setXYZ(drawn, center.x, center.y, center.z);
				ages.setXY(drawn++, age / LIFETIME, puff.seed);
			}
			geometry.instanceCount = drawn; root.visible = drawn > 0;
			centers.needsUpdate = ages.needsUpdate = true;
		},
		dispose: function () {
			if (disposed) return; disposed = true;
			geometry.dispose(); surface.dispose(); root.removeFromParent(); puffs = []; tracks.clear(); previousState = undefined;
		},
	};
};
