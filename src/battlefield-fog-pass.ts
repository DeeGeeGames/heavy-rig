import { DepthTexture, FramebufferTexture, Matrix4, NoBlending, ShaderMaterial, UnsignedIntType, Vector2, Vector3, Vector4, WebGLRenderTarget, type OrthographicCamera, type Scene, type Texture, type WebGLRenderer } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { BattlefieldFog } from './battlefield-fog';
import { createFogContour } from './battlefield-fog-contour';
import type { InkFrameDepth } from './solid-ink';
import { createHeadlightField, headlightFragment, type HeadlightFrame } from './headlight-field';
import type { MissionLighting } from './mission-lighting';
import { createSceneDepth } from './scene-depth';

// The native orthographic depth image already used for fog and lamps also
// locates creases between parts and the points where they meet the ground.
const miniatureShading = `
	float recessShadow(float depth) {
		vec2 pixel = 1. / vec2(textureSize(fieldDepth, 0));
		float unitsPerPixel = 2. * pixel.x * length(clipToWorld[0].xyz);
		float depthScale = 2. * length(clipToWorld[2].xyz) / unitsPerPixel;
		// Take the smaller depth change on each axis to avoid bending the
		// surface normal over a silhouette onto the ground behind it.
		vec2 dx = vec2(pixel.x, 0.), dy = vec2(0., pixel.y);
		vec2 h = vec2(textureLod(fieldDepth, uvScreen + dx, 0.).r - depth, depth - textureLod(fieldDepth, uvScreen - dx, 0.).r);
		vec2 v = vec2(textureLod(fieldDepth, uvScreen + dy, 0.).r - depth, depth - textureLod(fieldDepth, uvScreen - dy, 0.).r);
		vec2 slope = vec2(abs(h.x) < abs(h.y) ? h.x : h.y, abs(v.x) < abs(v.y) ? v.x : v.y);
		vec3 normal = normalize(vec3(slope * depthScale, -1.));
		// A fixed golden-angle spiral concentrates samples near the contact.
		// Rotate the direction, never the pattern with time or screen noise.
		const int samples = 20;
		const mat2 turn = mat2(-.73736888, .67549029, -.67549029, -.73736888);
		float radius = clamp(30. / unitsPerPixel, 9., 70.);
		vec2 dir = vec2(.875, .4841);
		float total = 0.;
		for (int i = 0; i < samples; i++) {
			float t = (.4 + float(i)) / float(samples);
			vec2 offset = round(dir * (1.4 + radius * t * t));
			float z = textureLod(fieldDepth, uvScreen + pixel * offset, 0.).r;
			vec3 delta = vec3(offset, (z - depth) * depthScale);
			float distanceToSample = length(delta);
			float above = max(0., dot(normal, delta) / distanceToSample - .055);
			total += above * (1. - smoothstep(.26, 1.85, distanceToSample / radius));
			dir = turn * dir;
		}
		return min(total * (2.65 / float(samples)), .55);
	}
	vec3 shadeMiniature(vec3 field, float depth) {
		// Keep bright effects clear and avoid blackening fine straw and grass.
		float amount = 1. - smoothstep(.55, .89, dot(field, vec3(.22, .71, .07)));
		float straw = smoothstep(.045, .156, min(field.r - field.b, field.g - field.b)) * smoothstep(.21, .53, field.g);
		field *= 1. - recessShadow(depth) * vec3(.79, .82, .8) * (1. - .68 * straw) * amount;
		float distanceToCenter = length((uvScreen - .5) * vec2(1., .81));
		float rim = smoothstep(.26, .68, distanceToCenter);
		float haze = smoothstep(.57, 1.15, uvScreen.y);
		vec3 air = field * vec3(.87, .93, 1.) + vec3(.047, .046, .052);
		field = mix(field, air, .82 * haze * amount);
		field *= 1. + .04 * smoothstep(.29, .68, 1. - distanceToCenter) * amount;
		return field * mix(vec3(1.), vec3(.84, .91, .99), rim * amount);
	}`;

// Reconstruct the actual world position at each pixel, including the roofs and
// sloped ground in the terrain atlas. A cell stays put as the camera moves.
const fragmentShader = `
	varying vec2 uvScreen;
	uniform sampler2D fieldColor, fieldDepth, fogContour;
	uniform vec4 depthUV;
	uniform mat4 clipToWorld;
	uniform vec4 fogGrid;
	uniform bool hasFog, hasGrade, preserveEmissives, paintedField;
	uniform vec3 gradeShadows, gradeHighlights, gradeLift, fogRemembered, fogUnexplored;
	uniform float fogRelief;
	${headlightFragment}
	${miniatureShading}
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
		if (paintedField) field = shadeMiniature(field, z);
		vec3 world = (clipToWorld * vec4(uvScreen * 2. - 1., z * 2. - 1., 1.)).xyz;
		if (z >= 1.) world -= clipToWorld[2].xyz * (world.y / clipToWorld[2].y);
		vec3 lit = lampCount > 0 ? lightField(field, world, -normalize(clipToWorld[2].xyz)) : field;
		if (!hasFog) { gl_FragColor = vec4(lit, 1.); return; }
		vec2 fogUV = world.xz * fogGrid.xy + fogGrid.zw;
		vec2 known = texture2D(fogContour, fogUV).rg;
		float luma = dot(field, vec3(.213, .715, .072));
		vec3 remembered = fogRemembered + fogRelief * luma;
		gl_FragColor = vec4(fogUnexplored * (1. - known.x) + remembered * (known.x - known.y) + lit * known.y, 1.);
	}`;

export const createBattlefieldFogPass = function (renderer: WebGLRenderer) {
	const texture = function (): { value: Texture | null } { return { value: null }; };
	const headlights = createHeadlightField(renderer);
	const contour = createFogContour(renderer);
	const depthPass = createSceneDepth(renderer);
	const uniforms = {
		...headlights.uniforms, hasFog: { value: false }, paintedField: { value: true },
		hasGrade: { value: false }, preserveEmissives: { value: false },
		gradeShadows: { value: new Vector3() }, gradeHighlights: { value: new Vector3() }, gradeLift: { value: new Vector3() },
		fogRemembered: { value: new Vector3() }, fogUnexplored: { value: new Vector3() }, fogRelief: { value: 0 },
		fieldColor: texture(), fieldDepth: texture(), ...contour.uniforms,
		depthUV: { value: new Vector4() }, clipToWorld: { value: new Matrix4() },
	};
	const material = new ShaderMaterial({
		uniforms, fragmentShader,
		vertexShader: 'varying vec2 uvScreen; void main() { uvScreen = uv; gl_Position = vec4(position.xy, 0., 1.); }',
		toneMapped: false, blending: NoBlending, depthTest: false, depthWrite: false,
	});
	const quad = new FullScreenQuad(material), size = new Vector2();
	let color: FramebufferTexture | undefined;
	let nativeDepth: WebGLRenderTarget | undefined;
	const release = function () {
		contour.release(); color?.dispose(); nativeDepth?.dispose();
		color = undefined; nativeDepth = undefined;
		uniforms.fieldColor.value = uniforms.fieldDepth.value = null;
	};
	return {
		invalidateTerrain: function () { headlights.invalidateTerrain(); contour.invalidate(); },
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
			uniforms.paintedField.value = !inkDepth;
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
				contour.update(fog, time);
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
					// Match the painted scene's pixels so a headlight can't brighten
					// alternating blocks along a roof or a moving rig silhouette.
					const w = size.x, h = size.y;
					nativeDepth ??= new WebGLRenderTarget(w, h, { depthTexture: new DepthTexture(w, h, UnsignedIntType) });
					nativeDepth.setSize(w, h);
					renderer.setRenderTarget(nativeDepth); renderer.autoClear = true; renderer.shadowMap.autoUpdate = false;
					depthPass.draw(scene, camera);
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
		dispose: function () { release(); depthPass.dispose(); contour.dispose(); headlights.dispose(); quad.dispose(); material.dispose(); },
	};
};
