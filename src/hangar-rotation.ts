const FULL_TURN = 2 * Math.PI;
const STICK_TURN_RATE = FULL_TURN / 3; // Three seconds per revolution at full deflection.

export const mountHangarRotation = function (bay: HTMLElement, signal: AbortSignal) {
	let yaw = 0;
	let drag: { id: number; x: number; width: number } | undefined;
	const turn = function (radians: number) { yaw = (yaw + radians) % FULL_TURN; };
	const release = function () {
		if (!drag) return;
		const { id } = drag;
		drag = undefined;
		delete bay.dataset['turning'];
		if (bay.hasPointerCapture(id)) bay.releasePointerCapture(id);
	};
	bay.addEventListener('pointerdown', function (event) {
		const canvas = event.target;
		if (drag || !event.isPrimary || event.button !== 0 || !(canvas instanceof HTMLCanvasElement)
			|| canvas.dataset['hangarState'] !== 'rendered' || !canvas.clientWidth) return;
		event.preventDefault(); // Keep the inspected mount focused.
		bay.setPointerCapture(event.pointerId);
		drag = { id: event.pointerId, x: event.clientX, width: canvas.clientWidth };
		bay.dataset['turning'] = 'true';
	}, { signal });
	bay.addEventListener('pointermove', function (event) {
		if (!drag || event.pointerId !== drag.id) return;
		if (bay.inert || bay.hidden || !(event.buttons & 1)) { release(); return; }
		turn((event.clientX - drag.x) * Math.PI / drag.width);
		drag.x = event.clientX;
	}, { signal });
	for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
		bay.addEventListener(name, function (event) { if (event.pointerId === drag?.id) release(); }, { signal });
	}
	return {
		get yaw() { return yaw; },
		turnWithStick: function (axis: number, dt: number) { if (!drag) turn(axis * STICK_TURN_RATE * dt); },
		release,
	};
};
