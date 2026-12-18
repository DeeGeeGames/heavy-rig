import { AdditiveBlending, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RingGeometry, ShaderMaterial, SphereGeometry, TorusGeometry, UniformsLib, UniformsUtils, Vector3, Object3D } from 'three';
import { getWeapon } from './arsenal';
import type { CombatStateView, Effect, Shot } from './simulation';
import { createWeaponContactVfx } from './weapon-contact-vfx';
import { groundHeight } from './terrain-elevation';
import { combatSightFragment, createCombatSight, type CombatSight } from './combat-sight-3d';

// Presentation only: every animation is sampled from simulation time. These
// materials supply local glow without bloom passes, lights, or external textures.
export const createWeaponVfx = function (fieldSight?: CombatSight) {
	const contacts = createWeaponContactVfx();
	const sight = fieldSight ?? createCombatSight();
	const geometries = new Set<BufferGeometry>(); const materials = new Set<Material>();
	const ownGeometry = function <T extends BufferGeometry>(value: T): T { geometries.add(value); return value; };
	const ownMaterial = function <T extends Material>(value: T): T { materials.add(value); return value; };
	const cube = ownGeometry(new BoxGeometry(1, 1, 1));
	const cylinder = ownGeometry(new CylinderGeometry(1, 1, 1, 12, 1, true));
	const sphere = ownGeometry(new SphereGeometry(1, 12, 8));
	const nose = ownGeometry(new ConeGeometry(1, 1, 10).rotateZ(-Math.PI / 2));
	const plume = ownGeometry(new ConeGeometry(1, 1, 10).rotateZ(Math.PI / 2));
	const plane = ownGeometry(new PlaneGeometry(1, 1));
	const ring = ownGeometry(new RingGeometry(0.95, 1, 48));
	const clock = { value: 0 };
	const emissive = function (color: string, opacity = 1) {
		return ownMaterial(new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
	};
	// Ballistic tracers and plasma wakes share a cylinder. The end nearest
	// the round is y = +.5. The instanced PPC corona winds back from the head.
	const trailMaterial = function (color: string, strength: number, shape: 'streak' | 'beam' | 'wake') {
		const minimumRadius = { value: 0 };
		const material = ownMaterial(new ShaderMaterial({
			transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, fog: true,
			defines: { [shape.toUpperCase()]: 1 },
			// Keep the clock reference: UniformsUtils.merge clones uniform values.
			uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...sight.uniforms, tint: { value: new Color(color) }, strength: { value: strength }, minimumRadius, clock, afterglow: { value: 1 } },
			vertexShader: `
				uniform float minimumRadius;
				varying vec2 sightPoint;
				varying float along;
				varying vec3 vNormal;
				#include <fog_pars_vertex>
				void main() {
					vec4 local = vec4(position, 1.);
					#ifdef USE_INSTANCING
						local = instanceMatrix * local;
						along = .5 - position.y;
					#else
						along = position.y + .5;
					#endif
					sightPoint = (modelMatrix * local).xz;
					#if defined(STREAK) && !defined(USE_INSTANCING)
						local.xz *= max(1., minimumRadius / length(modelMatrix[0].xyz));
					#endif
					vNormal = normalize(normalMatrix * normal);
					vec4 mvPosition = modelViewMatrix * local;
					gl_Position = projectionMatrix * mvPosition;
					#include <fog_vertex>
				}
			`,
			fragmentShader: `
				${combatSightFragment}
				uniform vec3 tint; uniform float strength; uniform float clock; uniform float afterglow;
				varying float along;
				varying vec3 vNormal;
				#include <fog_pars_fragment>
				void main() {
					if (!inSquadSight()) discard;
					#if defined(STREAK)
						float light = .42 + .33 * step(.22, along) + .25 * step(.52, along);
						vec3 ink = mix(tint, vec3(1.,.95,.76), .42 * step(.82, along));
					#else
						float facing = max(0., normalize(vNormal).z);
						float light = .12 + .39 * step(.65, facing) + .49 * step(.91, facing);
						float flow = step(.74, fract(along * 10. - clock * 4.5));
						vec3 ink = mix(tint, vec3(1.), .13 * flow * step(.89, facing));
						#if defined(WAKE)
							light *= .125 * floor(8. * min(1., along / .8) + .5);
						#endif
					#endif
					gl_FragColor = vec4(ink, light * strength * afterglow);
					#include <colorspace_fragment>
					#include <fog_fragment>
					#ifdef USE_FOG
						gl_FragColor.a *= 1. - fogFactor;
					#endif
				}
			`,
		}));
		// Preserve a one-pixel line at distant zoom without moving the
		// projectile, extending the segment or widening its sight sample.
		if (shape === 'streak') material.onBeforeRender = function (renderer, _scene, camera) {
			minimumRadius.value = 1.12 / (renderer.domElement.width * camera.projectionMatrix.elements[0]);
		};
		return material;
	};
	const flare = function (color: string) {
		const tint = new Color(color); const opacity = { value: 1 };
		const surface = new ShaderMaterial({
			transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, fog: true,
			uniforms: { ...UniformsUtils.clone(UniformsLib.fog), tint: { value: tint }, opacity },
			vertexShader: `
				varying vec2 vUv;
				#include <fog_pars_vertex>
				void main() {
					vUv = uv;
					vec4 mvPosition = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
					vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
					mvPosition.xy += position.xy * size; gl_Position = projectionMatrix * mvPosition;
					#include <fog_vertex>
				}
			`,
			fragmentShader: `
				uniform vec3 tint; uniform float opacity; varying vec2 vUv;
				#include <fog_pars_fragment>
				void main() {
					// A one-cell cross outside the hot center survives a wide view.
					vec2 p = abs(floor(vUv * 31.) - 15.) / 15.;
					float r = dot(p, p);
					float core = step(r, .024);
					float rays = step(min(p.x, p.y), .01) * step(r, .64);
					float alpha = .56 * core + .26 * rays + .28 * step(r, .1) + .12 * step(r, .27) + .05 * step(r, .49);
					gl_FragColor = vec4(mix(tint, vec3(1.), core * .8), alpha * opacity);
					#include <colorspace_fragment>
					#include <fog_fragment>
					#ifdef USE_FOG
						gl_FragColor.a *= 1. - fogFactor;
					#endif
				}
			`,
		});
		return { surface, tint, opacity };
	};
	const white = emissive('#f4ffff'); const amber = emissive('#ffbd57');
	const violet = trailMaterial('#ae83ff', 1, 'streak'); const hot = emissive('#fff1c4');
	const violetFlare = ownMaterial(flare('#9165ff').surface);
	const particleWake = trailMaterial('#8e67ff', 0.55, 'wake');
	const metal = ownMaterial(new MeshStandardMaterial({ color: '#b4beb3', roughness: 0.65, metalness: 0.45 }));
	const rocketMetal = ownMaterial(new MeshStandardMaterial({ color: '#776f61', roughness: 0.7, metalness: 0.5 }));
	const finsMaterial = ownMaterial(new MeshStandardMaterial({ color: '#485252', roughness: 0.7, metalness: 0.5 }));
	const styles: Readonly<Record<Shot['kind'], { surface: MeshBasicMaterial; trail: Material; duration: number; width: number; length: number; radius: number }>> = {
		bullet: { surface: hot, trail: trailMaterial('#ffbd57', 0.6, 'streak'), duration: 0.022, width: 0.48, length: 4.5, radius: 0.65 },
		cannon: { surface: hot, trail: trailMaterial('#ffa735', 0.65, 'beam'), duration: 0.05, width: 2, length: 7, radius: 1.7 },
		'pulse-laser': { surface: white, trail: trailMaterial('#248aff', 1.15, 'beam'), duration: .054, width: 7, length: 3, radius: 2.1 },
		ppc: { surface: white, trail: particleWake, duration: 0.28, width: 8, length: 11, radius: 3.2 },
		missile: { surface: hot, trail: amber, duration: 0, width: 1, length: 4, radius: 1.7 },
		rocket: { surface: amber, trail: amber, duration: 0, width: 1, length: 4, radius: 2.1 },
		enemy: { surface: emissive('#ff8c5d'), trail: trailMaterial('#f06f37', 0.6, 'streak'), duration: 0.04, width: 0.7, length: 5, radius: 1 },
	};
	const dashStyles = {
		bullet: { ...styles.bullet, trail: trailMaterial('#ffcb70', 0.86, 'streak'), duration: 0.013, width: 1.25 },
		enemy: { ...styles.enemy, trail: trailMaterial('#ff9d67', 0.86, 'streak'), duration: 0.024, width: 1.25 },
	};
	const acid = { surface: emissive('#d6ff70'), trail: trailMaterial('#9dea40', .76, 'beam'), duration: .1, width: 4, length: 9, radius: 5 };
	const scatter = { surface: emissive('#ffb059'), trail: trailMaterial('#ff4515', .94, 'streak'), duration: .033, width: .92, length: 6, radius: 1.35 };
	const plasma = { surface: emissive('#ff9ace'), trail: trailMaterial('#ff1682', .89, 'wake'), duration: .087, width: 10, length: 9, radius: 9 };
	const plasmaFlare = ownMaterial(flare('#ff1384').surface);
	const orbit = ownGeometry(new TorusGeometry(1, .058, 5, 32));
	const orbitLight = emissive('#ff3c98');
	const shotStyle = function (shot: Shot) {
		if (shot.acid) return acid;
		if (shot.kind === 'cannon' && shot.weapon && getWeapon(shot.weapon).modelId === 'scattergun') return scatter;
		if (shot.kind === 'ppc' && shot.weapon && getWeapon(shot.weapon).modelId === 'plasma-cannon') return plasma;
		return shot.dashTracer && (shot.kind === 'bullet' || shot.kind === 'enemy') ? dashStyles[shot.kind] : styles[shot.kind];
	};
	const trailTime = function (shot: Shot) {
		const duration = shot.kind === 'pulse-laser'
			? 65 / Math.max(1, Math.hypot(shot.vx, shot.vy, shot.vElevation ?? 0))
			: shotStyle(shot).duration;
		return Math.min(duration, Math.max(0, shot.age ?? duration));
	};
	const trailInSight = function (shot: Shot) {
		if (sight.visible(shot)) return true;
		const history = trailTime(shot);
		if (history === 0) return false;
		const speed = Math.hypot(shot.vx, shot.vy);
		const coronaLength = shotStyle(shot) === styles.ppc ? Math.min(288, (shot.age ?? 1) * speed) : 0;
		return sight.contains(shot.x, shot.y, Math.max(history * speed, coronaLength));
	};
	const scratch = new Object3D(); const direction = new Vector3(); const up = new Vector3(0, 1, 0); const forward = new Vector3(1, 0, 0);
	const arcStart = new Vector3(); const arcEnd = new Vector3();
	const afterglowRoot = new Group(); afterglowRoot.name = 'particle-afterglow';
	interface Afterglow { mesh: Mesh<CylinderGeometry, ShaderMaterial>; fade: { value: number }; born: number }
	const afterglows: Afterglow[] = [];
	let particleTracks = new Set<Shot>();
	let previousState: CombatStateView | undefined; let previousTime = 0;
	const clearAfterglows = function () {
		for (const glow of afterglows) { glow.mesh.removeFromParent(); glow.mesh.material.dispose(); }
		afterglows.length = 0; particleTracks.clear();
	};
	const updateAfterglows = function (state: CombatStateView) {
		if (!fieldSight) sight.update(state);
		if (previousState !== state || state.time < previousTime) clearAfterglows();
		previousState = state; previousTime = state.time;
		const live = new Set(state.shots.filter(function (shot) { return shotStyle(shot) === styles.ppc; }));
		for (const shot of particleTracks) {
			if (live.has(shot)) continue;
			// The fixed-step collision leaves the bolt at its final world-space contact.
			const elevation = shot.elevation ?? groundHeight(state.mission?.map.terrain, shot) + 42;
			const length = Math.min(styles.ppc.duration, Math.max(0, shot.age ?? styles.ppc.duration));
			if (length === 0) continue;
			const end = new Vector3(shot.x, elevation, shot.y);
			direction.set(shot.vx, shot.vElevation ?? 0, shot.vy);
			const fade = { value: 1 }; const surface = particleWake.clone();
			surface.uniforms = { ...surface.uniforms, ...sight.uniforms, clock, afterglow: fade };
			const mesh = new Mesh(cylinder, surface); mesh.name = 'particle-wake';
			mesh.position.copy(end).addScaledVector(direction, -length / 2);
			mesh.scale.set(styles.ppc.width, direction.length() * length, styles.ppc.width);
			mesh.quaternion.setFromUnitVectors(up, direction.normalize()); afterglowRoot.add(mesh);
			afterglows.push({ mesh, fade, born: state.time });
		}
		particleTracks = live;
		for (let i = afterglows.length - 1; i >= 0; i--) {
			const glow = afterglows[i]; if (!glow) continue;
			const remaining = Math.max(0, 1 - (state.time - glow.born) / 0.12);
			glow.fade.value = remaining * remaining;
			if (remaining === 0) { glow.mesh.removeFromParent(); glow.mesh.material.dispose(); afterglows.splice(i, 1); }
		}
	};
	const createShot = function () {
		const root = new Group(); root.name = 'projectile';
		const trail = new Mesh<BufferGeometry, Material>(cylinder, amber); const head = new Mesh<BufferGeometry, Material>(sphere, hot);
		const halo = new Mesh(plane, violetFlare); root.add(trail, head, halo);
		const inner = new Mesh(orbit, orbitLight); const outer = new Mesh(orbit, orbitLight);
		inner.scale.setScalar(14); outer.scale.setScalar(18); root.add(inner, outer);
		const hardware = new Group(); root.add(hardware);
		const body = new Mesh(cylinder, metal); body.rotation.z = -Math.PI / 2; body.scale.set(1.7, 11, 1.7); body.position.x = -7;
		const finA = new Mesh(cube, finsMaterial); finA.position.x = -10; finA.scale.set(5, 0.5, 7);
		const finB = new Mesh(cube, finsMaterial); finB.position.x = -10; finB.scale.set(5, 7, 0.5);
		const exhaust = new Mesh(plume, amber); const exhaustCore = new Mesh(plume, hot);
		hardware.add(body, finA, finB, exhaust, exhaustCore);
		const corona = new InstancedMesh(cylinder, violet, 9); corona.frustumCulled = false; root.add(corona);
		return { root, trail, head, halo, inner, outer, hardware, body, exhaust, exhaustCore, corona, dispose: function () { corona.dispose(); } };
	};
	const updateShot = function (value: ReturnType<typeof createShot>, shot: Shot, time: number, elevation = shot.elevation ?? 42) {
		const style = shotStyle(shot);
		value.head.material = style.surface; value.trail.material = style.trail;
		value.head.geometry = shot.kind === 'missile' || shot.kind === 'rocket' ? nose : sphere;
		value.head.position.set(shot.x, elevation, shot.y);
		direction.set(shot.vx, shot.vElevation ?? 0, shot.vy);
		if (direction.lengthSq() > 0) value.head.quaternion.setFromUnitVectors(forward, direction.normalize());
		value.head.scale.set(style.length, style.radius, style.radius);
		if (shot.kind === 'pulse-laser') {
			// Center the white core inside the blue sheath, behind the collision point.
			const halfLength = .5 * trailTime(shot) * Math.hypot(shot.vx, shot.vy, shot.vElevation ?? 0);
			value.head.position.addScaledVector(direction, -halfLength);
			value.head.scale.x = Math.max(.1, halfLength);
		}
		value.head.visible = sight.visible(shot);
		value.corona.visible = style === styles.ppc;
		value.halo.visible = value.head.visible && (value.corona.visible || style === plasma);
		value.halo.material = style === plasma ? plasmaFlare : violetFlare;
		value.inner.visible = value.outer.visible = value.head.visible && style === plasma;
		if (value.inner.visible) {
			value.inner.position.copy(value.head.position); value.outer.position.copy(value.head.position);
			value.inner.rotation.set(.8, time * 12, 0); value.outer.rotation.set(time * -9, .95, 0);
		}
		value.hardware.visible = value.head.visible && (shot.kind === 'missile' || shot.kind === 'rocket');
		value.halo.position.copy(value.head.position); value.halo.scale.setScalar(style === plasma ? 84 : 42);
		if (value.hardware.visible) {
			value.hardware.position.copy(value.head.position); value.hardware.quaternion.copy(value.head.quaternion);
			value.body.material = shot.kind === 'missile' ? metal : rocketMetal;
			const age = Math.max(0, shot.age ?? 1);
			const length = Math.min(Math.hypot(shot.vx, shot.vy) * age, (shot.kind === 'rocket' ? 24 : 17) * (0.92 + 0.08 * Math.sin(time * 53)));
			value.exhaust.position.x = -13 - length / 2; value.exhaust.scale.set(length, 2.8, 2.8);
			value.exhaustCore.position.x = -13 - length * 0.3; value.exhaustCore.scale.set(length * 0.6, 1.1, 1.1);
		}
		if (value.corona.visible) {
			value.corona.position.copy(value.head.position); value.corona.quaternion.copy(value.head.quaternion);
			const length = Math.min(288, Math.max(0, shot.age ?? 1) * Math.hypot(shot.vx, shot.vy));
			for (let i = 0; i < 9; i++) {
				const strand = Math.floor(i / 3); const part = i % 3; const phase = strand * 2.1 + time * 12;
				arcStart.set(-length * part / 3, Math.sin(phase + part * 2) * 3.5, Math.cos(phase + part * 2) * 3.5);
				arcEnd.set(-length * (part + 1) / 3, Math.sin(phase + (part + 1) * 2) * 3.5, Math.cos(phase + (part + 1) * 2) * 3.5);
				scratch.position.copy(arcStart).add(arcEnd).multiplyScalar(0.5); direction.subVectors(arcEnd, arcStart);
				scratch.scale.set(0.38, direction.length(), 0.38); scratch.quaternion.setFromUnitVectors(up, direction.normalize());
				scratch.updateMatrix(); value.corona.setMatrixAt(i, scratch.matrix);
			}
			value.corona.instanceMatrix.needsUpdate = true;
		}
	};
	const createLegacyEffect = function (root: Group) {
		const light = flare('#ffce83'); const sparkSurface = new MeshBasicMaterial({ color: '#fff0bf', transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
		const halo = new Mesh(ring, sparkSurface); halo.rotation.x = -Math.PI / 2;
		const sparks = new InstancedMesh(cylinder, sparkSurface, 12); sparks.frustumCulled = false;
		const flash = new Mesh(plane, light.surface); root.add(halo, sparks, flash);
		return { root, halo, sparks, flash, light, sparkSurface, dispose: function () { sparks.dispose(); light.surface.dispose(); sparkSurface.dispose(); } };
	};
	const updateLegacyEffect = function (value: ReturnType<typeof createLegacyEffect>, effect: Effect) {
		const age = Math.max(0, 0.5 - effect.life); const progress = Math.min(1, age * 2); const muzzle = effect.source === 'muzzle';
		const nova = effect.modelId === 'plasma-cannon';
		const pulse = effect.modelId === 'pulse-laser';
		const energy = nova || pulse || effect.color === '#b1a0ff';
		const fade = Math.max(0, 1 - age / (muzzle ? energy ? 0.14 : 0.085 : 0.22));
		value.light.tint.set(effect.color); value.light.opacity.value = fade;
		value.flash.scale.setScalar(effect.size * (muzzle ? 2.2 : 1.5) * (0.7 + progress));
		value.halo.visible = !muzzle && effect.size >= 65;
		// Expand from the actual burst, including hits on elevated targets.
		value.halo.scale.setScalar(effect.size * (nova ? 1 - (1 - progress) ** 3 : progress * 0.65));
		value.halo.position.y = nova ? 1 : 0.3 - value.root.position.y;
		value.sparkSurface.color.set(nova ? '#ff228e' : pulse ? '#84cdff' : energy ? '#c7afff' : '#ffdca0');
		value.sparkSurface.opacity = Math.max(0, 1 - age / (muzzle ? 0.16 : 0.5));
		const radius = effect.size * progress * (muzzle ? 0.4 : 0.85);
		for (let i = 0; i < value.sparks.count; i++) {
			const angle = i * 2.399963 + effect.x; const speed = 0.4 + (i % 5) * 0.13;
			direction.set(Math.cos(angle), 0.2 + Math.sin(i * 3.7) * 0.65, Math.sin(angle)).normalize();
			scratch.position.copy(direction).multiplyScalar(radius * speed); scratch.position.y -= age * age * 65;
			scratch.quaternion.setFromUnitVectors(up, direction);
			scratch.scale.set(muzzle ? 0.45 : 0.65, Math.max(0.1, (muzzle ? 4 : 7) * (1 - progress)), muzzle ? 0.45 : 0.65);
			scratch.updateMatrix(); value.sparks.setMatrixAt(i, scratch.matrix);
		}
		value.sparks.instanceMatrix.needsUpdate = true;
	};
	const createEffect = function () {
		const root = new Group(); root.name = 'impact-effect';
		let legacy: ReturnType<typeof createLegacyEffect> | undefined;
		return {
			root,
			update: function (effect: Effect) {
				// Typed events render in shared batches. Keep the original endpoint
				// and only allocate legacy materials for effects that actually use them.
				root.visible = !effect.feedback;
				if (!root.visible) return;
				legacy ??= createLegacyEffect(root);
				updateLegacyEffect(legacy, effect);
			},
			dispose: function () { legacy?.dispose(); },
		};
	};
	return {
		styles, shotStyle, trailTime, trailInSight, createShot, updateShot, createEffect, afterglowRoot, updateAfterglows, contacts,
		updateTime: function (time: number) { clock.value = time; },
		dispose: function () { clearAfterglows(); contacts.dispose(); for (const value of geometries) value.dispose(); for (const value of materials) value.dispose(); },
	};
};
