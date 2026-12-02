import {
	Box3, Color, DirectionalLight, Fog, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial,
	PerspectiveCamera, PlaneGeometry, Scene, Vector3, type WebGLRenderer,
} from 'three';
import { createOrbitPlate } from './orbit-plate';
import { FRAME_RIGS } from './frame-rig';
import { getFrame } from './frames';
import { createGait } from './gait';
import { DROPSHIP_DECK, type LaunchBerth } from './launch-berths';
import { createWayfarer } from './launch-ships';
import { createTransportBay } from './transport-bay';
import type { OwnedTransport } from './transports';
import { LAUNCH_TIMING, sampleLaunchPoseTime } from './launch-timing';
import { createMech } from './mech-3d';
import type { MechFinish } from './mech-skin';
import type { CombatStateView } from './simulation';
import type { createSolidInk } from './solid-ink';

const clamp = function (value: number) { return Math.max(0, Math.min(1, value)); };
const ease = function (value: number) { const t = clamp(value); return t * t * (3 - 2 * t); };
const rampAt = function (time: number) { return 1 - ease((time - .875) / 1.125); };
const bayCloseup = LAUNCH_TIMING.carrier + .7;
const descentStart = 1.6, descentBlend = 1.4;
const ferrySweep = MathUtils.degToRad(115);
const turnExit = 1135;

export interface LaunchTransports {
	readonly aboard: readonly OwnedTransport[];
	readonly assigned: readonly OwnedTransport[];
}

export const createLaunchFlight = function (berths: readonly LaunchBerth[], { aboard, assigned }: LaunchTransports) {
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
	// Ferries in a mixed flight clear the pods' drop column before turning across it.
	const turnEntry = assigned.some(function (hull) { return hull.kind === 'pod'; }) ? 660 : 365;
	const turnSpan = turnExit - turnEntry;
	// Leave the innermost ferry enough radius for its stern to clear the next lane.
	const turnCenterX = bay.ships.reduce(function (center, { hull, berth, sortieIndex }) {
		return sortieIndex !== undefined && hull.kind !== 'pod' ? Math.max(center, berth.x + 360) : center;
	}, 500);
	const scene = new Scene(); scene.background = new Color('#111925');
	const camera = new PerspectiveCamera(38, 1, 2, 32000); scene.add(camera);
	const plateDepth = 24000;
	const plateGeometry = new PlaneGeometry(1, 1);
	const plateMaterial = new MeshBasicMaterial({ toneMapped: false, fog: false });
	const plate = new Mesh(plateGeometry, plateMaterial); plate.position.z = -plateDepth; camera.add(plate);
	const overhead = new HemisphereLight('#c3d8e4', '#514856', 1.55);
	const redCabinLight = new Fog('#4a2533', 0, 500);
	const key = new DirectionalLight('#ffdeb4', 3.1); key.position.set(-1100, 2200, 1600);
	const fill = new DirectionalLight('#89b6cb', 1.05); fill.position.set(2200, 700, -1400);
	scene.add(overhead, key, fill);

	scene.add(carrier.root);
	const crew = new Group(); ship.root.add(crew);
	const rigs: ReturnType<typeof createMech>[] = [];
	const bounds = new Box3();
	let shoulderHeight = 0;
	let manifest: CombatStateView | undefined, livery: MechFinish | undefined;
	const emptyBerths = function () { for (const rig of rigs.splice(0)) rig.dispose(); };
	const embark = function (state: CombatStateView, skin: MechFinish) {
		if (state === manifest && skin === livery) return;
		emptyBerths(); shoulderHeight = 0;
		const entries = [{ frame: state.frame, loadout: state.loadout }, ...state.squadmates.map(function (mate) {
			return { frame: mate.frameId, loadout: mate.loadout };
		})];
		for (const [i, entry] of entries.slice(0, berths.length).entries()) {
			const berth = berths[i];
			if (!berth) throw new Error('Missing deployment berth');
			const rig = createMech(undefined, false, entry.frame, skin);
			rigs.push(rig);
			const heading = Math.PI / 2;
			const gait = createGait({ x: 0, y: 0, angle: heading }, getFrame(entry.frame).size, FRAME_RIGS[entry.frame]);
			rig.pose(gait, heading, { time: 0, heat: 0, hit: 0, recoil: 0, equippedSlots: entry.loadout.map(function (mount, index) { return mount.slot ?? index; }) });
			if (berth.z <= commander.z) shoulderHeight = Math.max(shoulderHeight, bounds.setFromObject(rig.root, true).max.y);
			rig.root.position.set(berth.x, DROPSHIP_DECK.height, berth.z); crew.add(rig.root);
		}
		if (manifest !== state) {
			plateMaterial.map?.dispose();
			plateMaterial.map = createOrbitPlate(state.mission?.map.biome ?? 'badlands', state.seed, 'broadside');
			plateMaterial.needsUpdate = true;
		}
		manifest = state; livery = skin;
	};

	const aim = new Vector3(), inkAnchor = new Vector3();
	const cameraFrom = function (group: Group, ex: number, ey: number, ez: number, ax: number, ay: number, az: number) {
		group.localToWorld(camera.position.set(ex, ey, ez));
		group.localToWorld(aim.set(ax, ay, az)); camera.lookAt(aim);
	};
	const shots = function (seconds: number, aspect: number) {
		const exterior = seconds >= LAUNCH_TIMING.carrier;
		crew.visible = !exterior; plate.visible = exterior;
		const poseTime = sampleLaunchPoseTime(seconds);
		const ramp = rampAt(seconds); ship.setRamp(ramp, rampAt(poseTime));
		const sinceRelease = seconds - LAUNCH_TIMING.release;
		for (const { hull, berth, body, vehicle, sortieIndex } of bay.ships) {
			if (sortieIndex === undefined) continue;
			// Follow the commander out in manifest order.
			const delay = sortieIndex * .43;
			const age = sinceRelease - delay;
			const lift = ease(age / .5);
			vehicle.setThrust(lift);
			if (hull.kind === 'pod') {
				const slide = ease((age - .18) / 1.45);
				const fall = Math.max(0, age - 1.63);
				body.position.set(berth.x, berth.y + 28 * lift - 92 * fall * fall, berth.z + 555 * slide);
			} else {
				const run = Math.max(0, (age - .18) / 2.7);
				const travel = 980 * (run < 1 ? run * run * (2 - run) : run);
				const bend = clamp((travel - turnEntry) / turnSpan);
				// Concentric lanes sweep around the same point outside the bay. Ease the
				// extra arc length into each lane so speed matches both straight legs.
				const radius = turnCenterX - berth.x;
				const arc = turnSpan * bend + (radius * ferrySweep - turnSpan) * ease(bend);
				const yaw = arc / radius, sin = Math.sin(yaw), cos = Math.cos(yaw);
				const outbound = Math.max(0, travel - turnExit);
				const timeDescending = Math.max(0, age - descentStart);
				const pitchIn = clamp(timeDescending / descentBlend);
				const pitchPose = ease((poseTime - LAUNCH_TIMING.release - delay - descentStart) / descentBlend);
				const descent = descentBlend * pitchIn * pitchIn / 2 + Math.max(0, timeDescending - descentBlend);
				body.position.set(berth.x + radius * (1 - cos) + outbound * sin, berth.y + 28 * lift - 125 * descent,
					berth.z + Math.min(travel, turnEntry) + radius * sin + outbound * cos);
				body.rotation.set(.30 * pitchPose, yaw, -.42 * Math.sin(Math.PI * bend), 'YXZ');
			}
		}
		bay.setLaunchProgress(clamp((seconds - bayCloseup) / (LAUNCH_TIMING.release - bayCloseup)));

		if (!exterior) {
			// The hatch seals off the bright gantry. Switch to the practicals'
			// red palette, keeping the near shoulder darker than the aft sill.
			scene.fog = redCabinLight;
			const cabinScale = ship.root.scale.x;
			redCabinLight.near = (20 + 900 * ramp) * cabinScale;
			redCabinLight.far = (470 + 1500 * ramp) * cabinScale;
			camera.near = 2 * cabinScale;
			key.color.set(ramp > .15 ? '#ffe1b7' : '#ef8672');
			overhead.intensity = .95 + .62 * ramp; key.intensity = 1.65 + 1.5 * ramp;
			camera.fov = aspect < .86 ? 74 : 63;
			const eye = DROPSHIP_DECK.height + Math.min(154, shoulderHeight + 17);
			const tall = ease((shoulderHeight - 105) / 46);
			const centerline = leadPod || leadKind === 'shuttle';
			const eyeX = centerline ? -75 : rigs.length === 1 ? -27 : 0;
			cameraFrom(ship.root, eyeX, eye, commander.z - (leadPod ? 70 : 88),
				-3 * Math.sign(commander.x), eye - 54 + 10 * tall, 278);
			ship.root.localToWorld(inkAnchor.set(0, 96, DROPSHIP_DECK.hinge));
			return;
		}

		scene.fog = null; key.color.set('#ffe0b3'); key.intensity = 3.1; overhead.intensity = 1.5;
		camera.near = 12;
		const approach = ease((seconds - LAUNCH_TIMING.descent) / (LAUNCH_TIMING.approach - LAUNCH_TIMING.descent));
		const map = plateMaterial.map;
		if (map) {
			map.repeat.set(.91 - .29 * approach, .47 - .15 * approach);
			map.offset.set(.04 + .10 * approach, .505 - .44 * approach);
		}
		if (seconds < bayCloseup) {
			camera.fov = 37;
			const portrait = clamp((1.2 - aspect) / .65);
			const distance = Math.max(3350, Math.min(14000, (7170 - 640 * portrait) / aspect));
			cameraFrom(carrier.root, -212 - distance * .34, 92 + distance * .17, distance * .94, -212, 88, 0);
			camera.rotateZ(-.045 - .29 * portrait);
		} else {
			const turn = ease((sinceRelease + .1) / 2.7), follow = ease((sinceRelease - .85) / 2.15);
			// Rise above the flight line as the ferry banks away against the planet.
			const chase = ease(lead.body.rotation.y / ferrySweep);
			const { x, y, z } = lead.body.position;
			// Follow a pod's vertical drop. Let a banking ferry descend through the frame.
			const aimHeight = leadPod ? y : MathUtils.lerp(lead.berth.y, y, .32) + 210 * chase * chase;
			// Keep the entire opening in the parked shot, including on a portrait screen.
			// Widen the vertical field as needed to retain the landscape shot's horizontal span.
			const halfFov = MathUtils.degToRad((21.2 + 1.5 * turn - 3.5 * chase) / 2);
			camera.fov = MathUtils.radToDeg(2 * Math.atan(Math.tan(halfFov) * Math.max(1, (16 / 9) / aspect)));
			cameraFrom(carrier.bay, -224 - 651 * turn, 421 + 42 * turn + 900 * chase, 2065 - 90 * turn + 85 * follow,
				MathUtils.lerp(2, x, .8 * follow), MathUtils.lerp(113, aimHeight + 50, .86 * follow), MathUtils.lerp(105, z, .9 * follow));
		}
		lead.body.localToWorld(inkAnchor.set(0, 35, 0));
	};
	return {
		render: function (renderer: WebGLRenderer, ink: ReturnType<typeof createSolidInk>, state: CombatStateView, skin: MechFinish, seconds: number, width: number, height: number) {
			if (width <= 0 || height <= 0) return;
			embark(state, skin);
			camera.aspect = width / height; shots(seconds, camera.aspect); camera.updateProjectionMatrix();
			const field = 2 * plateDepth * Math.tan(camera.fov * Math.PI / 360);
			const cover = Math.max(1, camera.aspect / 1.75); plate.scale.set(field * cover * 1.75, field * cover, 1);
			// Resolve individual hulls and running lights even in a twelve-pod lineup.
			const cell = seconds < LAUNCH_TIMING.carrier ? Math.max(1.25, Math.min(width / 320, height / 200, 3.5))
				: Math.max(1.25, Math.min(width / 700, height / 400, 3.5));
			// Flight uses the battlefield's existing renderer and ink targets.
			if (ink.available) ink.render(scene, camera, width, height, { anchor: inkAnchor, cell });
			else renderer.render(scene, camera);
		},
		dispose: function () {
			emptyBerths(); bay.dispose(); carrier.dispose();
			plateMaterial.map?.dispose(); plateMaterial.dispose(); plateGeometry.dispose(); scene.clear();
		},
	};
};
