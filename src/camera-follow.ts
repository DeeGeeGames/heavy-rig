import type { Effect, Point } from './simulation';
import type { FeedbackFamily } from './weapon-feedback';
import { DEFAULT_COMBAT_ZOOM, MIN_COMBAT_ZOOM } from './shared/camera-zoom';

const cameraImpulse: Readonly<Record<FeedbackFamily, { fire: number; impact: number }>> = {
	bullet: { fire: 0.30, impact: 0.30 }, cannon: { fire: 3.6, impact: 2.8 },
	missile: { fire: 1.3, impact: 2.4 }, rocket: { fire: 1.5, impact: 2.6 }, artillery: { fire: 0, impact: 3.2 },
};
export const weaponCameraKick = function (effects: readonly Effect[], player: Point, time: number): Point {
	let fireX = 0, fireY = 0, fireMagnitude = 0;
	let impactX = 0, impactY = 0;
	for (const effect of effects) {
		const cue = effect.feedback;
		if (!cue) continue;
		const age = time - cue.time;
		if (age < 0 || age >= 0.5) continue;
		let direction = cue.direction;
		let gain = cue.heavy ? 1.48 : 0.19;
		if (cue.shooter !== 0) {
			if (cue.type === 'fire') continue;
			if (cue.heavy) {
				const x = player.x - effect.x, y = player.y - effect.y;
				const distance = Math.hypot(x, y);
				const proximity = Math.max(0, 1 - distance / 450);
				if (proximity === 0) continue;
				gain *= proximity;
				if (distance > 1) direction = { x: x / distance, y: y / distance, elevation: 0 };
			} else if (cue.target !== 0) continue;
		}
		// Project the 3D impulse onto the isometric camera's right and down axes.
		const x = (direction.x - direction.y) / Math.SQRT2;
		const y = (direction.x + direction.y - 2 * direction.elevation) / Math.sqrt(6);
		const length = Math.hypot(x, y);
		if (length < 0.001) continue;
		const strength = cameraImpulse[cue.family];
		if (cue.type === 'fire') {
			const kick = strength.fire * gain * Math.exp(-age * (cue.family === 'bullet' ? 27 : 14)) * Math.cos(age * 34);
			if (Math.abs(kick) > fireMagnitude) {
				fireMagnitude = Math.abs(kick); fireX = x / length * kick; fireY = y / length * kick;
			}
		} else {
			const kick = strength.impact * gain * Math.exp(-age * 12) * Math.cos(age * 40);
			impactX -= x / length * kick; impactY -= y / length * kick;
			if (cue.heavy) impactY += gain / 1.48 * strength.impact * 0.67 * Math.sin(age * 64) * Math.exp(-age * 15);
		}
	}
	// Salvos land in the same tick. Limit their combined camera travel.
	const scale = Math.min(1, 6 / (Math.hypot(impactX, impactY) || 1));
	return { x: fireX + impactX * scale, y: fireY + impactY * scale };
};

export interface CameraObstruction { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }
interface FollowInput {
	readonly width: number; readonly height: number;
	readonly velocity: Point; readonly maxSpeed: number; readonly turret: number;
	readonly pointer: Point | undefined;
	readonly zoom?: number;
}

// Screen fractions make the limits consistent through aspect ratio and zoom.
const screenDirection = function (direction: Point, width: number, height: number): Point {
	const x = (direction.x - direction.y) * Math.sqrt(3) / 2 / width;
	const y = (direction.x + direction.y) * 0.5 / height;
	const length = Math.hypot(x, y);
	return length > 0 ? { x: x / length, y: y / length } : { x: 0, y: 0 };
};

export const cameraLookAhead = function (input: FollowInput): Point {
	const { width, height, velocity, maxSpeed, turret, pointer, zoom = DEFAULT_COMBAT_ZOOM } = input;
	if (width <= 0 || height <= 0) return { x: 0, y: 0 };
	const movement = screenDirection(velocity, width, height);
	const heading = { x: Math.cos(turret), y: Math.sin(turret) };
	const facing = screenDirection(heading, width, height);
	const travelSpeed = Math.hypot(velocity.x, velocity.y);
	const speed = Math.min(1, travelSpeed / Math.max(1, maxSpeed));
	// Measure the 45-degree window on the ground, independent of viewport shape.
	const alignment = travelSpeed > 0 ? (velocity.x * heading.x + velocity.y * heading.y) / travelSpeed : 0;
	const aligned = Math.max(0, Math.min(1, (alignment - Math.SQRT1_2) / (1 - Math.SQRT1_2)));
	const zoomOut = Math.max(0, Math.min(1, (DEFAULT_COMBAT_ZOOM - zoom) / (DEFAULT_COMBAT_ZOOM - MIN_COMBAT_ZOOM)));
	const wide = zoomOut * zoomOut * (3 - 2 * zoomOut);
	const bonus = (0.05 + 0.065 * wide) * speed * aligned * aligned * (3 - 2 * aligned);
	// The centered ground anchor is independent of the current camera offset.
	const distance = pointer ? Math.hypot((pointer.x - width / 2) / (width / 2), (pointer.y - height * 0.52) / (height / 2)) : 0;
	const reach = Math.max(0, Math.min(1, (distance - 0.12) / 0.68));
	const reachWeight = reach * reach * (3 - 2 * reach);
	const wideAim = wide * (pointer ? 0.025 + 0.03 * reachWeight : 0.055);
	const aimLead = (pointer ? 0.025 + 0.095 * reachWeight : 0.10) + wideAim;
	const travelLead = speed * 0.08 + bonus;
	const x = movement.x * travelLead + facing.x * aimLead;
	const y = movement.y * travelLead + facing.y * aimLead;
	const limit = Math.max(1, Math.hypot(x, y) / (0.18 + bonus + wideAim));
	return { x: x / limit, y: y / limit };
};

export const smoothCameraOffset = function (current: Point, desired: Point, dt: number): Point {
	const blend = -Math.expm1(-Math.max(0, dt) / 0.25);
	return { x: current.x + (desired.x - current.x) * blend, y: current.y + (desired.y - current.y) * blend };
};

const interval = function (origin: number, travel: number, low: number, high: number): readonly [number, number] {
	if (travel === 0) return origin > low && origin < high ? [-Infinity, Infinity] : [Infinity, -Infinity];
	const a = (low - origin) / travel; const b = (high - origin) / travel;
	return [Math.min(a, b), Math.max(a, b)];
};

// Limit the entire path from center to offset so smoothing cannot cross a HUD
// panel. If a panel already covers the center, don't add drift toward that panel.
export const constrainCameraOffset = function (offset: Point, width: number, height: number, radius: Point, obstructions: readonly CameraObstruction[]): Point {
	let amount = 1;
	const origin = { x: width / 2, y: height * 0.52 };
	const travel = { x: -offset.x * width, y: -offset.y * height };
	if (travel.x !== 0) amount = Math.min(amount, Math.max(0, (travel.x > 0 ? width - radius.x - origin.x : origin.x - radius.x) / Math.abs(travel.x)));
	if (travel.y !== 0) amount = Math.min(amount, Math.max(0, (travel.y > 0 ? height - radius.y - origin.y : origin.y - radius.y) / Math.abs(travel.y)));
	for (const rect of obstructions) {
		const left = rect.left - radius.x; const right = rect.right + radius.x;
		const top = rect.top - radius.y; const bottom = rect.bottom + radius.y;
		if (origin.x > left && origin.x < right && origin.y > top && origin.y < bottom) {
			const towardX = travel.x * ((left + right) / 2 - origin.x);
			const towardY = travel.y * ((top + bottom) / 2 - origin.y);
			if (towardX + towardY > 0) amount = 0;
			continue;
		}
		const [enterX, exitX] = interval(origin.x, travel.x, left, right);
		const [enterY, exitY] = interval(origin.y, travel.y, top, bottom);
		const enter = Math.max(enterX, enterY, 0);
		const exit = Math.min(exitX, exitY);
		if (enter < exit && enter <= amount) amount = Math.max(0, enter - 0.01);
	}
	return { x: offset.x * amount, y: offset.y * amount };
};

// Project the line of engagement in the same isometric basis as alignCamera.
// Leave a margin beyond both rigs. At close range this naturally returns to
// the normal view, without applying any zoom to free-aim mouse movement.
export const engagementView = function (width: number, height: number, scale: number, delta: Point, elevation: number, maxZoom = DEFAULT_COMBAT_ZOOM) {
	const x = (delta.x - delta.y) * Math.sqrt(3) / 2 * scale / width;
	const y = ((delta.x + delta.y) / 2 - elevation) * scale / height;
	// On phones a centered reticle needs room for the edge markers and touch
	// controls. Let tracking pull wider than the manual stops on narrow screens.
	const narrow = width < 600;
	const zoom = Math.max(narrow ? .25 : MIN_COMBAT_ZOOM, Math.min(maxZoom,
		(narrow ? .56 : .63) / Math.abs(x), (height < 500 ? .45 : .55) / Math.abs(y)));
	const offset = function (span: number) { return Math.sign(span) * Math.min(.29, Math.abs(span) * zoom * .46); };
	return { zoom, offset: { x: offset(x), y: offset(y) } };
};
