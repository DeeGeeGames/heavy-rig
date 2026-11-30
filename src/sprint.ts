export type SprintMode = 'hold' | 'toggle';

export const SPRINT_SPEED_MULTIPLIER = 1.5;
export const SPRINT_HEAT_PER_SECOND = 30;

export const createSprintInput = function () {
	let requested = false;
	let needsRelease = true;
	const cancel = function () { requested = false; needsRelease = true; };
	const sample = function (mode: SprintMode, held: boolean, pressed: boolean, blocked: boolean) {
		if (blocked) { cancel(); return; }
		// A fresh edge also covers release and re-press between frames.
		if (!held || pressed) needsRelease = false;
		if (mode === 'hold') requested = held && !needsRelease;
		else if (pressed) requested = !requested;
	};
	return { cancel, sample, get requested() { return requested; } };
};
