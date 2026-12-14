// Keyframes on the animation clock. Sound effects and combat handoff use elapsed time.
export const LAUNCH_TIMING = {
	carrier: 2.17,
	deck: 3.2,
	release: 4,
	approach: 8.25,
	touchdown: 9.75,
	lift: 14.25,
	end: 16.75,
} as const;

export const descentStart = LAUNCH_TIMING.approach - .85;
export const descentEnd = LAUNCH_TIMING.approach + .65;
const descentDelay = .25;
export const LAUNCH_DURATION = LAUNCH_TIMING.end + descentDelay;

const smoothstep = function (value: number) {
	const t = Math.max(0, Math.min(1, value));
	return t * t * (3 - 2 * t);
};

// Spread the extra quarter second across the descent so both shots keep moving.
export const launchSceneTime = function (elapsed: number) {
	const progress = smoothstep((elapsed - descentStart) / (descentEnd + descentDelay - descentStart));
	const delay = descentDelay * progress;
	return Math.min(elapsed - delay, LAUNCH_TIMING.end);
};

// Briefly hold at black across the switch from orbit to the landing camera.
export const launchFade = function (time: number) {
	const offset = time - LAUNCH_TIMING.approach;
	const duration = offset < 0 ? .38 : .3;
	return 1 - smoothstep((Math.abs(offset) - .05) / duration);
};

export const launchCues = [
	{ at: 2, kind: 'latch' },
	{ at: LAUNCH_TIMING.release, kind: 'release' },
	{ at: LAUNCH_TIMING.touchdown + 0.5 + descentDelay, kind: 'land' },
	{ at: LAUNCH_TIMING.lift + descentDelay, kind: 'lift' },
] as const;
export type LaunchCue = (typeof launchCues)[number]['kind'];
