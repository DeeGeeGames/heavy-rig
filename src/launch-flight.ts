import { B17_PAINT } from './mech-paint';
import {
	Box3, Color, DirectionalLight, Fog, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial,
	PerspectiveCamera, PlaneGeometry, Scene, Vector3, type WebGLRenderer,
} from 'three';
import { createFlightFrame } from './flight-frame';
import { createOrbitPlate, orbitalPlanetSeed } from './orbit-plate';
import { createLaunchBooth } from './launch-booth';
import { FRAME_RIGS } from './frame-rig';
import { getFrame } from './frames';
import { createGait } from './gait';
import { DROPSHIP_DECK, type LaunchBerth } from './launch-berths';
import { createWayfarer } from './launch-ships';
import { createTransportBay, departureInterval, podDropDelay } from './transport-bay';
import type { OwnedTransport } from './transports';
import { descentStart, LAUNCH_TIMING } from './launch-timing';
import { createFieldMech } from './mech-3d';
import type { MechFinish } from './mech-skin';
import type { CombatStateView } from './simulation';
import { getPlanet } from './universe';

const clamp = function (value: number) { return Math.max(0, Math.min(1, value)); };
const ease = function (value: number) { const t = clamp(value); return t * t * (3 - 2 * t); };
const rampAt = function (time: number) { return 1 - ease((time - .875) / 1.125); };

export interface LaunchTransports {
	readonly b17Pilot?: string | undefined;
	readonly aboard: readonly OwnedTransport[];
	readonly assigned: readonly OwnedTransport[];
}

export const createLaunchFlight = function (berths: readonly LaunchBerth[], { aboard, assigned, b17Pilot }: LaunchTransports) {
	const commander = berths[0];
	if (!commander) throw new Error('Missing commander berth');
	const carrier = createWayfarer();
	const bay = createTransportBay(carrier.bay, aboard, assigned);
	const lead = bay.lead;
	if (!lead) {
		bay.dispose(); carrier.dispose();
		throw new Error('Missing assigned commander transport');
	}
	const ship = lead.vehicle, leadKind = lead.hull.kind, leadPod = leadKind === 'pod';
	const firstPod = bay.ships.find(function (entry) { return entry.sortieIndex !== undefined && entry.hull.kind === 'pod'; });
	const podRelease = LAUNCH_TIMING.release + podDropDelay + (firstPod?.sortieIndex ?? 0) * departureInterval;
	const scene = new Scene(); scene.background = new Color('#111925');
	const camera = new PerspectiveCamera(38, 1, 2, 32000); scene.add(camera);
	const booth = firstPod && createLaunchBooth(camera);
	const plateDepth = 24000;
	const plateGeometry = new PlaneGeometry(1, 1);
	const plateMaterial = new MeshBasicMaterial({ toneMapped: false, fog: false });
	const plate = new Mesh(plateGeometry, plateMaterial); plate.position.z = -plateDepth; camera.add(plate);
	const overhead = new HemisphereLight('#c3d8e4', '#514856', 1.55);
	const redCabinLight = new Fog('#4a2533', 0, 500);
	const key = new DirectionalLight('#ffdeb4', 3.1); key.position.set(1700, 2300, 1450);
	const fill = new DirectionalLight('#89b6cb', 1.05); fill.position.set(-1700, 720, -900);
	key.castShadow = true;
	key.shadow.mapSize.set(1536, 1536);
	key.shadow.normalBias = 1.6; key.shadow.intensity = .78; key.shadow.radius = 2;
	const sun = key.shadow.camera;
	sun.left = sun.bottom = -2440; sun.right = sun.top = 2440; sun.far = 6000;
	sun.updateProjectionMatrix();
	scene.add(overhead, key, fill);

	scene.add(carrier.root);
	const frameRenderer = createFlightFrame(scene, camera, key);
	frameRenderer.add(carrier.root);
	const crew = new Group(); ship.root.add(crew);
	const rigs: ReturnType<typeof createFieldMech>[] = [];
	const bounds = new Box3();
	let shoulderHeight = 0;
	let manifest: CombatStateView | undefined, livery: MechFinish | undefined;
	const emptyBerths = function () {
		for (const rig of rigs.splice(0)) {
			frameRenderer.remove(rig.root);
			rig.dispose();
		}
	};
	const embark = function (state: CombatStateView, skin: MechFinish) {
		if (state === manifest && skin === livery) return;
		emptyBerths(); shoulderHeight = 0;
		const entries = [{ pilotId: 'player', frame: state.frame, loadout: state.loadout }, ...state.squadmates.map(function (mate) {
			return { pilotId: mate.pilotId, frame: mate.frameId, loadout: mate.loadout };
		})];
		for (const [i, entry] of entries.slice(0, berths.length).entries()) {
			const berth = berths[i];
			if (!berth) throw new Error('Missing deployment berth');
			const rig = createFieldMech(undefined, false, entry.frame, b17Pilot && b17Pilot === entry.pilotId ? B17_PAINT : skin);
			rigs.push(rig);
			const heading = Math.PI / 2;
			const gait = createGait({ x: 0, y: 0, angle: heading }, getFrame(entry.frame).size, FRAME_RIGS[entry.frame]);
			rig.pose(gait, heading, { time: 0, heat: 0, hit: 0, recoil: 0, equippedSlots: entry.loadout.map(function (mount, index) { return mount.slot ?? index; }) });
			if (berth.z <= commander.z) shoulderHeight = Math.max(shoulderHeight, bounds.setFromObject(rig.root, true).max.y);
			frameRenderer.add(rig.root);
			rig.root.position.set(berth.x, DROPSHIP_DECK.height, berth.z); crew.add(rig.root);
		}
		if (manifest !== state) {
			const planet = state.mission && getPlanet(state.mission.contract.planetId);
			plateMaterial.map?.dispose();
			plateMaterial.map = createOrbitPlate(planet?.biome ?? 'badlands', planet ? orbitalPlanetSeed(planet) : state.seed, 'broadside');
			plateMaterial.needsUpdate = true;
		}
		manifest = state; livery = skin;
	};

	const aim = new Vector3();
	const cameraFrom = function (group: Group, ex: number, ey: number, ez: number, ax: number, ay: number, az: number) {
		group.localToWorld(camera.position.set(ex, ey, ez));
		group.localToWorld(aim.set(ax, ay, az)); camera.lookAt(aim);
	};
	const shots = function (seconds: number, aspect: number) {
		const exterior = seconds >= LAUNCH_TIMING.carrier;
		crew.visible = !exterior; plate.visible = exterior;
		const ramp = rampAt(seconds); ship.setRamp(ramp);
		const sinceRelease = seconds - LAUNCH_TIMING.release;
		bay.setLaunchTime(seconds);

		if (!exterior) {
			// The hatch seals off the bright gantry. Switch to the practicals'
			// red palette, keeping the near shoulder darker than the aft sill.
			scene.fog = redCabinLight;
			const cabinScale = ship.root.scale.x;
			redCabinLight.near = (20 + 900 * ramp) * cabinScale;
			redCabinLight.far = (470 + 1500 * ramp) * cabinScale;
			// A full shuttle puts the lens just inside the armor behind
			// the front berth. Clip those two-sided texels clear of the lens.
			camera.near = (leadKind === 'shuttle' && rigs.length > 1 ? 24 : 2) * cabinScale;
			key.color.set(ramp > .15 ? '#ffe1b7' : '#ef8672');
			overhead.groundColor.set('#836e62');
			overhead.intensity = 1.32 + .43 * ramp; key.intensity = 1.65 + 1.5 * ramp;
			camera.fov = aspect < .86 ? 74 : 63;
			const eye = DROPSHIP_DECK.height + Math.min(133, shoulderHeight + 9);
			const tall = ease((shoulderHeight - 105) / 46);
			const centerline = leadPod || leadKind === 'shuttle';
			const eyeX = centerline ? -75 : rigs.length === 1 ? -27 : 0;
			// On portrait screens keep the nearest rig in the shot as the
			// hatch closes. Wide shots look down the aisle to the ramp.
			const narrow = 1 - MathUtils.smoothstep(aspect, .5, 1.1);
			cameraFrom(ship.root, eyeX, eye, commander.z - (leadPod ? 64 : 87) + 7 * (1 - ramp),
				MathUtils.lerp(-3 * Math.sign(commander.x), commander.x, narrow),
				eye - MathUtils.lerp((leadPod ? 61 : 87) + 10 * tall, shoulderHeight * .44, narrow),
				MathUtils.lerp(245, commander.z + 8, narrow));
			return;
		}

		scene.fog = null; key.color.set('#ffe2bf'); key.intensity = 3.1;
		overhead.groundColor.set('#7a6773'); overhead.intensity = 1.65;
		camera.near = 5;
		// Keep the horizontal framing of each shot on narrow screens without
		// stretching the globe. The texture is shared across all three cuts.
		const frame = function (fov: number, minAspect: number, horizon: number) {
			const half = Math.tan(MathUtils.degToRad(fov / 2));
			camera.fov = MathUtils.radToDeg(2 * Math.atan(half * Math.max(1, minAspect / aspect)));
			const map = plateMaterial.map;
			if (map) {
				map.repeat.set(.91, .45);
				map.offset.set(.04, horizon);
			}
		};
		const { x, y, z } = lead.body.position;
		// Ease to a stop beyond the cut so both cameras keep turning through the fade.
		const turnEnd = LAUNCH_TIMING.approach + .25;
		if (seconds < LAUNCH_TIMING.deck) {
			const pan = (seconds - LAUNCH_TIMING.carrier) / (LAUNCH_TIMING.deck - LAUNCH_TIMING.carrier);
			frame(31, 1.64, .24);
			cameraFrom(carrier.bay, -4850 + 270 * pan, 3090 - 110 * pan, 2500 + 220 * pan, 0, 20, -610);
		} else if (firstPod) {
			const fall = seconds - podRelease;
			const pod = firstPod.body.position;
			if (fall < 0) {
				// The window and console share the camera transform. Hold the
				// station fixed in the bay until the cut below the bows.
				const solo = assigned.length === 1;
				frame(assigned.length === 4 ? 44 : 41, solo ? 1.05 : 1.72, .26);
				cameraFrom(carrier.bay, solo ? -173 : -279, solo ? 184 : 281, solo ? -335 : -565, 0, 51, 31);
			} else {
				// Push through the two bows as the leading pod drops past the
				// deck. Later pods remain overhead in their own lanes.
				const push = ease(fall / Math.max(1.1, descentStart + .12 - podRelease));
				// Rise above the falling pod to bring the planet back into view.
				const turn = MathUtils.smoothstep(seconds, podRelease + .7, turnEnd);
				frame(39, 1.09, .51 - .10 * push - .30 * turn);
				cameraFrom(carrier.bay, pod.x * .64 - 110 + 62 * push - 82 * turn,
					pod.y - 319 + 331 * push + 257 * turn, 1480 - 638 * push,
					pod.x * (.7 + .3 * push), pod.y + 85 - 18 * push, pod.z);
			}
		} else if (sinceRelease < 2) {
			const chase = ease(sinceRelease / 1.55);
			const wide = assigned.length > 1 ? 1 - chase : 0;
			frame(38 + 5 * chase, 1.31 + .38 * wide, .28);
			cameraFrom(carrier.bay, x * (1 - wide) + 39 * chase, y + 123 + 58 * wide + 30 * chase,
				z - 347 - 252 * wide - 110 * chase, x * (1 - wide), y + 55, z + 50);
		} else {
			// Look back at the carrier, then arc around the outside of the
			// lead ship's lane and follow its nose down toward the planet.
			const turn = MathUtils.smoothstep(seconds, LAUNCH_TIMING.release + 2.2, turnEnd);
			const angle = .22 + 2.58 * turn;
			const elevation = .08 + .8 * turn;
			const radius = 460 * Math.cos(elevation);
			frame(39, 1.38, .506 - .39 * turn);
			cameraFrom(carrier.bay, x - radius * Math.sin(angle), y + 65 + 460 * Math.sin(elevation),
				z + radius * Math.cos(angle), x - 32 * (1 - turn), y + 65, z + 42 * turn);
		}
	};
	return {
		embark,
		render: function (renderer: WebGLRenderer, seconds: number, width: number, height: number) {
			if (width <= 0 || height <= 0) return;
			camera.aspect = width / height; shots(seconds, camera.aspect); camera.updateProjectionMatrix();
			booth?.setVisible(seconds >= LAUNCH_TIMING.deck && seconds < podRelease);
			const field = 2 * plateDepth * Math.tan(camera.fov * Math.PI / 360);
			const cover = Math.max(1, camera.aspect / 1.75); plate.scale.set(field * cover * 1.75, field * cover, 1);
			frameRenderer.render(renderer, width, height);
		},
		dispose: function () {
			emptyBerths(); frameRenderer.dispose(); booth?.dispose(); bay.dispose(); carrier.dispose();
			plateMaterial.map?.dispose(); plateMaterial.dispose(); plateGeometry.dispose(); key.shadow.dispose(); scene.clear();
		},
	};
};
