import { DepthTexture, LessEqualCompare, LinearFilter, OrthographicCamera, UnsignedIntType, Vector4, WebGLRenderTarget, type Object3D, type WebGLRenderer } from 'three';
import type { BuildingCover } from './player-cover-contour';
import type { RigHeadlightEmitter } from './rig-headlights';
import type { TerrainBakeSource } from './terrain-bake';
import { HEADLIGHT_OPTICS } from './headlight-optics';

export interface HeadlightFrame {
	emitters: readonly RigHeadlightEmitter[];
	terrain: TerrainBakeSource | undefined;
	buildings: readonly BuildingCover[] | undefined;
}

// A local overhead depth image keeps the shafts behind terrain and buildings,
// including scenery drawn from the ink atlas. Turning the torso reuses it.
const tileStep = 192;
// Cover the longest beam even when the depth tile snaps away from its lens.
const halfSpan = Math.ceil(Math.max(HEADLIGHT_OPTICS.search.reach, HEADLIGHT_OPTICS.flood.reach) + tileStep / 2 + 64);
const depthSpan = 2400;
const resolution = 512;
// Preserve the original longest-ray sample spacing as beams extend farther.
const lightPathStep = 19.375;

export const createHeadlightField = function (renderer: WebGLRenderer) {
	const lampOrigin = { value: [new Vector4(), new Vector4(), new Vector4()] };
	const lampAxis = { value: [new Vector4(), new Vector4(), new Vector4()] };
	// WebGL validates sampler2DShadow even when lampCount is zero. Three's
	// default color fallback would invalidate the whole daylight fog draw.
	const emptyDepth = new DepthTexture(1, 1, UnsignedIntType);
	emptyDepth.compareFunction = LessEqualCompare;
	emptyDepth.needsUpdate = true;
	const heightField = { value: emptyDepth };
	const uniforms = {
		lampOrigin, lampAxis, lampCount: { value: 0 }, heightArea: { value: new Vector4() }, heightField,
	};
	const camera = new OrthographicCamera(-halfSpan, halfSpan, halfSpan, -halfSpan, 1, depthSpan + 1);
	camera.up.set(0, 0, -1);
	const standing: Object3D[] = [];
	let capturedBuildings: Object3D[] = [];
	let source: TerrainBakeSource | undefined;
	let target: WebGLRenderTarget | undefined;

	const update = function (frame: HeadlightFrame | undefined) {
		const emitters = frame?.emitters;
		uniforms.lampCount.value = emitters?.length ?? 0;
		if (!frame || !emitters?.length) {
			source = undefined;
			capturedBuildings.length = 0;
			standing.length = 0;
			return;
		}
		for (const [index, emitter] of emitters.entries()) {
			const origin = lampOrigin.value[index], axis = lampAxis.value[index];
			if (!origin || !axis) throw new Error('Too many rig headlight emitters');
			// The lens faces its own +X even when its authored parent scales or turns.
			const m = emitter.lens.matrixWorld.elements;
			origin.set(m[12], m[13], m[14], HEADLIGHT_OPTICS[emitter.kind].reach);
			const length = Math.hypot(m[0], m[1], m[2]) || 1;
			axis.set(m[0] / length, m[1] / length, m[2] / length, emitter.kind === 'flood' ? 1 : 0);
		}
		const first = lampOrigin.value[0];
		const terrain = frame.terrain;
		const area = uniforms.heightArea.value;
		if (!terrain || !first) { area.w = 0; source = undefined; return; }
		const x = Math.round(first.x / tileStep) * tileStep, z = Math.round(first.z / tileStep) * tileStep;
		const top = Math.round(first.y / tileStep) * tileStep + depthSpan / 2;
		standing.length = 0;
		for (const cover of frame.buildings ?? []) {
			// Static structures are already in terrain.art. Facility groups carry
			// the last observed, intact/destroyed state used by the battlefield.
			if (cover.parent?.visible) for (const root of cover.roots) if (root.visible) standing.push(root);
		}
		if (terrain === source && area.x === x && area.y === z && area.z === top
			&& standing.length === capturedBuildings.length && standing.every(function (root, i) { return root === capturedBuildings[i]; })) return;
		if (!target) {
			const depthTexture = new DepthTexture(resolution, resolution, UnsignedIntType);
			depthTexture.compareFunction = LessEqualCompare;
			depthTexture.minFilter = depthTexture.magFilter = LinearFilter;
			target = new WebGLRenderTarget(resolution, resolution, { depthTexture });
		}
		camera.position.set(x, top + camera.near, z);
		camera.lookAt(x, top - 1, z); camera.updateMatrixWorld(true);
		const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
		const autoClear = renderer.autoClear, updateShadows = renderer.shadowMap.autoUpdate;
		try {
			renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
			renderer.setRenderTarget(target); renderer.clear();
			for (const group of terrain.art) {
				const visible = group.visible;
				try { group.visible = true; renderer.render(group, camera); }
				finally { group.visible = visible; }
			}
			for (const root of standing) renderer.render(root, camera);
		} finally {
			renderer.setRenderTarget(previous, face, mip); renderer.autoClear = autoClear; renderer.shadowMap.autoUpdate = updateShadows;
		}
		source = terrain; capturedBuildings = standing.slice();
		area.set(x, z, top, 1 / (2 * halfSpan)); uniforms.heightField.value = target.depthTexture ?? emptyDepth;
	};
	return { uniforms, update, invalidateTerrain: function () { source = undefined; }, dispose: function () { target?.dispose(); emptyDepth.dispose(); } };
};

export const headlightFragment = `
	uniform int lampCount;
	uniform vec4 lampOrigin[3], lampAxis[3], heightArea;
	uniform sampler2DShadow heightField;

	float lightPath(vec3 origin, vec3 point) {
		if (heightArea.w == 0.) return 1.;
		// Walk from the emitter to the receiving surface. Filter the neighboring
		// depth comparisons, not the heights, for a soft edge behind each blocker.
		float steps = max(24., ceil(length(point - origin) / ${lightPathStep}));
		float light = 1.;
		for (int i = 1; float(i) < steps; i++) {
			vec3 p = mix(origin, point, float(i) / steps);
			vec2 uv = .5 + (p.xz - heightArea.xy) * vec2(1., -1.) * heightArea.w;
			float compareDepth = (heightArea.z - p.y - 4.5) / ${depthSpan.toFixed(1)};
			light = min(light, texture(heightField, vec3(uv, compareDepth)));
			if (light == 0.) return 0.;
		}
		return light;
	}
	float beamWeight(vec3 ray, vec3 forward, vec3 side, vec3 up, float reach, bool flood) {
		float distanceAhead = dot(ray, forward);
		float distanceFromLamp = length(ray);
		if (distanceAhead <= 0. || distanceFromLamp >= reach) return 0.;
		vec2 opening = flood
			? vec2(${HEADLIGHT_OPTICS.flood.horizontal}, ${HEADLIGHT_OPTICS.flood.vertical})
			: vec2(${HEADLIGHT_OPTICS.search.horizontal}, ${HEADLIGHT_OPTICS.search.vertical});
		vec2 crossSection = vec2(dot(ray, side), dot(ray, up)) / (3. + distanceAhead * opening);
		return (1. - smoothstep(.42, 1., length(crossSection))) * (1. - smoothstep(.67 * reach, reach, distanceFromLamp));
	}
	vec3 lightField(vec3 color, vec3 world, vec3 towardEye) {
		vec3 reflected = vec3(0.), haze = vec3(0.);
		for (int i = 0; i < lampCount; i++) {
			vec3 origin = lampOrigin[i].xyz, forward = lampAxis[i].xyz;
			float reach = lampOrigin[i].w;
			bool flood = lampAxis[i].w > .5;
			vec3 ray = world - origin;
			vec3 side = normalize(vec3(-forward.z, 0., forward.x)), up = cross(side, forward);
			vec3 tint = flood ? vec3(1., .69, .30) : vec3(.76, .88, 1.);
			float weight = beamWeight(ray, forward, side, up, reach, flood);
			if (weight > 0.) reflected += tint * weight * lightPath(origin, world) * (flood ? .70 : 1.);
			// Closest approach of the viewing ray to the lamp axis. Sample haze
			// only in front of the visible surface and before the first blocker.
			float alignment = dot(towardEye, forward);
			float travel = clamp((alignment * dot(ray, forward) - dot(ray, towardEye)) / max(.02, 1. - alignment * alignment), 0., 185.);
			vec3 air = world + towardEye * travel;
			float shaft = beamWeight(air - origin, forward, side, up, reach, flood);
			if (shaft > 0.) haze += tint * shaft * smoothstep(0., 36., travel) * lightPath(origin, air) * .15;
		}
		return color + (1. - color) * (1. - exp(-reflected * (.42 + color) - haze));
	}
`;
