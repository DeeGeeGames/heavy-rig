import { DataTexture, DepthTexture, FloatType, FramebufferTexture, Matrix4, NoBlending, RedFormat, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type OrthographicCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FOG_FADE_SECONDS, FOG_HOLD_SECONDS, type BattlefieldFog } from './battlefield-fog';
import type { InkFrameDepth } from './solid-ink';
import { createHeadlightField, headlightFragment, type HeadlightFrame } from './headlight-field';
import type { MissionLighting } from './mission-lighting';

// Reconstruct the actual world position at each pixel, including the roofs and
// sloped ground in the terrain atlas. A cell stays put as the camera moves.
const fragmentShader = `
	varying vec2 uvScreen;
	uniform sampler2D fieldColor, fieldDepth, lastSeen;
	uniform vec4 depthUV;
	uniform mat4 clipToWorld;
	uniform float cellSize, borderCells, clock;
	uniform bool hasFog, hasGrade, preserveEmissives;
	uniform vec3 gradeShadows, gradeHighlights, gradeLift, fogRemembered, fogUnexplored;
	uniform float fogRelief;
	${headlightFragment}
	vec2 knowledge(ivec2 cell) {
		ivec2 size = textureSize(lastSeen, 0);
		if (any(lessThan(cell, ivec2(0))) || any(greaterThanEqual(cell, size))) return vec2(0.);
		float seen = texelFetch(lastSeen, cell, 0).r;
		if (seen < 0.) return vec2(0.);
		return vec2(1., 1. - smoothstep(${FOG_HOLD_SECONDS.toFixed(1)}, ${(FOG_HOLD_SECONDS + FOG_FADE_SECONDS).toFixed(1)}, clock - seen));
	}
	vec3 featherWeights(float offset, float radius) {
		vec2 cuts = smoothstep(vec2(-radius), vec2(radius), vec2(-.5, .5) - offset);
		return vec3(cuts.x, cuts.y - cuts.x, 1. - cuts.y);
	}
	vec2 featheredKnowledge(vec2 grid) {
		vec2 center = floor(grid + .5);
		ivec2 base = ivec2(center);
		// 128 m across a straight edge. The half-width fits in one survey cell,
		// so only the nearest cell and its neighbors can contribute.
		float radius = min(64. / cellSize, 1.);
		vec3 wx = featherWeights(grid.x - center.x, radius);
		vec3 wy = featherWeights(grid.y - center.y, radius);
		vec2 known = vec2(0.);
		for (int y = 0; y < 3; y++) {
			for (int x = 0; x < 3; x++) {
				known += wx[x] * wy[y] * knowledge(base + ivec2(x - 1, y - 1));
			}
		}
		return known;
	}
	void main() {
		vec3 field = texture2D(fieldColor, uvScreen).rgb;
		if (hasGrade) {
			float value = dot(field, vec3(.213, .715, .072));
			vec3 grade = mix(gradeShadows, gradeHighlights, smoothstep(.09, .57, value));
			vec3 graded = clamp(field * grade + gradeLift, 0., 1.);
			field = preserveEmissives ? mix(graded, field, .6 * smoothstep(.67, .96, value)) : graded;
		}
		if (!hasFog && lampCount == 0) { gl_FragColor = vec4(field, 1.); return; }
		float z = texture2D(fieldDepth, uvScreen * depthUV.xy + depthUV.zw).r;
		vec3 world = (clipToWorld * vec4(uvScreen * 2. - 1., z * 2. - 1., 1.)).xyz;
		if (z >= 1.) world -= clipToWorld[2].xyz * (world.y / clipToWorld[2].y);
		vec3 lit = lampCount > 0 ? lightField(field, world, -normalize(clipToWorld[2].xyz)) : field;
		if (!hasFog) { gl_FragColor = vec4(lit, 1.); return; }
		vec2 grid = world.xz / cellSize + borderCells - .5;
		vec2 known = featheredKnowledge(grid);
		float luma = dot(field, vec3(.213, .715, .072));
		vec3 remembered = fogRemembered + fogRelief * luma;
		gl_FragColor = vec4(fogUnexplored * (1. - known.x) + remembered * (known.x - known.y) + lit * known.y, 1.);
	}`;

export const createBattlefieldFogPass = function (renderer: WebGLRenderer) {
	const texture = function (): { value: Texture | null } { return { value: null }; };
	const headlights = createHeadlightField(renderer);
	const uniforms = {
		...headlights.uniforms, hasFog: { value: false },
		hasGrade: { value: false }, preserveEmissives: { value: false },
		gradeShadows: { value: new Vector3() }, gradeHighlights: { value: new Vector3() }, gradeLift: { value: new Vector3() },
		fogRemembered: { value: new Vector3() }, fogUnexplored: { value: new Vector3() }, fogRelief: { value: 0 },
		fieldColor: texture(), fieldDepth: texture(), lastSeen: texture(),
		depthUV: { value: new Vector4() }, clipToWorld: { value: new Matrix4() },
		cellSize: { value: 1 }, borderCells: { value: 0 }, clock: { value: -1 },
	};
	const material = new ShaderMaterial({
		uniforms, fragmentShader,
		vertexShader: 'varying vec2 uvScreen; void main() { uvScreen = uv; gl_Position = vec4(position.xy, 0., 1.); }',
		toneMapped: false, blending: NoBlending, depthTest: false, depthWrite: false,
	});
	const quad = new FullScreenQuad(material), size = new Vector2();
	let history: DataTexture | undefined, color: FramebufferTexture | undefined;
	let nativeDepth: WebGLRenderTarget | undefined;
	const release = function () {
		history?.dispose(); color?.dispose(); nativeDepth?.dispose();
		history = undefined; color = undefined; nativeDepth = undefined;
		uniforms.lastSeen.value = uniforms.fieldColor.value = uniforms.fieldDepth.value = null;
	};
	return {
		invalidateHeadlightTerrain: headlights.invalidateTerrain,
		draw: function (fog: BattlefieldFog | undefined, time: number, camera: OrthographicCamera, scene: Scene, inkDepth: InkFrameDepth | undefined, lighting: MissionLighting, lamps?: HeadlightFrame) {
			headlights.update(lamps);
			const { grade, fogTint } = lighting;
			if (!fog && !lamps && !grade) { if (color) release(); return; }
			renderer.getDrawingBufferSize(size);
			if (size.x < 1 || size.y < 1) return;
			if (!color || color.image.width !== size.x || color.image.height !== size.y) {
				color?.dispose(); color = new FramebufferTexture(size.x, size.y);
				uniforms.fieldColor.value = color;
			}
			uniforms.hasFog.value = Boolean(fog);
			uniforms.hasGrade.value = Boolean(grade);
			if (grade) {
				uniforms.gradeShadows.value.set(...grade.shadows);
				uniforms.gradeHighlights.value.set(...grade.highlights);
				uniforms.gradeLift.value.set(...grade.lift);
				uniforms.preserveEmissives.value = grade.preserveEmissives ?? false;
			}
			if (fog) {
				uniforms.fogRemembered.value.set(...(fogTint?.remembered ?? [.059, .067, .071]));
				uniforms.fogUnexplored.value.set(...(fogTint?.unexplored ?? [.085, .132, .148]));
				uniforms.fogRelief.value = fogTint?.relief ?? .71;
				if (!history || history.image.data !== fog.lastSeen) {
					history?.dispose(); history = new DataTexture(fog.lastSeen, fog.columns, fog.rows, RedFormat, FloatType);
					uniforms.lastSeen.value = history; history.needsUpdate = true;
				} else if (uniforms.clock.value !== time) history.needsUpdate = true;
				uniforms.clock.value = time; uniforms.cellSize.value = fog.cellSize;
				uniforms.borderCells.value = fog.borderCells;
			}
			uniforms.clipToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
			// Preserve the finished display colours, including native overlays and
			// tone mapping. Lamps illuminate current sight before the fog composite.
			renderer.copyFramebufferToTexture(color);
			const autoClear = renderer.autoClear, updateShadows = renderer.shadowMap.autoUpdate;
			const target = renderer.getRenderTarget();
			try {
				if (inkDepth) {
					uniforms.fieldDepth.value = inkDepth.texture;
					uniforms.depthUV.value.copy(inkDepth.displayToTexture);
				} else if (fog || lamps) {
					// The native fallback has no ink depth buffer. Its ordinary
					// materials preserve the same alpha/depth-write and clipping rules.
					const w = Math.max(1, Math.ceil(size.x / 2)), h = Math.max(1, Math.ceil(size.y / 2));
					nativeDepth ??= new WebGLRenderTarget(w, h, { depthTexture: new DepthTexture(w, h, UnsignedIntType) });
					nativeDepth.setSize(w, h);
					renderer.setRenderTarget(nativeDepth); renderer.autoClear = true; renderer.shadowMap.autoUpdate = false;
					renderer.render(scene, camera);
					renderer.setRenderTarget(target);
					uniforms.fieldDepth.value = nativeDepth.depthTexture;
					uniforms.depthUV.value.set(1, 1, 0, 0);
				}
				renderer.autoClear = false;
				quad.render(renderer);
			} finally {
				renderer.setRenderTarget(target); renderer.autoClear = autoClear; renderer.shadowMap.autoUpdate = updateShadows;
			}
		},
		dispose: function () { release(); headlights.dispose(); quad.dispose(); material.dispose(); },
	};
};
