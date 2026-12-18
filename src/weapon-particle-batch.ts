import { AdditiveBlending, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, NormalBlending, Object3D, ShaderMaterial, UniformsLib, UniformsUtils, type BufferGeometry } from 'three';

interface Particle {
	born: number;
	life: number;
	color: Color;
}

type Shape = 'solid' | 'flame' | 'smoke' | 'glow' | 'scuff' | 'wave';

// The stamp travels with each puff. Shape and lighting use discrete cells,
// while the particle's actual fade is continuous even at low opacity.
export const smokeSprite = `
	vec4 smokeAt(vec2 uv, vec4 tint) {
		vec2 p = (floor(uv * 18.) + .5) / 9. - 1.;
		float cloud = .74 - length(p);
		cloud = max(cloud, .45 - length(p - vec2(-.33, .38)));
		cloud = max(cloud, .36 - length(p - vec2(.49, .12)));
		cloud = max(cloud, .31 - length(p - vec2(-.33, -.53)));
		float alpha = .19 * step(.0, cloud) + .34 * step(.11, cloud) + .35 * step(.29, cloud);
		float light = .62 + .40 * step(-.23, p.y - p.x) + .39 * step(.58, p.y - p.x);
		return vec4(tint.rgb * light, tint.a * alpha);
	}
`;

// Each shape takes one draw for the entire battlefield. Only the visible prefix
// of the fixed-size instance buffers is uploaded as the simulation advances.
export const createWeaponParticleBatch = function <T extends Particle>(
	shape: Shape, geometry: BufferGeometry, capacity: number,
	pose: (particle: T, age: number, progress: number, transform: Object3D, tint: Color) => number,
) {
	const additive = shape === 'flame' || shape === 'glow';
	const surface = new ShaderMaterial({
		fog: true, toneMapped: false, transparent: shape !== 'solid', depthWrite: shape === 'solid',
		blending: additive ? AdditiveBlending : NormalBlending, side: DoubleSide, forceSinglePass: true,
		uniforms: UniformsUtils.clone(UniformsLib.fog),
		defines: { [shape.toUpperCase() + '_PARTICLE']: 1 },
		vertexShader: `
			attribute vec4 particleColor;
			varying vec4 vColor; varying vec2 vUv;
			#include <fog_pars_vertex>
			void main() {
				vColor = particleColor; vUv = uv;
				#ifdef FLAME_PARTICLE
					vUv.y = position.y + .5;
				#endif
				#if defined(SMOKE_PARTICLE) || defined(GLOW_PARTICLE)
					vec4 mvPosition = modelViewMatrix * instanceMatrix[3];
					mvPosition.xy += mat2(instanceMatrix) * position.xy;
				#else
					vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
				#endif
				gl_Position = projectionMatrix * mvPosition;
				#include <fog_vertex>
			}
		`,
		fragmentShader: `
			varying vec4 vColor; varying vec2 vUv;
			#include <fog_pars_fragment>
			${smokeSprite}
			void main() {
				gl_FragColor = vColor;
				#if defined(SMOKE_PARTICLE)
					gl_FragColor = smokeAt(vUv, vColor);
				#elif defined(GLOW_PARTICLE)
					vec2 p = (floor(vUv * 20.) + .5) * .1 - 1.;
					float r = dot(p, p);
					float core = .34 * step(r, .11) + .45 * step(r, .035);
					gl_FragColor.rgb = mix(vColor.rgb, vec3(1., .93, .76), core);
					gl_FragColor.a *= .09 * step(r, .70) + .22 * step(r, .34) + .31 * step(r, .16) + .38 * step(r, .05);
				#elif defined(FLAME_PARTICLE)
					// Keep a bright throat and a short amber tip on each cone.
					gl_FragColor.rgb *= mix(vec3(1., 1., 1.), vec3(1., .45, .13), step(.56, vUv.y));
					gl_FragColor.a *= 1. - .34 * step(.78, vUv.y);
				#elif defined(SCUFF_PARTICLE)
					float r = length((floor(vUv * 12.) + .5) / 6. - 1.);
					gl_FragColor.rgb *= .29 + .71 * step(.68, r);
				#elif defined(WAVE_PARTICLE)
					// Two concentric levels on the advancing pressure front.
					gl_FragColor.a *= .38 + .62 * step(.97, length(vUv * 2. - 1.));
				#endif
				#include <colorspace_fragment>
				#include <fog_fragment>
				#if defined(USE_FOG) && (defined(FLAME_PARTICLE) || defined(GLOW_PARTICLE))
					gl_FragColor.a *= 1.0 - fogFactor;
				#endif
			}
		`,
	});
	const colors = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
	geometry.setAttribute('particleColor', colors);
	const mesh = new InstancedMesh(geometry, surface, capacity);
	mesh.name = `weapon-${shape}`; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
	mesh.instanceMatrix.setUsage(DynamicDrawUsage);
	const particles: T[] = [];
	const transform = new Object3D(); const tint = new Color();
	return {
		mesh,
		add: function (particle: T) {
			if (particles.length === capacity) particles.shift();
			particles.push(particle);
		},
		clear: function () { particles.length = 0; },
		update: function (time: number, inSight?: (x: number, y: number) => boolean) {
			let live = 0; let drawn = 0;
			for (const particle of particles) {
				const age = time - particle.born;
				if (age >= particle.life) continue;
				particles[live++] = particle;
				if (age < 0) continue;
				tint.copy(particle.color);
				const opacity = pose(particle, age, age / particle.life, transform, tint);
				if (inSight && !inSight(transform.position.x, transform.position.z)) continue;
				transform.updateMatrix(); mesh.setMatrixAt(drawn, transform.matrix);
				colors.setXYZW(drawn++, tint.r, tint.g, tint.b, opacity);
			}
			particles.length = live; mesh.count = drawn; mesh.visible = drawn > 0;
			if (!drawn) return;
			mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, drawn * 16);
			colors.clearUpdateRanges(); colors.addUpdateRange(0, drawn * 4);
			mesh.instanceMatrix.needsUpdate = colors.needsUpdate = true;
		},
		dispose: function () { particles.length = 0; mesh.dispose(); geometry.dispose(); surface.dispose(); },
	};
};
