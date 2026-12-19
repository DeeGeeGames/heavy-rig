import { B17_PAINT } from './mech-paint';
import { Box3, DirectionalLight, Group, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { FRAME_RIGS } from './frame-rig';
import { getFrame, type FrameId } from './frames';
import { weaponNumber } from './hardpoints';
import { createGait } from './gait';
import { createFieldMech } from './mech-3d';
import { createActorStacks } from './stack-renderer';
import { configureHangarCamera, createHangarLift, HANGAR_DECK_HEIGHT, HANGAR_RIG_SCALE } from './hangar-lift';
import { configureMiniatureRenderer } from './painted-miniature';
import { getLiveryPreset, supportsMechSkin, type LiveryPresetId } from './mech-skin';

// This view owns no campaign state, input listeners, or animation loop. Its
// caller renders only while the preview is visible and disposes it on teardown.
export const createHangarPreview = function (canvas: HTMLCanvasElement) {
	const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true });
	const scene = new Scene();
	const turntable = new Group();
	scene.add(turntable);
	const camera = new PerspectiveCamera(33, 1, 1, 2200);
	const key = new DirectionalLight('#ffe2b8', 3.2);
	const stacks = createActorStacks(scene, camera, key);
	const rim = new DirectionalLight('#a2acda', 1.6);
	const marker = canvas.parentElement?.querySelector<HTMLElement>('.mount-pin');
	const liftCanvas = canvas.parentElement?.querySelector<HTMLCanvasElement>('.hangar-lift');
	const drawLift = liftCanvas && createHangarLift(liftCanvas);
	const thumbnailCanvas = drawLift ? document.createElement('canvas') : undefined;
	const thumbnailInk = thumbnailCanvas?.getContext('2d');
	let shownSlot: number | null = null;
	let model: ReturnType<typeof createFieldMech> | undefined;
	let selectedFrame: FrameId | undefined;
	let selectedSlots = 'all';
	let invalidated = true;
	let lost = false;
	let failed = false;
	let disposed = false;
	const bounds = new Box3();
	const center = new Vector3();
	const direction = new Vector3(1.2, 0.36, 1).normalize();
	const right = new Vector3().crossVectors(new Vector3(0, 1, 0), direction).normalize();
	const up = new Vector3().crossVectors(direction, right).normalize();
	const point = new Vector3();

	const contextLost = function (event: Event) {
		event.preventDefault();
		lost = true;
		if (marker) marker.hidden = true;
		canvas.dataset['hangarState'] = 'context-lost';
	};
	const contextRestored = function () {
		lost = false;
		failed = false;
		invalidated = true;
		renderer.shadowMap.needsUpdate = true;
		canvas.dataset['hangarState'] = 'restoring';
	};
	const dispose = function () {
		if (disposed) return;
		disposed = true;
		canvas.removeEventListener('webglcontextlost', contextLost);
		canvas.removeEventListener('webglcontextrestored', contextRestored);
		stacks.dispose();
		model?.dispose();
		model = undefined;
		key.shadow.dispose();
		scene.clear();
		renderer.dispose();
		renderer.forceContextLoss();
		canvas.dataset['hangarState'] = 'disposed';
	};
	let selectedSkin: LiveryPresetId | 'B-17' = 'original';
	const setFrame = function (frameId: FrameId, equippedSlots?: readonly number[], skin: LiveryPresetId | 'B-17' = 'original') {
		const slots = equippedSlots?.join(',') ?? 'all';
		const finish = supportsMechSkin(frameId) ? skin : 'original';
		if (disposed || frameId === selectedFrame && slots === selectedSlots && finish === selectedSkin) return;
		const next = createFieldMech(undefined, false, frameId, finish === 'B-17' ? B17_PAINT : getLiveryPreset(finish).finish);
		try {
			next.pose(createGait({ x: 0, y: 0, angle: 0 }, getFrame(frameId).size, FRAME_RIGS[frameId]), 0,
				{ recoil: 0, hit: 0, heat: 0, time: 0, ...(equippedSlots ? { equippedSlots } : {}) });
			if (drawLift) {
				// Gameplay origins can sit off-center from the planted stance.
				// Align the feet in the neutral pose, before parenting to the rotating deck.
				next.root.updateMatrixWorld(true);
				bounds.makeEmpty();
				for (const foot of next.feet ?? []) bounds.expandByObject(foot, true);
				if (bounds.isEmpty()) bounds.setFromObject(next.root);
				bounds.getCenter(center);
				next.root.position.x -= center.x;
				next.root.position.y += HANGAR_DECK_HEIGHT / HANGAR_RIG_SCALE - bounds.min.y;
				next.root.position.z -= center.z;
			} else bounds.setFromObject(next.root);
		}
		catch (error: unknown) { next.dispose(); throw error; }
		// Only the selected rig needs GPU buffers on this canvas.
		stacks.clear();
		model?.dispose();
		model = next;
		selectedFrame = frameId;
		selectedSlots = slots;
		selectedSkin = finish;
		turntable.add(next.root);
		stacks.add(next.root);
		invalidated = true;
		failed = false;
		renderer.shadowMap.needsUpdate = true;
		canvas.dataset['hangarFrame'] = frameId;
		canvas.dataset['hangarSkin'] = finish;
	};
	const frameCamera = function (turnable: boolean) {
		bounds.getCenter(center);
		if (turnable) center.set(0, center.y, 0);
		const verticalTangent = Math.tan(camera.fov * Math.PI / 360);
		const sideSlope = 1.1 / (verticalTangent * camera.aspect);
		const topSlope = 1.03 / verticalTangent;
		const halfX = Math.max(bounds.max.x - center.x, center.x - bounds.min.x);
		const halfZ = Math.max(bounds.max.z - center.z, center.z - bounds.min.z);
		const radius = Math.hypot(halfX, halfZ);
		// The four frustum planes must clear the posed bounds. For a turntable,
		// fit their full sweep about the chassis so the camera stays still.
		const fitPlane = function (axis: Vector3, slope: number) {
			point.copy(direction).addScaledVector(axis, slope);
			const horizontal = turnable ? radius * Math.hypot(point.x, point.z) : halfX * Math.abs(point.x) + halfZ * Math.abs(point.z);
			return horizontal + (bounds.max.y - center.y) * Math.abs(point.y);
		};
		const distance = Math.max(1, fitPlane(right, sideSlope), fitPlane(right, -sideSlope), fitPlane(up, topSlope), fitPlane(up, -topSlope));
		camera.position.copy(center).addScaledVector(direction, distance);
		camera.lookAt(center);
		camera.far = Math.max(2200, distance * 2);
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
	};

	try {
		configureMiniatureRenderer(renderer);
		renderer.shadowMap.autoUpdate = false;
		renderer.setClearColor(0x000000, 0);
		scene.add(new HemisphereLight('#ede9da', '#383644', 2));
		key.position.set(140, 300, 100);
		key.target.position.set(0, 55, 0);
		key.castShadow = true;
		key.shadow.mapSize.set(1024, 1024);
		key.shadow.camera.left = -170;
		key.shadow.camera.right = 170;
		key.shadow.camera.top = 200;
		key.shadow.camera.bottom = -150;
		key.shadow.camera.near = 20;
		key.shadow.camera.far = 700;
		key.shadow.normalBias = 0.3;
		key.shadow.bias = -0.0001;
		rim.position.set(-130, 160, -100);
		scene.add(key, key.target, rim);
		canvas.addEventListener('webglcontextlost', contextLost);
		canvas.addEventListener('webglcontextrestored', contextRestored);
		canvas.dataset['hangarState'] = 'ready';
	}
	catch (error: unknown) { dispose(); throw error; }

	return {
		setFrame,
		thumbnail: function () {
			if (!thumbnailCanvas || !thumbnailInk || lost || failed || disposed) return;
			const yaw = turntable.rotation.y;
			try {
				if (!model) setFrame('warden');
				configureHangarCamera(camera, 1 / HANGAR_RIG_SCALE);
				turntable.rotation.y = 0;
				renderer.setSize(124, 100, false);
				renderer.shadowMap.needsUpdate = true;
				stacks.draw(renderer);
				// Shared crop keeps visible size meaningful even at roster scale.
				thumbnailCanvas.width = 74;
				thumbnailCanvas.height = 82;
				thumbnailInk.drawImage(canvas, 25, 9, 74, 82, 0, 0, 74, 82);
				return thumbnailCanvas.toDataURL();
			} catch (error: unknown) {
				console.warn('Rig thumbnail unavailable', error);
				return undefined;
			} finally {
				turntable.rotation.y = yaw;
				invalidated = true;
				renderer.shadowMap.needsUpdate = true;
			}
		},
		render: function (slot: number | null = null, yaw?: number) {
			if (disposed || lost || failed || !canvas.isConnected) return;
			const w = canvas.clientWidth;
			const h = canvas.clientHeight;
			if (w <= 0 || h <= 0) return;
			// Keep the fitted hardware readable at small sizes and bound
			// the texel footprint when an inspection panel is enlarged.
			const density = Math.min(1, 400 / h, 496 / w);
			const rasterWidth = Math.max(1, Math.round(w * density));
			const rasterHeight = Math.max(1, Math.round(h * density));
			const reframe = invalidated || canvas.width !== rasterWidth || canvas.height !== rasterHeight;
			const turned = turntable.rotation.y !== (yaw ?? 0);
			if (!reframe && !turned && slot === shownSlot) return;
			try {
				if (!model) setFrame('warden');
				if (reframe) {
					renderer.setSize(rasterWidth, rasterHeight, false);
					if (drawLift) configureHangarCamera(camera, 1 / HANGAR_RIG_SCALE);
					else { camera.aspect = w / h; frameCamera(yaw !== undefined); }
				}
				if (turned) {
					turntable.rotation.y = yaw ?? 0;
					renderer.shadowMap.needsUpdate = true;
				}
				if (reframe || turned) {
					stacks.draw(renderer);
					drawLift?.(turntable.rotation.y);
					invalidated = false;
					canvas.dataset['hangarState'] = 'rendered';
				}
				if (marker) {
					const muzzle = slot === null ? undefined : model?.muzzles[slot];
					marker.hidden = !muzzle;
					if (muzzle && model && selectedFrame && slot !== null) {
						const label = String(weaponNumber(selectedFrame, slot)).padStart(2, '0');
						if (marker.textContent !== label) marker.textContent = label;
						model.root.localToWorld(point.copy(muzzle)).project(camera);
						const x = (point.x + 1) / 2, y = (1 - point.y) / 2;
						const pinLeft = (1 - x) * w < marker.offsetWidth + 12; // Leader gap and shadow.
						const pinBelow = y * h < marker.offsetHeight + 2;
						marker.classList.toggle('pin-left', pinLeft);
						marker.classList.toggle('pin-below', pinBelow);
						marker.style.left = `${x * 100}%`;
						marker.style.top = `${y * 100}%`;
					}
				}
				shownSlot = slot;
			}
			catch (error: unknown) {
				failed = true;
				if (marker) marker.hidden = true;
				canvas.dataset['hangarState'] = 'unavailable';
				console.warn('Hangar preview unavailable', error);
			}
		},
		dispose,
	};
};

// A department retains its renderer across selections while its canvas is mounted.
export const createHangarPreviewSlot = function () {
	let current: { canvas: HTMLCanvasElement; view: ReturnType<typeof createHangarPreview> } | undefined;
	const clear = function () { current?.view.dispose(); current = undefined; };
	const forCanvas = function (canvas: HTMLCanvasElement) {
		if (current?.canvas === canvas) return current.view;
		clear();
		if (canvas.dataset['hangarFailed'] === 'true') return undefined;
		try {
			const view = createHangarPreview(canvas);
			current = { canvas, view };
			return view;
		} catch (error: unknown) {
			canvas.dataset['hangarFailed'] = 'true';
			console.warn('Rig preview unavailable', error);
			return undefined;
		}
	};
	return { forCanvas, clear, releaseDetached: function () { if (current && !current.canvas.isConnected) clear(); } };
};
