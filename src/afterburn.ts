import {
	AdditiveBlending, Color, DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial,
	OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, type WebGLRenderer,
} from 'three';
import { createWayfarer } from './launch-ships';
import { createTransportBay } from './transport-bay';
import type { OwnedTransport } from './transports';
import { createFlightFrame } from './flight-frame';
import { createOrbitPlate, orbitalPlanetSeed } from './orbit-plate';
import type { PlanetDefinition } from './universe';

const ignition = 2.18;
const dash = 0.045;
const progress = function (time: number, start: number, duration: number) {
	return Math.max(0, Math.min(1, (time - start) / duration));
};

// A thin hot core inside each tapered plume keeps the four bells legible in broadside.
const createPlumeMaterial = function (headTaper: number, strength = { value: 1 }) {
	return new ShaderMaterial({
		uniforms: { strength, headTaper: { value: headTaper } },
		vertexShader: 'varying vec2 at; void main(){ at=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
		fragmentShader: `
			varying vec2 at;
			uniform float strength, headTaper;
			void main() {
				vec2 cell = (floor(at * vec2(96., 24.)) + .5) / vec2(96., 24.);
				float tail = 1. - cell.x;
				float width = (.20 + .77 * sqrt(cell.x)) * (1. - .13 * cos(tail * 25.));
				float radius = abs(2. * cell.y - 1.) / width;
				float glow = .12 * step(radius, .85) + .25 * step(radius, .56) + .37 * step(radius, .29) + .26 * step(radius, .11);
				glow *= min(1., floor(cell.x * 10.) / 6.);
				float core = step(radius, .26) * floor(cell.x * 5.) * .25;
				vec3 tint = mix(vec3(.26,.43,1.), vec3(1.,.87,.64), core * core);
				gl_FragColor = vec4(tint, strength * glow * smoothstep(0., headTaper, tail));
				#include <colorspace_fragment>
			}`,
		transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
	});
};

export const createAfterburn = function (origin: PlanetDefinition, aboard: readonly OwnedTransport[]) {
	const scene = new Scene(); scene.background = new Color('#101827');
	const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 40000);
	// Look down into the open channel, keeping both pairs of drives in view.
	camera.position.set(-2350, 6450, 10600); camera.lookAt(0, 0, 0); scene.add(camera);
	const sky = new HemisphereLight('#c8d8ee', origin.color, 1.45);
	const daylight = new Color(0xffffff);
	const key = new DirectionalLight(new Color(origin.color).lerp(daylight, .5), 3.2); key.position.set(-1700, 2500, 1400);
	const fill = new DirectionalLight('#b9d7ec', 1); fill.position.set(2000, 550, -1000);
	scene.add(sky, key, fill);

	const carrier = createWayfarer();
	const bay = createTransportBay(carrier.bay, aboard, []);
	scene.add(carrier.root);
	const frameRenderer = createFlightFrame(scene, camera, key);
	frameRenderer.add(carrier.root);
	const map = createOrbitPlate(origin.biome, orbitalPlanetSeed(origin), 'broadside');
	const plateMaterial = new MeshBasicMaterial({ map, toneMapped: false });
	const plate = new Mesh(new PlaneGeometry(1, 1), plateMaterial);
	plate.position.z = -30000; camera.add(plate);

	const wakeStrength = { value: 1 };
	const nozzle = createPlumeMaterial(.004), trace = createPlumeMaterial(.21, wakeStrength);
	const ribbon = new PlaneGeometry(1, 1).translate(-0.5, 0, 0);
	const plumeGroup = function (material: ShaderMaterial) {
		const group = new Group(); group.userData['nativeEffects'] = true;
		for (const port of carrier.drivePorts) {
			const jet = new Mesh(ribbon, material);
			jet.position.copy(port); jet.position.x -= 4; group.add(jet);
		}
		return group;
	};
	const jets = plumeGroup(nozzle), wake = plumeGroup(trace);
	carrier.root.add(jets); scene.add(wake);

	const render = function (renderer: WebGLRenderer, seconds: number, width: number, height: number) {
		if (width <= 0 || height <= 0) return;
		const aspect = width / height, span = Math.max(7020, 3990 * aspect), tall = span / aspect;
		camera.left = -span / 2; camera.right = span / 2; camera.top = tall * .46; camera.bottom = -tall * .54;
		camera.updateProjectionMatrix();
		plate.scale.set(span, tall, 1); plate.position.y = -.04 * tall;
		// Crop in texture pixels so the planet keeps its curvature on a tall screen.
		const cropY = Math.min(.60, .875 / aspect), cropX = cropY * aspect / .875;
		map.repeat.set(cropX, cropY);
		map.offset.set((1 - map.repeat.x) / 2, 1 - .363 - .36 * cropY);

		const spool = progress(seconds, .63, ignition - .63);
		const leap = progress(seconds, ignition, dash);
		const departureX = -.105 + .095 * Math.pow(progress(seconds, 0, ignition), 1.7);
		carrier.root.position.x = span * (departureX + 1.48 * leap * leap);
		carrier.root.visible = leap < 1;
		const power = leap === 1 ? 0 : .14 + .86 * spool * spool;
		const flicker = 1 + .045 * Math.sin(seconds * 51);
		for (const jet of jets.children) jet.scale.set((100 + 1420 * power * power) * flicker, 147 + 172 * power, 1);
		wake.visible = seconds >= ignition && seconds < ignition + .57;
		if (wake.visible) {
			const fade = progress(seconds, ignition + dash, .52);
			wake.position.x = span * (departureX + .47 * leap);
			for (const streak of wake.children) streak.scale.set((950 + 1850 * leap) * (1 - .32 * fade), 220 - 111 * fade, 1);
			wakeStrength.value = 1 - fade;
		}
		frameRenderer.render(renderer, width, height);
	};
	return { render, dispose: function () {
		frameRenderer.dispose(); bay.dispose(); carrier.dispose(); ribbon.dispose(); nozzle.dispose(); trace.dispose();
		map.dispose();
		plate.geometry.dispose(); plateMaterial.dispose(); scene.clear();
	} };
};
