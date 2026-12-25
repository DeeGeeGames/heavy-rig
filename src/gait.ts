import type { FieldTerrain } from './field-terrain';
import { dashProgress } from './duel-maneuver';
import { getFrame, MAX_PIVOT_RATE } from './frames';
import { isFixedEmplacement } from './combat-spatial';
import { FRAME_RIGS, STANDARD_LEG_RIG, type LegRig } from './frame-rig';
import { angleDelta, distance, type EnemyKind, type Point, type Unit, type CombatStateView } from './simulation';
export { STANDARD_LEG_RIG, type LegRig } from './frame-rig';

// A boarding ramp can lie above the field. Keep its height sampler in
// the presentation adapter, outside the fixed-step gait and combat state.
export interface GaitSurface extends FieldTerrain { readonly heightAt?: (at: Point) => number }
export const rampSurface = function (terrain: FieldTerrain | undefined, heightAt: (at: Point) => number): GaitSurface {
	return { ...terrain ?? { roads: [], obstacles: [] }, heightAt };
};

interface Body extends Point { angle: number; flightBank?: number }
export interface Foot extends Point { lift: number; angle: number }
type FootIndex = 0 | 1;
interface WalkStep { readonly duration: number; readonly period: number; readonly liftScale: number }
export interface Landing extends Point { angle: number }
interface Swing {
	index: FootIndex;
	from: Foot;
	elapsed: number;
	duration: number;
	launchPitch?: number;
	direction?: number;
	period?: number;
	target?: Landing;
}
export interface FootPose extends Foot { pitch: number; toePitch: number }
interface BodyMotion { lift: number; roll: number; pitch: number; impact: number }
export interface WalkerGait {
	body: Body;
	motion: BodyMotion;
	feet: readonly [Foot, Foot];
	swing: Swing | undefined;
	nextFoot: FootIndex;
	dashing?: boolean;
	travelSpeed?: number;
	doubleSupport?: number;
}
export interface Gaits { player: WalkerGait; squadmates: ReadonlyMap<string, WalkerGait>; enemies: ReadonlyMap<number, WalkerGait>; time: number }
interface Joint extends Point { z: number }

const clamp = function (value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); };
export const advanceGaitHeading = function (from: number, to: number, dt: number) {
	return from + clamp(angleDelta(from, to), -dt * MAX_PIVOT_RATE, dt * MAX_PIVOT_RATE);
};
const mix = function (from: number, to: number, t: number) { return from + (to - from) * t; };
const smooth = function (value: number) { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };
// A late turn or a blocked hull can change the predicted landing in one
// tick. Ease the correction while leaving the planted foot in world space.
export const retargetLanding = function (prior: Landing | undefined, desired: Landing, dt: number, progress: number): Landing {
	if (!prior) return desired;
	const correction = distance(prior, desired);
	// Commit to the plant as the tread comes down. Otherwise even a small
	// steering correction can drag a nearly grounded shoe sideways.
	// Early in recovery the target has little influence on the boot. Let it
	// catch up quickly after braking or reversing a long stride.
	const response = Math.min(1, dt * 16, dt * 180 / Math.max(correction * progress ** 2, 1e-8)) * smooth((1 - progress) / .25);
	return { x: mix(prior.x, desired.x, response), y: mix(prior.y, desired.y, response), angle: prior.angle + angleDelta(prior.angle, desired.angle) * response };
};
const neutralForward = function (rig: LegRig) {
	return rig.footForward ?? (rig.kneeDirection === 1 ? rig.hipForward + 5 : 7);
};
const stancePitch = function (gait: WalkerGait, foot: Foot, size: number, rig: LegRig) {
	const direction = clamp(-gait.motion.pitch / 0.02, -1, 1);
	const trailing = ((gait.body.x - foot.x) * Math.cos(foot.angle) + (gait.body.y - foot.y) * Math.sin(foot.angle)) / size + neutralForward(rig);
	// Even a short step rolls onto its toes. Scale the angle with speed
	// without delaying the weight transfer until the rig is running.
	if (direction > 0) return -direction * 0.32 * smooth((trailing - 2) / 13);
	if (rig.kneeDirection === 1) return -direction * 0.16 * smooth((trailing * direction - 3) / 16);
	return -direction * 0.32 * smooth((trailing * direction - 4) / 18);
};
export const mechScale = function (kind: EnemyKind) { return kind === 'scout' ? 0.8 : kind === 'siege' ? 1.15 : 1; };
const restFoot = function (body: Body, index: FootIndex, size: number, rig: LegRig): Foot {
	const side = index === 0 ? -1 : 1;
	const forward = neutralForward(rig);
	const width = rig.footWidth ?? (rig.kneeDirection === 1 ? rig.hipWidth : 23);
	return {
		x: body.x + Math.cos(body.angle) * forward * size - Math.sin(body.angle) * side * width * size,
		y: body.y + Math.sin(body.angle) * forward * size + Math.cos(body.angle) * side * width * size,
		angle: body.angle, lift: 0,
	};
};
export const createGait = function (body: Body, size = 1, rig: LegRig = STANDARD_LEG_RIG): WalkerGait {
	return { body: { ...body }, motion: { lift: 0, roll: 0, pitch: 0, impact: 0 }, feet: [restFoot(body, 0, size, rig), restFoot(body, 1, size, rig)], swing: undefined, nextFoot: 0, ...(rig.kneeDirection === 1 ? { travelSpeed: 0 } : {}) };
};

// Bring each foot out of its current stride, carry it with the hips, then
// land in a neutral stance. Travel distance never stretches a planted leg.
export const dashGait = function (previous: WalkerGait | undefined, body: Body, progress: number, size: number, rig: LegRig): WalkerGait {
	const pose = createGait({ x: body.x, y: body.y, angle: body.angle }, size, rig);
	const gather = smooth(progress * 3);
	const lift = smooth(Math.min(progress, 1 - progress) * 3);
	for (const [index, foot] of pose.feet.entries()) {
		const prior = previous?.feet[index];
		if (prior && previous && gather < 1) {
			foot.x = mix(prior.x + body.x - previous.body.x, foot.x, gather);
			foot.y = mix(prior.y + body.y - previous.body.y, foot.y, gather);
			foot.angle = prior.angle + angleDelta(prior.angle, foot.angle) * gather;
		}
		foot.lift = Math.max((prior?.lift ?? 0) * (1 - gather), 10 * size * lift);
	}
	pose.dashing = progress < 1;
	pose.motion.lift = 3 * size * lift;
	pose.nextFoot = previous?.nextFoot ?? 0;
	return pose;
};

const advanceBodyMotion = function (motion: BodyMotion, swing: Swing | undefined, forwardSpeed: number, dt: number, legLength: number, effort = 0): BodyMotion {
	const progress = swing ? swing.elapsed / swing.duration : 0;
	// Shift onto the support leg as the other shoe releases. Start lowering
	// the hips before touchdown so the suspension takes the load smoothly.
	const transfer = Math.sin(Math.PI * Math.min(1, progress / .88));
	const supportSide = swing?.index === 0 ? 1 : -1;
	const impact = progress === 1 ? effort : motion.impact * Math.exp(-dt * 14);
	const load = Math.max(impact, effort * smooth((progress - .55) / .45));
	const stride = clamp(forwardSpeed / 90, -1, 1);
	const response = 1 - Math.exp(-dt * 16);
	return {
		lift: mix(motion.lift, legLength * (effort * transfer ** 2 * .055 - load * .045), response),
		roll: mix(motion.roll, supportSide * transfer * effort * .065, response),
		pitch: mix(motion.pitch, -stride * (.035 + load * .025), response),
		impact,
	};
};

// Presentation advances on simulation steps, never render frames. Stance feet
// retain their world position AND heading while the hull passes over them.
export const advanceGait = function (gait: WalkerGait, actualBody: Body, dt: number, size = 1, stride = 1, rig: LegRig = STANDARD_LEG_RIG, step?: WalkStep): WalkerGait {
	if (dt <= 0) return gait;
	// A shutdown can end thrust before the landing tick. Plant both feet
	// instead of preserving an airborne pose as a stationary stance.
	if (gait.dashing || distance(gait.body, actualBody) > 80 * size) return createGait(actualBody, size, rig);
	// AI aim can change instantly on a target switch. Let the visible hull turn
	// through that change without rotating either planted foot with it.
	const body: Body = { x: actualBody.x, y: actualBody.y, angle: advanceGaitHeading(gait.body.angle, actualBody.angle, dt) };
	const dx = (body.x - gait.body.x) / dt; const dy = (body.y - gait.body.y) / dt;
	const forwardSpeed = (dx * Math.cos(body.angle) + dy * Math.sin(body.angle)) / size;
	const turn = angleDelta(gait.body.angle, body.angle) / dt;
	const travelSpeed = Math.hypot(dx, dy);
	const speed = travelSpeed + Math.abs(turn) * 23 * size;
	// Above walking pace, cover more ground per step instead of only raising
	// cadence. Scale by body size and cap the extension to keep limbs in reach.
	const stepStride = stride * clamp(travelSpeed / (60 * size), 1, 3);
	const legLength = rig.upper + rig.lower;
	const humanoid = rig.kneeDirection === 1;
	const travel = humanoid ? { travelSpeed } : {};
	// Lift the first foot on the same tick as acceleration from rest. Requiring
	// rising speed prevents the lingering deceleration tail from restarting it.
	const previousSpeed = gait.travelSpeed ?? 0;
	const starting = humanoid && previousSpeed <= 0.1 && travelSpeed > previousSpeed + 0.001;
	const settling = humanoid && !starting && speed <= 0.1;
	const lateral = dy * Math.cos(body.angle) - dx * Math.sin(body.angle);
	// Open a sidestep with the outside foot. Stepping across first would
	// send the inside boot straight through the planted one.
	const first = starting && Math.abs(lateral) > Math.abs(forwardSpeed * size) * .4
		? lateral < 0 ? 0 : 1 : gait.nextFoot;
	const dwell = Math.min(gait.doubleSupport ?? 0, step ? step.period - step.duration : Infinity);
	const needsStep = function (index: FootIndex) {
		if (step && !settling) return index === first && dwell <= dt / 2;
		return distance(gait.feet[index], restFoot(body, index, size, rig)) > (settling ? 0.05 * size : 10 * size * stepStride)
			|| Math.abs(angleDelta(gait.feet[index].angle, body.angle)) > (settling ? .005 : .5);
	};
	let swing = gait.swing;
	if (!swing && (starting || speed > 0.1 || settling)) {
		const preferred = first;
		const other = preferred === 0 ? 1 : 0;
		const index = starting || needsStep(preferred) ? preferred : other;
		if (starting || needsStep(index)) {
			const from = gait.feet[index]; const rest = restFoot(body, index, size, rig);
			const direction = clamp(((rest.x - from.x) * Math.cos(from.angle) + (rest.y - from.y) * Math.sin(from.angle)) / (8 * size), -1, 1);
			const duration = settling ? 0.24 : step?.duration ?? clamp(26 * size * stepStride / speed, 0.12 * stride, 0.65 * stride);
			swing = { index, from, elapsed: 0, duration, launchPitch: stancePitch(gait, from, size, rig), direction, ...(step ? { period: settling ? duration : step.period } : {}) };
		}
	}
	if (!swing) {
		// Time the weight transfer independently of where the boots started.
		// The neutral stance can be a full step ahead of the walking stance.
		const support = gait.doubleSupport ? { doubleSupport: Math.max(0, dwell - dt) } : {};
		return { ...gait, ...travel, ...support, body, motion: advanceBodyMotion(gait.motion, undefined, forwardSpeed, dt, legLength) };
	}
	// A reversal can strand the support far ahead. Hurry the airborne
	// boot down to free its partner before that leg runs out of reach.
	const support = swing.index === 0 ? 1 : 0;
	const extension = distance(gait.feet[support], restFoot(body, support, size, rig)) / (legLength * size);
	const recovery = smooth((extension - .32) / .22);
	// A slow step can start just before a burst of speed. Shorten the
	// remaining sweep and double support without skipping any swing phase.
	const duration = Math.min(swing.duration, step?.duration ?? Infinity);
	const period = Math.min(swing.period ?? duration, step?.period ?? Infinity);
	const advance = swing.elapsed * (duration / swing.duration) + dt * (1 + recovery);
	const elapsed = Math.min(duration, advance);
	const progress = elapsed / duration;
	// Predict touchdown from actual translation and turning. Re-evaluating this
	// during swing lets reversing and braking redirect the airborne foot.
	const lead = duration - elapsed + (swing.period ? period - duration / 2 : duration * 0.4);
	const desired = restFoot({ x: body.x + dx * lead, y: body.y + dy * lead, angle: body.angle + turn * lead }, swing.index, size, rig);
	const target = retargetLanding(swing.target, desired, dt, progress);
	// Scale both clearance and suspension to the actual step length. This
	// also keeps the last small adjustments under braking close to the floor.
	const travelArc = Math.abs(angleDelta(swing.from.angle, target.angle)) * rig.hipWidth * size;
	const reach = Math.hypot(distance(swing.from, target), travelArc) / (legLength * size);
	const effort = clamp(reach / .38, .02, 1);
	// Clear the ground before sweeping forward, then finish the reach
	// before lowering the tread. Zero velocity and acceleration at each end.
	const eased = progress ** 3 * (10 + progress * (6 * progress - 15));
	const clearance = (4 * progress * (1 - progress)) ** 2;
	const foot: Foot = {
		x: mix(swing.from.x, target.x, eased), y: mix(swing.from.y, target.y, eased),
		angle: swing.from.angle + angleDelta(swing.from.angle, target.angle) * eased,
		lift: clearance * (humanoid ? 6 : 10) * size * effort * (step?.liftScale ?? 1),
	};
	return {
		...travel,
		body, motion: advanceBodyMotion(gait.motion, { ...swing, duration, elapsed }, forwardSpeed, dt, legLength, effort),
		feet: swing.index === 0 ? [foot, gait.feet[1]] : [gait.feet[0], foot],
		swing: progress === 1 ? undefined : { ...swing, duration, elapsed, target, ...(swing.period ? { period } : {}) },
		nextFoot: swing.index === 0 ? 1 : 0,
		...(progress === 1 && swing.period ? { doubleSupport: Math.max(0, period - advance) * (1 - recovery) } : {}),
	};
};

// The gait's feet remain fixed ground contacts. Roll the shoe around its toe
// hinge at push-off or its heel on recovery, then solve the leg to that ankle.
// Keeping this derived from fixed-step state also freezes articulation on pause.
export const footPose = function (gait: WalkerGait, index: FootIndex, size = 1, rig: LegRig = STANDARD_LEG_RIG, heel = -16): FootPose {
	const foot = gait.feet[index];
	const humanoid = rig.kneeDirection === 1;
	const swing = gait.swing?.index === index ? gait.swing : undefined;
	const progress = swing ? swing.elapsed / swing.duration : 0;
	const direction = swing?.direction ?? 0;
	const pitch = swing
		? (swing.launchPitch ?? 0) * (1 - smooth(progress / 0.35))
			- direction * (humanoid ? 0.21 : 0.36) * Math.sin(Math.PI * clamp(progress / 0.52, 0, 1))
			+ direction * (humanoid ? 0.14 : 0.24) * Math.sin(Math.PI * clamp((progress - 0.36) / 0.64, 0, 1))
		: stancePitch(gait, foot, size, rig);
	const curledToe = Math.max(0, -pitch) * (swing ? 1 - smooth((progress - 0.25) / 0.4) : 1)
		- direction * 0.12 * Math.sin(progress * Math.PI) ** 2;
	// Uncurl as clearance runs out, including a toe-first reverse landing.
	const toePitch = Math.max(curledToe, -pitch - Math.atan(foot.lift / (18 * size)));
	const pivotX = pitch < 0 ? 8 : heel; const pivotY = pitch < 0 ? 3 : 0;
	const forward = (pivotX * (1 - Math.cos(pitch)) + pivotY * Math.sin(pitch)) * size;
	const lift = (pivotY * (1 - Math.cos(pitch)) - pivotX * Math.sin(pitch)) * size;
	return { ...foot, x: foot.x + Math.cos(foot.angle) * forward, y: foot.y + Math.sin(foot.angle) * forward, lift: foot.lift + lift, pitch, toePitch };
};

// Retain a 30-degree knee bend, with extra compression on touchdown. Solve the
// shared pelvis above the rolled ankles so neither fixed-length leg locks out.
export const posedLegRig = function (gait: WalkerGait, size: number, rig: LegRig, ankles?: readonly Joint[]): LegRig {
	const bend = (30 + Math.max(0, -gait.motion.lift) * 3) * Math.PI / 180;
	const reach = Math.sqrt(rig.upper ** 2 + rig.lower ** 2 + 2 * rig.upper * rig.lower * Math.cos(bend)) * size;
	const hipHeight = ([0, 1] as const).reduce(function (height, index) {
		const side = index === 0 ? -1 : 1;
		const hipX = gait.body.x + Math.cos(gait.body.angle) * rig.hipForward * size - Math.sin(gait.body.angle) * side * rig.hipWidth * size;
		const hipY = gait.body.y + Math.sin(gait.body.angle) * rig.hipForward * size + Math.cos(gait.body.angle) * side * rig.hipWidth * size;
		const ankle = ankles?.[index] ?? ankleJoint(footPose(gait, index, size, rig), size);
		const dx = ankle.x - hipX, dy = ankle.y - hipY;
		return Math.min(height, (ankle.z + Math.sqrt(Math.max(0, reach ** 2 - dx ** 2 - dy ** 2))) / size);
	}, rig.hipHeight + gait.motion.lift);
	return { ...rig, hipHeight };
};

// Solve fixed-length limbs above the planted or swinging foot. Existing
// callers keep the original Warden anatomy unless they supply a frame rig.
export const ankleJoint = function (foot: Foot & { pitch?: number }, size: number, pitch = foot.pitch ?? 0): Joint {
	const ahead = (-5 * Math.cos(pitch) - 10 * Math.sin(pitch)) * size;
	return { x: foot.x + Math.cos(foot.angle) * ahead, y: foot.y + Math.sin(foot.angle) * ahead, z: (10 * Math.cos(pitch) - 5 * Math.sin(pitch)) * size + foot.lift };
};
export const solveLegToAnkle = function (body: Body, ankle: Joint, index: FootIndex, size: number, rig: LegRig) {
	const side = index === 0 ? -1 : 1;
	const hip: Joint = {
		x: body.x + Math.cos(body.angle) * rig.hipForward * size - Math.sin(body.angle) * side * rig.hipWidth * size,
		y: body.y + Math.sin(body.angle) * rig.hipForward * size + Math.cos(body.angle) * side * rig.hipWidth * size, z: rig.hipHeight * size,
	};
	const dx = ankle.x - hip.x; const dy = ankle.y - hip.y; const dz = ankle.z - hip.z;
	const length = Math.hypot(dx, dy, dz);
	const ux = dx / length; const uy = dy / length; const uz = dz / length;
	const dot = rig.kneeDirection * (Math.cos(body.angle) * ux + Math.sin(body.angle) * uy);
	const px = rig.kneeDirection * Math.cos(body.angle) - dot * ux; const py = rig.kneeDirection * Math.sin(body.angle) - dot * uy; const pz = -dot * uz;
	const poleLength = Math.hypot(px, py, pz);
	const upper = rig.upper * size; const lower = rig.lower * size;
	const along = clamp((upper ** 2 - lower ** 2 + length ** 2) / (2 * length), -upper, upper);
	const bend = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
	const knee: Joint = { x: hip.x + ux * along + px / poleLength * bend, y: hip.y + uy * along + py / poleLength * bend, z: hip.z + uz * along + pz / poleLength * bend };
	return { hip, knee, ankle };
};
export const legJoints = function (body: Body, foot: Foot, index: FootIndex, size = 1, rig: LegRig = STANDARD_LEG_RIG, pitch = 0) {
	return solveLegToAnkle(body, ankleJoint(foot, size, pitch), index, size, rig);
};

const enemyGaitBody = function (enemy: Unit): Body {
	return { x: enemy.x, y: enemy.y, angle: enemy.hullAngle ?? enemy.angle, ...(enemy.flightBank ? { flightBank: enemy.flightBank } : {}) };
};
export const createEnemyGait = function (enemy: Unit): WalkerGait {
	const frame = enemy.catalog?.frameId;
	return createGait(enemyGaitBody(enemy), frame ? getFrame(frame).size : mechScale(enemy.kind), frame ? FRAME_RIGS[frame] : STANDARD_LEG_RIG);
};

export const createGaits = function (state: CombatStateView): Gaits {
	return {
		player: createGait(state.player, getFrame(state.frame).size, FRAME_RIGS[state.frame]),
		squadmates: new Map(state.squadmates.map(function (mate) { return [mate.pilotId, createGait(mate, getFrame(mate.frameId).size, FRAME_RIGS[mate.frameId])]; })),
		enemies: new Map(state.enemies.map(function (enemy) { return [enemy.id, createEnemyGait(enemy)]; })),
		time: state.time,
	};
};
export const advanceGaits = function (gaits: Gaits, state: CombatStateView): Gaits {
	const dt = state.time - gaits.time;
	if (dt < 0) return createGaits(state);
	if (dt === 0) return gaits;
	const dash = dashProgress(state.player, state.time);
	return {
		player: dash !== undefined ? dashGait(gaits.player, state.player, dash, getFrame(state.frame).size, FRAME_RIGS[state.frame]) : advanceGait(gaits.player, state.player, dt, getFrame(state.frame).size, getFrame(state.frame).stride, FRAME_RIGS[state.frame]), time: state.time,
		squadmates: new Map(state.squadmates.map(function (mate) {
			const frame = getFrame(mate.frameId); const rig = FRAME_RIGS[mate.frameId];
			const prior = gaits.squadmates.get(mate.pilotId);
			const progress = dashProgress(mate, state.time);
			if (prior && progress !== undefined) return [mate.pilotId, dashGait(prior, mate, progress, frame.size, rig)];
			return [mate.pilotId, prior ? advanceGait(prior, mate, dt, frame.size, frame.stride, rig) : createGait(mate, frame.size, rig)];
		})),
		enemies: new Map(state.enemies.map(function (enemy) {
			const size = mechScale(enemy.kind);
			const body = enemyGaitBody(enemy);
			const previous = gaits.enemies.get(enemy.id) ?? createEnemyGait(enemy);
			if (enemy.catalog) {
				const frame = getFrame(enemy.catalog.frameId);
				const progress = dashProgress(enemy, state.time);
				if (progress !== undefined) return [enemy.id, dashGait(previous, body, progress, frame.size, FRAME_RIGS[frame.id])];
				return [enemy.id, advanceGait(previous, body, dt, frame.size, frame.stride, FRAME_RIGS[frame.id])];
			}
			if (enemy.kind === 'helicopter' || enemy.kind === 'vtol' || enemy.kind === 'tank' || isFixedEmplacement(enemy.kind)) {
				const forward = (body.x - previous.body.x) * Math.cos(body.angle) + (body.y - previous.body.y) * Math.sin(body.angle);
				return [enemy.id, { ...previous, body, travelSpeed: forward / dt }];
			}
			return [enemy.id, advanceGait(previous, body, dt, size)];
		})),
	};
};
