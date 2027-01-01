import { angleDelta } from './simulation';
import { advanceGaitHeading, retargetLanding, type Foot, type Landing, type LegRig, type WalkerGait } from './gait';

export const RUN_ENTER_SPEED = 50;
export const RUN_EXIT_SPEED = 42;
export interface AuthoredRunProfile {
	readonly cycleSeconds: number;
	readonly stanceFraction: number;
	readonly referenceSpeed: number;
	readonly enterSpeed: number;
	readonly exitSpeed: number;
	readonly swingLift: number;
	/** Share of lift held through recovery. Long reverse-jointed legs need room to extend. */
	readonly earlyLift?: number;
	readonly bodyLift: number;
	readonly bodyRoll: number;
	readonly bodyPitch: number;
	readonly footPitch: number;
	readonly landingLead?: number;
	readonly toeOffPitch?: number;
	readonly steadyPushOff?: boolean;
	/** Pairs the leading recovery with the opposite toe-off, reaching full extension at this forward ground speed. */
	readonly fullPushOffSpeed?: number;
	readonly flightStride?: { readonly rearReach: number; readonly rearSweep: number; readonly forwardReach: number; readonly forwardLift: number };
}
export const WARDEN_RUN_PROFILE: AuthoredRunProfile = {
	cycleSeconds: 0.94, stanceFraction: 0.32, referenceSpeed: 90,
	enterSpeed: RUN_ENTER_SPEED, exitSpeed: RUN_EXIT_SPEED,
	swingLift: 12, bodyLift: 4.6, bodyRoll: .05, bodyPitch: .06, footPitch: .18,
};
export const KESTREL_RUN_PROFILE: AuthoredRunProfile = {
	cycleSeconds: 1.05, stanceFraction: 0.26, referenceSpeed: 85, enterSpeed: 40, exitSpeed: 32,
	swingLift: 8, earlyLift: .15, bodyLift: 5.2, bodyRoll: .035, bodyPitch: .052, footPitch: .22,
};
export const runSwingRate = function (speed: number, stopping: boolean, profile: AuthoredRunProfile): number {
	return stopping ? 1.6 : Math.max(1, speed / profile.referenceSpeed);
};

interface RunSwing { readonly from: Foot; readonly elapsed: number; readonly duration: number; readonly target?: Landing; readonly toeOff?: number; readonly recoveryScale?: number }
interface RunLeg { readonly swing: RunSwing | undefined; readonly swingPhase: boolean; readonly releaseAt?: number; readonly toeOff?: number; readonly rearStretch?: number; readonly sideRecovery?: true }
interface RunConditions { readonly grade: number; readonly sideStepping: boolean }
interface RunState { readonly phase: number; readonly swingRate: number; readonly legs: readonly [RunLeg, RunLeg]; readonly stopping: boolean; readonly flightStretch?: number; readonly sideHandoff?: true }
export interface AuthoredGait extends WalkerGait {
	readonly running?: RunState;
	readonly sideStepping?: boolean;
	readonly walkPushOff?: { readonly toeOff: readonly [number, number]; readonly landingOffset: number };
}

const smooth = function (value: number) { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const flightReach = function (progress: number, peak: number, end = .5) {
	return smooth(progress / peak) * (1 - smooth((progress - peak) / (end - peak)));
};
const phaseOf = function (phase: number, index: 0 | 1) { return (phase + index * 0.5) % 1; };
const beginRun = function (gait: AuthoredGait, speed: number, rig: LegRig, profile: AuthoredRunProfile, stanceFraction: number): RunState {
	const { cycleSeconds } = profile;
	const support = gait.swing ? gait.swing.index === 0 ? 1 : 0 : gait.nextFoot === 0 ? 1 : 0;
	const foot = gait.feet[support];
	const walkCenter = (rig.footForward ?? rig.hipForward + 5) - (gait.walkPushOff?.landingOffset ?? 0);
	const ahead = (foot.x - gait.body.x) * Math.cos(gait.body.angle) + (foot.y - gait.body.y) * Math.sin(gait.body.angle) - walkCenter;
	// A trailing walk contact is already near toe-off. Reusing its stance progress
	// prevents the run handoff from pinning it through another full support phase.
	const rate = Math.max(1, speed / profile.referenceSpeed);
	const progress = Math.max(0, Math.min(0.999, 0.5 - ahead / (speed * cycleSeconds * stanceFraction / rate)));
	const phase = (progress * stanceFraction + support * 0.5) % 1;
	const leg = function (index: 0 | 1): RunLeg {
		const local = phaseOf(phase, index); const swinging = local >= stanceFraction;
		const roll = gait.walkPushOff ? { toeOff: gait.walkPushOff.toeOff[index] } : {};
		// Finish the airborne part of this walk without replaying the entire
		// lift, reach and ankle roll in the remaining fraction of a step.
		const recoveryScale = smooth((1 - local) / (1 - stanceFraction));
		const from = gait.feet[index];
		return { ...roll, swingPhase: swinging, swing: swinging ? { ...roll, from, elapsed: 0, duration: (1 - local) * cycleSeconds, recoveryScale } : undefined };
	};
	return { phase, swingRate: rate, legs: [leg(0), leg(1)], stopping: false };
};

// Each leg has a shorter stance than half a cycle. Their swings overlap, giving
// two genuine flight intervals while stance contacts remain fixed in the world.
export const advanceAuthoredRun = function (previous: AuthoredGait, actual: WalkerGait['body'], dt: number, rig: LegRig, profile: AuthoredRunProfile, conditions: RunConditions): AuthoredGait {
	const { grade, sideStepping } = conditions;
	const { cycleSeconds, stanceFraction } = profile;
	if (dt <= 0) return previous;
	const body = { ...actual, angle: advanceGaitHeading(previous.body.angle, actual.angle, dt) };
	const dx = (body.x - previous.body.x) / dt; const dy = (body.y - previous.body.y) / dt;
	const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
	const speed = dx * cos + dy * sin;
	const travelSpeed = Math.hypot(dx, dy);
	const sideShare = Math.abs(dy * cos - dx * sin) / Math.max(.01, travelSpeed);
	// Start with a grounded jog. Flight opens up over the same speed range
	// as the stride, retaining the longer stance of short, heavy legs.
	const effort = smooth((speed - profile.exitSpeed) / (profile.referenceSpeed - profile.exitSpeed));
	const support = stanceFraction + Math.max(0, .47 - stanceFraction) * (1 - effort);
	const before = previous.running ?? beginRun(previous, speed, rig, profile, support);
	const sideHandoff = sideStepping || before.sideHandoff === true;
	const stopping = sideHandoff || speed < profile.exitSpeed || before.stopping && speed < profile.enterSpeed;
	const stance = stopping ? 0.6 : support;
	// Finish the airborne step promptly under braking instead of leaving its
	// supporting partner stretched ahead of a reversing hull.
	// Cover higher ground speeds with cadence after extending the stride, so
	// planted contacts remain inside the measured legs' reach at 180 m/s.
	// Do not yank a fully stretched heavy foot forward on the first brake
	// tick. Restore the quicker landing rate as the extra reach fades.
	const rate = sideHandoff ? 2.6 : runSwingRate(travelSpeed, stopping, profile) - (stopping && profile.steadyPushOff ? 0.6 * (before.flightStretch ?? 0) : 0);
	const phase = (before.phase + dt * rate / cycleSeconds) % 1;
	const turn = angleDelta(previous.body.angle, body.angle) / dt;
	const flightStride = profile.flightStride;
	// Blend back toward the shorter stride during sharp steering, braking,
	// or when a long recovery swing would bring the guard into an uphill bank.
	const turning = Math.abs(turn) / (profile.steadyPushOff ? 0.8 : 1);
	const gradeBlend = profile.steadyPushOff ? (grade - 0.20) / 0.22 : (grade - 0.30) / 0.20;
	const speedStretch = profile.fullPushOffSpeed ? Math.min(1, Math.max(0, speed / profile.fullPushOffSpeed)) : effort;
	const straight = (1 - smooth(turning)) * (1 - smooth(gradeBlend)) * (1 - smooth((sideShare - .15) / .4));
	const desiredStretch = flightStride && !stopping ? speedStretch * straight : 0;
	const previousStretch = before.flightStretch ?? (profile.fullPushOffSpeed ? desiredStretch : 0);
	const stretch = flightStride ? previousStretch + (desiredStretch - previousStretch) * (1 - Math.exp(-dt * 12)) : 0;
	const flightStretch = profile.steadyPushOff && stretch < 1e-4 ? 0 : stretch;
	const paired = (profile.fullPushOffSpeed ?? 0) > 0 && stanceFraction < 0.5;
	const launchWeight = function (toeOff: number | undefined) {
		return profile.toeOffPitch ? smooth((toeOff ?? 0) / (profile.toeOffPitch * 0.85)) : 0;
	};
	const pushOffScale = paired ? flightStretch : Math.min(1, Math.max(0, speed / profile.referenceSpeed)) * straight;
	// At the middle of a flight interval both feet are equally far in time
	// from toe-off and touchdown. Mirror their extension about this pose.
	// Keep a minimum recovery time at low speed, where flight itself can
	// last less than two simulation ticks.
	const flightMidpoint = Math.max(.14, (0.5 - support) / (2 * (1 - support)));
	const fullLead = (profile.landingLead ?? .5) + (paired ? .05 * (1 - effort) : 0);
	// Grow from the walking touchdown lead into the full-speed split. Use the
	// neutral ankle placement again on banks and turns where the stride shortens.
	const contactLead = sideHandoff ? .15 : .5 + (fullLead - .5) * (paired ? straight : flightStretch);
	const restForward = rig.footForward ?? rig.hipForward + 5;
	const forward = restForward + (rig.hipForward - restForward) * straight * (paired || !flightStride ? 1 : 1 - effort);
	const settling = stopping && before.legs.every(function (leg) { return !leg.swing; });
	let landed = false;
	const advanceLeg = function (index: 0 | 1): { foot: Foot; leg: RunLeg } {
		const old = before.legs[index]; const local = phaseOf(phase, index);
		// Braking lengthens the next stance. Applying that extra time to
		// an already loaded leg can strand its boot far behind the hips.
		const releaseAt = stopping ? stance : Math.min(stance, old.releaseAt ?? stance);
		const swingPhase = local >= releaseAt;
		let step = dt * rate;
		let swing = old.swing;
		const side = index === 0 ? -1 : 1;
		const width = rig.footWidth ?? rig.hipWidth;
		const contact = previous.feet[index];
		// Do not leave the last support pinned until the other leg completes
		// its longer forward recovery. Bring it under the hull in a short step.
		const recovery = sideHandoff && !swing && !old.sideRecovery
			&& Math.hypot(contact.x - body.x - cos * forward + sin * side * width, contact.y - body.y - sin * forward - cos * side * width) > 16;
		if (recovery) {
			swing = { from: contact, elapsed: 0, duration: .36, toeOff: old.toeOff ?? 0 };
		} else if (!swing && !settling && !sideHandoff && !old.swingPhase && swingPhase) {
			// The toe left the ground partway through this tick. Count just
			// the airborne fraction so both feet share the same flight timing.
			step = Math.min(step, (local - releaseAt) * cycleSeconds);
			const duration = (1 - local) * cycleSeconds + step;
			swing = { from: previous.feet[index], elapsed: 0, duration, toeOff: old.toeOff ?? 0 };
		}
		const leg = function (next: RunSwing | undefined, desiredToeOff: number, rearStretch = 0): RunLeg {
			const recovered = recovery || old.sideRecovery ? { sideRecovery: true as const } : {};
			const state = { swing: next, swingPhase, releaseAt: next ? stance : releaseAt, ...recovered };
			if (profile.toeOffPitch === undefined) return state;
			const current = old.toeOff ?? 0;
			// Keep the ankle continuous if the run begins partway through stance
			// or the hull brakes suddenly on a raised heel.
			const change = desiredToeOff - current;
			const limit = dt * (stopping || !previous.running ? 2.4 : 8);
			return { ...state, toeOff: current + Math.max(-limit, Math.min(limit, change)), ...(flightStride ? { rearStretch } : {}) };
		};
		if (!swing) {
			const toeOff = swingPhase || stopping ? 0 : (profile.toeOffPitch ?? 0) * pushOffScale * smooth((local / releaseAt - .2) / .8);
			return { foot: previous.feet[index], leg: leg(undefined, toeOff) };
		}
		const elapsed = Math.min(swing.duration, swing.elapsed + step); const progress = elapsed / swing.duration;
		const lead = (swing.duration - elapsed + cycleSeconds * stance * contactLead) / rate;
		const heading = body.angle + turn * lead;
		const desired = { x: body.x + dx * lead + Math.cos(heading) * forward - Math.sin(heading) * side * width, y: body.y + dy * lead + Math.sin(heading) * forward + Math.cos(heading) * side * width, angle: heading };
		// A quick recovery still needs time to pull back a cancelled stride.
		// Steer the landing on the same clock as that accelerated swing.
		const target = retargetLanding(swing.target, desired, stopping ? step : dt, progress);
		const blend = smooth(progress);
		const recoveryScale = swing.recoveryScale ?? 1;
		// Clear the tread before sweeping back. Keep the boot up through
		// recovery, then lower it onto the locked target with zero end velocity.
		const clearance = smooth(progress / .145) * smooth((1 - progress) / .23);
		const earlyLift = profile.earlyLift ?? .65;
		const swingArc = Math.sin(Math.PI * progress) * smooth(Math.min(progress, 1 - progress) / .05);
		const arc = earlyLift * clearance + (1 - earlyLift) * swingArc;
		const lift = 7 + (profile.swingLift - 7) * effort;
		// Extend the trailing leg just after release as the other reaches out.
		// Both offsets vanish at touchdown, so the landing plan stays planted.
		let rearStretch = 0, forwardStretch = 0;
		if (flightStretch > 0) {
			// Give the sole a head start before the ankle sweeps back.
			const sweep = progress - .02 * (1 - smooth((progress - .08) / .14));
			const push = flightStretch * launchWeight(swing.toeOff);
			if (paired) {
				const opposite = before.legs[index === 0 ? 1 : 0];
				const oppositePush = flightStretch * launchWeight(opposite.swing?.toeOff ?? opposite.toeOff);
				rearStretch = push * flightReach(sweep, flightMidpoint);
				forwardStretch = oppositePush * flightReach(1 - progress, flightMidpoint);
			} else {
				rearStretch = push * flightReach(sweep, .22, .58);
				forwardStretch = flightStretch * flightReach(1 - progress, profile.steadyPushOff ? .30 : .24, .71);
			}
		}
		rearStretch *= recoveryScale;
		forwardStretch *= recoveryScale;
		const reach = flightStride ? flightStride.forwardReach * forwardStretch - flightStride.rearReach * rearStretch : 0;
		const foot: Foot = {
			x: swing.from.x + (target.x - swing.from.x) * blend + cos * reach,
			y: swing.from.y + (target.y - swing.from.y) * blend + sin * reach,
			angle: swing.from.angle + angleDelta(swing.from.angle, target.angle) * blend,
			lift: progress === 1 ? 0 : swing.from.lift * (1 - blend) + arc * lift * recoveryScale + (flightStride?.forwardLift ?? 0) * forwardStretch,
		};
		if (progress === 1) landed = true;
		// Carry the planted heel rise into early flight, then release it as
		// the ankle folds through recovery. Touchdown remains close to level.
		const toeOff = (swing.toeOff ?? 0) * (1 - smooth(progress / 0.46));
		return { foot, leg: leg(progress === 1 ? undefined : { ...swing, elapsed, target }, toeOff, rearStretch) };
	};
	const left = advanceLeg(0); const right = advanceLeg(1);
	const impact = landed ? 1 : previous.motion.impact * Math.exp(-dt * 14);
	// Load the planted leg just after touchdown, then drive through the
	// stride. Heavy rigs spend nearly half a cycle on each foot. Waiting
	// until mid-stance to compress would put the crest at the next impact.
	const rise = Math.sin(Math.PI * (phase * 2 - Math.min(support, .26) + .04)) ** 2;
	const travel = profile.bodyLift * (.85 + .15 * effort);
	// A long flight needs extra height for the trailing hock to extend.
	// Keep the flatter, long-support strides centered lower.
	const lift = stopping ? 0 : (rise - .4) * travel + Math.max(0, .47 - support) * 6;
	// Center lateral weight over the supporting leg. Left support is
	// negative in the hull's transverse axis, just as it is in a walk.
	const roll = stopping ? 0 : -Math.cos((phase * 2 - support) * Math.PI) * profile.bodyRoll;
	const motion = {
		lift: previous.motion.lift + (lift - previous.motion.lift) * (1 - Math.exp(-dt * (stopping ? 16 : 32))),
		roll: previous.motion.roll + (roll - previous.motion.roll) * (1 - Math.exp(-dt * 30)),
		pitch: -Math.min(1, Math.max(-1, speed / profile.referenceSpeed)) * profile.bodyPitch, impact,
	};
	const gait: WalkerGait = { body, feet: [left.foot, right.foot], swing: undefined, nextFoot: phase < 0.5 ? 1 : 0, travelSpeed, motion };
	if (stopping && !left.leg.swing && !right.leg.swing) {
		// A recovery can finish out of phase. Pick up the trailing boot
		// before the other starts another step and strands it behind.
		const stanceWidth = (rig.footWidth ?? rig.hipWidth) * 2;
		const lead = (right.foot.x - left.foot.x + sin * stanceWidth) * dx + (right.foot.y - left.foot.y - cos * stanceWidth) * dy;
		return { ...gait, nextFoot: lead > 0 ? 0 : 1, walkPushOff: { toeOff: [left.leg.toeOff ?? 0, right.leg.toeOff ?? 0], landingOffset: restForward - forward } };
	}
	return { ...gait, running: { phase, swingRate: rate, legs: [left.leg, right.leg], stopping, ...(flightStride ? { flightStretch } : {}), ...(sideHandoff ? { sideHandoff: true } : {}) } };
};

export const authoredRunFootPitch = function (gait: AuthoredGait, index: 0 | 1, amplitude = 0.18): number {
	const swing = gait.running?.legs[index].swing;
	if (!swing) return 0;
	const phase = swing.elapsed / swing.duration * Math.PI;
	const roll = Math.sin(phase * 2);
	return -roll * Math.abs(roll) * amplitude * (swing.recoveryScale ?? 1);
};
