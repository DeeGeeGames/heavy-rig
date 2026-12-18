import {
	DepthTexture, NearestFilter, NoBlending, ShaderMaterial, SRGBColorSpace, UnsignedIntType, Vector2, WebGLRenderTarget,
	type DirectionalLight, type OrthographicCamera, type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { createActorStacks } from './stack-renderer';

// The bridge broadside and the moving launch camera both see the whole fleet.
// Draw the hulls once, then use depth jumps for a single dark pixel outside
// the silhouette. Flat markings, running lights and the sky keep their color.
export const createFlightFrame = function (scene: Scene, camera: PerspectiveCamera | OrthographicCamera, key: DirectionalLight) {
	const stacks = createActorStacks(scene, camera, key, true);
	const target = new WebGLRenderTarget(1, 1, {
		colorSpace: SRGBColorSpace, minFilter: NearestFilter, magFilter: NearestFilter,
		depthTexture: new DepthTexture(1, 1, UnsignedIntType),
	});
	const clip = new Vector2();
	const material = new ShaderMaterial({
		uniforms: { picture: { value: target.texture }, depth: { value: target.depthTexture }, clip: { value: clip } },
		toneMapped: false, blending: NoBlending, depthTest: false, depthWrite: false,
		vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
		fragmentShader: `
			#include <packing>
			uniform sampler2D picture, depth;
			uniform vec2 clip;
			varying vec2 at;
			float distanceAt(vec2 uv) {
				float z = texture2D(depth, uv).r;
				return -${'isPerspectiveCamera' in camera ? 'perspectiveDepthToViewZ' : 'orthographicDepthToViewZ'}(z, clip.x, clip.y);
			}
			void main() {
				vec2 texel = 1. / vec2(textureSize(depth, 0));
				float z = distanceAt(at);
				float front = min(min(distanceAt(at + vec2(texel.x, 0.)), distanceAt(at - vec2(texel.x, 0.))),
					min(distanceAt(at + vec2(0., texel.y)), distanceAt(at - vec2(0., texel.y))));
				vec3 color = sRGBTransferOETF(texture2D(picture, at)).rgb;
				float light = dot(color, vec3(.25, .65, .10));
				color += floor(light * 24. + .5) / 24. - light;
				float rim = smoothstep(.025, .12, (z - front) / z);
				gl_FragColor = vec4(mix(color, vec3(.055, .085, .145), rim * .88), 1.);
			}`,
	});
	const quad = new FullScreenQuad(material);
	return {
		add: stacks.add, remove: stacks.remove,
		render: function (renderer: WebGLRenderer, width: number, height: number) {
			const step = Math.max(1, Math.round(Math.max(width, height) / 800));
			target.setSize(Math.max(1, Math.round(width / step)), Math.max(1, Math.round(height / step)));
			clip.set(camera.near, camera.far);
			const previous = renderer.getRenderTarget();
			try {
				renderer.setRenderTarget(target);
				stacks.draw(renderer);
			} finally {
				renderer.setRenderTarget(previous);
			}
			quad.render(renderer);
		},
		dispose: function () { stacks.dispose(); quad.dispose(); material.dispose(); target.dispose(); },
	};
};
