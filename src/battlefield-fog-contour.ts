import { DataTexture, FloatType, LinearFilter, NoBlending, RedFormat, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type Texture, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FOG_FADE_SECONDS, FOG_HOLD_SECONDS, type BattlefieldFog } from './battlefield-fog';

// Shape the survey silhouette on a world-space texture, not at display
// resolution. Each survey cell gets four mask texels per axis. Three extra
// cells per edge make the clamped outermost texels entirely unexplored.
const samplesPerCell = 4;
const roundRadius = 3;
const pad = roundRadius;
const fragmentShader = `
	varying vec2 uvMask;
	uniform sampler2D lastSeen;
	uniform float clock;
	uniform float localRadius;
	uniform bool preserveNightSight;
	uniform vec2 gridSize;
	vec2 knowledge(ivec2 cell, ivec2 size) {
		if (any(lessThan(cell, ivec2(0))) || any(greaterThanEqual(cell, size))) return vec2(0.);
		float seen = texelFetch(lastSeen, cell, 0).r;
		if (seen < 0.) return vec2(0.);
		return vec2(1., 1. - smoothstep(${FOG_HOLD_SECONDS.toFixed(1)}, ${(FOG_HOLD_SECONDS + FOG_FADE_SECONDS).toFixed(1)}, clock - seen));
	}
	const int radius = ${roundRadius};
	const int taps = 2 * radius + 1;
	float weight(float d) {
		return smoothstep(-float(radius), float(radius), d + .5) - smoothstep(-float(radius), float(radius), d - .5);
	}
	vec3 localWeights(float offset) {
		vec2 cuts = smoothstep(vec2(-localRadius), vec2(localRadius), vec2(-.5, .5) - offset);
		return vec3(cuts.x, cuts.y - cuts.x, 1. - cuts.y);
	}
	void main() {
		vec2 grid = uvMask * gridSize - ${pad.toFixed(1)};
		ivec2 base = ivec2(floor(grid)), size = textureSize(lastSeen, 0);
		vec2 offset = fract(grid) - .5;
		float wx[taps], wy[taps];
		for (int i = 0; i < taps; i++) {
			float step = float(i - radius);
			wx[i] = weight(step - offset.x); wy[i] = weight(step - offset.y);
		}
		vec3 localX = localWeights(offset.x), localY = localWeights(offset.y);
		vec2 lo = vec2(1.), hi = vec2(0.), sum = vec2(0.), local = vec2(0.);
		for (int y = 0; y < taps; y++) {
			for (int x = 0; x < taps; x++) {
				float w = wx[x] * wy[y];
				vec2 value = knowledge(base + ivec2(x - radius, y - radius), size);
				sum += w * value;
				if (w > .0001) { lo = min(lo, value); hi = max(hi, value); }
				if (preserveNightSight && abs(x - radius) <= 1 && abs(y - radius) <= 1) {
					local += localX[x - radius + 1] * localY[y - radius + 1] * value;
				}
			}
		}
		// Bring back edge contrast after rounding the mask. Shaping relative to
		// local extrema keeps uniformly fading terrain on its original clock.
		vec2 normalized = (sum - lo) / max(vec2(.00001), hi - lo);
		vec2 result = mix(lo, hi, smoothstep(vec2(.25), vec2(.75), normalized));
		// Headlight slivers and contact-only cells can be thinner than the
		// rounded filter can resolve. Keep their original 128 m feather.
		if (preserveNightSight) result = max(result, local);
		gl_FragColor = vec4(result.x, min(result.x, result.y), 0., 1.);
	}`;

export const createFogContour = function (renderer: WebGLRenderer) {
	const fogContour: { value: Texture | null } = { value: null };
	const fogGrid = { value: new Vector4() };
	const lastSeen: { value: DataTexture | null } = { value: null };
	const clock = { value: NaN };
	const gridSize = { value: new Vector2() };
	const preserveNightSight = { value: false };
	const localRadius = { value: 1 };
	const material = new ShaderMaterial({
		uniforms: { lastSeen, clock, gridSize, preserveNightSight, localRadius }, fragmentShader,
		vertexShader: 'varying vec2 uvMask; void main() { uvMask = uv; gl_Position = vec4(position.xy, 0., 1.); }',
		toneMapped: false, blending: NoBlending, depthTest: false, depthWrite: false,
	});
	const quad = new FullScreenQuad(material);
	let target: WebGLRenderTarget | undefined;
	const release = function () {
		lastSeen.value?.dispose(); lastSeen.value = null;
		target?.dispose(); target = undefined; fogContour.value = null;
	};
	return {
		uniforms: { fogContour, fogGrid },
		update: function (fog: BattlefieldFog, time: number) {
			const changed = lastSeen.value?.image.data !== fog.lastSeen;
			if (!changed && clock.value === time) return;
			if (changed) {
				lastSeen.value?.dispose();
				lastSeen.value = new DataTexture(fog.lastSeen, fog.columns, fog.rows, RedFormat, FloatType);
				const grid = gridSize.value.set(fog.columns + 2 * pad, fog.rows + 2 * pad);
				const scale = Math.min(samplesPerCell, renderer.capabilities.maxTextureSize / Math.max(grid.x, grid.y));
				target ??= new WebGLRenderTarget(1, 1, { minFilter: LinearFilter, depthBuffer: false });
				target.setSize(Math.floor(grid.x * scale), Math.floor(grid.y * scale));
				fogContour.value = target.texture;
				const origin = fog.borderCells + pad;
				fogGrid.value.set(1 / (fog.cellSize * grid.x), 1 / (fog.cellSize * grid.y), origin / grid.x, origin / grid.y);
				preserveNightSight.value = Boolean(fog.nightLit);
				localRadius.value = Math.min(64 / fog.cellSize, 1);
			}
			if (!target || !lastSeen.value) return;
			lastSeen.value.needsUpdate = true;
			const previous = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
			const autoClear = renderer.autoClear;
			try {
				clock.value = time;
				renderer.autoClear = false;
				renderer.setRenderTarget(target);
				quad.render(renderer);
			} finally {
				renderer.setRenderTarget(previous, face, mip); renderer.autoClear = autoClear;
			}
		},
		invalidate: function () { clock.value = NaN; },
		release,
		dispose: function () { release(); quad.dispose(); material.dispose(); },
	};
};
