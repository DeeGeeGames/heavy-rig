export const TARGETING_LIMIT = 115 * Math.PI / 180;
export const CONE_HALF_ANGLE = 16.875 * Math.PI / 180;
export const PLAYER_TORSO_LIMIT = TARGETING_LIMIT - CONE_HALF_ANGLE;

const delta = function (from: number, to: number) { return Math.atan2(Math.sin(to - from), Math.cos(to - from)); };
const clamp = function (value: number, limit: number) { return Math.max(-limit, Math.min(limit, value)); };

export const inFiringArc = function (body: { x: number; y: number }, legs: number, target: { x: number; y: number }): boolean {
	if (target.x === body.x && target.y === body.y) return true;
	return Math.abs(delta(legs, Math.atan2(target.y - body.y, target.x - body.x))) <= TARGETING_LIMIT + 1e-9;
};

// A target anywhere in the blind sector stays on the current side, even as
// it crosses the rear centerline. Either targeting boundary is still reachable.
const destination = function (legs: number, current: number, target: number, limit: number) {
	const requested = delta(legs, target);
	return Math.abs(requested) <= TARGETING_LIMIT + 1e-9 ? clamp(requested, limit)
		: (Math.sign(current) || Math.sign(requested) || 1) * limit;
};

export const playerConeHeading = function (legs: number, torso: number, target: number, steeringToAim = false) {
	// When the legs turn toward a rear target, the torso can lag on the
	// opposite side. Approach the stop in the direction of the pivot.
	if (steeringToAim) return legs + clamp(delta(legs, target), PLAYER_TORSO_LIMIT);
	return legs + destination(legs, delta(legs, torso), target, PLAYER_TORSO_LIMIT);
};

// Clamp before aiming so leg motion carries the torso at its mechanical stops.
// Interpolate in leg-relative space: switching sides must pass through the front.
export const turnTorso = function (legs: number, torso: number, target: number, travel: number, manual?: number, limit = TARGETING_LIMIT): number {
	const current = clamp(delta(legs, torso), limit);
	if (manual !== undefined) return legs + clamp(current + clamp(manual, 1) * travel, limit);
	const desired = destination(legs, current, target, limit);
	return legs + clamp(current + clamp(desired - current, travel), limit);
};
