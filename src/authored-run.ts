import { angleDelta } from './simulation';
import { advanceGaitHeading, type Foot, type LegRig, type WalkerGait } from './gait';

export const RUN_ENTER_SPEED = 50;
export const RUN_EXIT_SPEED = 42;
export interface AuthoredRunProfile {
	readonly cycleSeconds: number;
	readonly stanceFraction: number;
	readonly referenceSpeed: number;
	readonly enterSpeed: number;
	readonly exitSpeed: number;
	readonly swingLift: number;
	readonly bodyLift: number;
	readonly bodyRoll: number;
	readonly bodyPitch: number;
	readonly footPitch: number;
	readonly landingLead?: number;
	readonly toeOffPitch?: number;
	readonly pushOffRise?: number;
	readonly steadyPushOff?: boolean;
	/** Pairs the leading recovery with the opposite toe-off, reaching full extension at this forward ground speed. */
	readonly fullPushOffSpeed?: number;
	readonly flightStride?: { readonly rearReach: number; readonly rearSweep: number; readonly forwardReach: number; readonly forwardLift: number };
}
export const WARDEN_RUN_PROFILE: AuthoredRunProfile = {
	cycleSeconds: 0.94, stanceFraction: 0.32, referenceSpeed: 90,
	enterSpeed: RUN_ENTER_SPEED, exitSpeed: RUN_EXIT_SPEED,
	swingLift: 8, bodyLift: 1.2, bodyRoll: 0.035, bodyPitch: 0.06, footPitch: 0.18,
};
export const KESTREL_RUN_PROFILE: AuthoredRunProfile = {
	cycleSeconds: 1.05, stanceFraction: 0.26, referenceSpeed: 85, enterSpeed: 40, exitSpeed: 32,
	swingLift: 11, bodyLift: 4.4, bodyRoll: 0.025, bodyPitch: 0.052, footPitch: 0.22,
};
export const runSwingRate = function (speed: number, stopping: boolean, profile: AuthoredRunProfile): number {
	return stopping ? 1.6 : Math.max(1, speed / profile.referenceSpeed);
};

interface Landing { readonly x: number; readonly y: number; readonly angle: number }
interface RunSwing { readonly from: Foot; readonly elapsed: number; readonly duration: number; readonly target?: Landing; readonly toeOff?: number }
interface RunLeg { readonly swing: RunSwing | undefined; readonly swingPhase: boolean; readonly toeOff?: number; readonly rearStretch?: number; readonly sideRecovery?: true }
interface RunState { readonly phase: number; readonly swingRate: number; readonly legs: readonly [RunLeg, RunLeg]; readonly stopping: boolean; readonly flightStretch?: number; readonly sideHandoff?: true }
export interface AuthoredGait extends WalkerGait {
	readonly running?: RunState;
	readonly sideStepping?: boolean;
	readonly walkPushOff?: { readonly toeOff: readonly [number, number]; readonly landingOffset: number };
}

const smooth = function (value: number) { const t = Math.max(0, Math.min(1, value)); return t * t * (3 - 2 * t); };
const flightReach = function (progress: number, peak: number) {
	return smooth(progress / peak) * (1 - smooth((progress - peak) / (0.5 - peak)));
};
const phaseOf = function (phase: number, index: 0 | 1) { return (phase + index * 0.5) % 1; };
const beginRun = function (gait: AuthoredGait, speed: number, rig: LegRig, profile: AuthoredRunProfile): RunState {
	const { cycleSeconds, stanceFraction } = profile;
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
		return { ...roll, swingPhase: swinging, swing: swinging ? { ...roll, from: gait.feet[index], elapsed: 0, duration: (1 - local) * cycleSeconds } : undefined };
	};
	return { phase, swingRate: rate, legs: [leg(0), leg(1)], stopping: false };
};

// Each leg has a shorter stance than half a cycle. Their swings overlap, giving
// two genuine flight intervals while stance contacts remain fixed in the world.
export const advanceAuthoredRun = function (previous: AuthoredGait, actual: WalkerGait['body'], dt: number, rig: LegRig, profile: AuthoredRunProfile = WARDEN_RUN_PROFILE, grade = 0, sideStepping = false): AuthoredGait {
	const { cycleSeconds, stanceFraction } = profile;
	if (dt <= 0) return previous;
	const body = { ...actual, angle: advanceGaitHeading(previous.body.angle, actual.angle, dt) };
	const dx = (body.x - previous.body.x) / dt; const dy = (body.y - previous.body.y) / dt;
	const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
	const speed = dx * cos + dy * sin;
	const before = previous.running ?? beginRun(previous, speed, rig, profile);
	const sideHandoff = sideStepping || before.sideHandoff === true;
	const stopping = sideHandoff || speed < profile.exitSpeed || before.stopping && speed < profile.enterSpeed;
	const stance = stopping ? 0.6 : stanceFraction;
	// Finish the airborne step promptly under braking instead of leaving its
	// supporting partner stretched ahead of a reversing hull.
	// Cover higher ground speeds with cadence after extending the stride, so
	// planted contacts remain inside the measured legs' reach at 180 m/s.
	// Do not yank a fully stretched heavy foot forward on the first brake
	// tick. Restore the quicker landing rate as the extra reach fades.
	const rate = sideHandoff ? 2.6 : runSwingRate(speed, stopping, profile) - (stopping && profile.steadyPushOff ? 0.6 * (before.flightStretch ?? 0) : 0);
	const phase = (before.phase + dt * rate / cycleSeconds) % 1;
	const turn = angleDelta(previous.body.angle, body.angle) / dt;
	const flightStride = profile.flightStride;
	// Blend back toward the shorter stride during sharp steering, braking,
	// or when a long recovery swing would bring the guard into an uphill bank.
	const turning = Math.abs(turn) / (profile.steadyPushOff ? 0.8 : 1);
	const gradeBlend = profile.steadyPushOff ? (grade - 0.20) / 0.22 : (grade - 0.30) / 0.20;
	const speedStretch = profile.fullPushOffSpeed ? Math.min(1, Math.max(0, speed / profile.fullPushOffSpeed))
		: smooth((speed - profile.enterSpeed) / Math.max(1, profile.referenceSpeed - profile.enterSpeed));
	const straight = (1 - smooth(turning)) * (1 - smooth(gradeBlend));
	const desiredStretch = flightStride && !stopping ? speedStretch * straight : 0;
	const previousStretch = before.flightStretch ?? (profile.fullPushOffSpeed ? desiredStretch : 0);
	const stretch = flightStride ? previousStretch + (desiredStretch - previousStretch) * (1 - Math.exp(-dt * 12)) : 0;
	const flightStretch = profile.steadyPushOff && stretch < 1e-4 ? 0 : stretch;
	const paired = (profile.fullPushOffSpeed ?? 0) > 0 && stanceFraction < 0.5;
	const launchWeight = function (toeOff: number | undefined) {
		return profile.toeOffPitch ? smooth((toeOff ?? 0) / (profile.toeOffPitch * 0.85)) : 0;
	};
	// The heavier rigs also restore their regular contact placement and
	// heel action as the longer stride fades out.
	const pushOffScale = profile.steadyPushOff ? flightStretch : 1;
	// At the middle of a flight interval both feet are equally far in time
	// from toe-off and touchdown. Mirror their extension about this pose.
	const flightMidpoint = paired ? (0.5 - stanceFraction) / (2 * (1 - stanceFraction)) : 0;
	const fullLead = profile.landingLead ?? 0.5;
	// Grow from the walking touchdown lead into the full-speed split. Use the
	// neutral ankle placement again on banks and turns where the stride shortens.
	const landingLead = paired ? .4 + (fullLead - .4) * speedStretch : fullLead;
	const contactScale = paired ? straight : pushOffScale;
	const contactLead = sideHandoff ? .15 : profile.steadyPushOff ? .5 + (landingLead - .5) * contactScale : landingLead;
	const restForward = rig.footForward ?? rig.hipForward + 5;
	const forward = paired ? restForward + (rig.hipForward - restForward) * straight : restForward;
	const settling = profile.steadyPushOff && stopping && before.legs.every(function (leg) { return !leg.swing; });
	let landed = false;
	const advanceLeg = function (index: 0 | 1): { foot: Foot; leg: RunLeg } {
		const old = before.legs[index]; const local = phaseOf(phase, index); const swingPhase = local >= stance;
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
			let duration = (1 - local) * cycleSeconds;
			if (paired) {
				// The toe left the ground partway through this tick. Count just
				// the airborne fraction so both feet share the same flight timing.
				step = Math.min(step, (local - stance) * cycleSeconds);
				duration += step;
			}
			swing = { from: previous.feet[index], elapsed: 0, duration, toeOff: old.toeOff ?? 0 };
		}
		const leg = function (next: RunSwing | undefined, desiredToeOff: number, rearStretch = 0): RunLeg {
			const recovered = recovery || old.sideRecovery ? { sideRecovery: true as const } : {};
			if (profile.toeOffPitch === undefined) return { swing: next, swingPhase, ...recovered };
			const current = old.toeOff ?? 0;
			// Keep the ankle continuous if the run begins partway through stance
			// or the hull brakes suddenly on a raised heel.
			const change = (stopping ? 0 : desiredToeOff) - current;
			return { swing: next, swingPhase, toeOff: current + Math.max(-dt * 8, Math.min(dt * 8, change)), ...(flightStride ? { rearStretch } : {}), ...recovered };
		};
		if (!swing) {
			const toeOff = swingPhase ? 0 : (profile.toeOffPitch ?? 0) * pushOffScale * smooth((local / stance - 0.3) / 0.7);
			return { foot: previous.feet[index], leg: leg(undefined, toeOff) };
		}
		const elapsed = Math.min(swing.duration, swing.elapsed + step); const progress = elapsed / swing.duration;
		const lead = (swing.duration - elapsed + cycleSeconds * stance * contactLead) / rate;
		const heading = body.angle + turn * lead;
		const desired = { x: body.x + dx * lead + Math.cos(heading) * forward - Math.sin(heading) * side * width, y: body.y + dy * lead + Math.sin(heading) * forward + Math.cos(heading) * side * width, angle: heading };
		const prior = swing.target ?? desired;
		// A blocked hull can lose its forward velocity in one tick. Retarget the
		// airborne foot gradually instead of snapping its whole remaining trajectory.
		const correction = Math.hypot(desired.x - prior.x, desired.y - prior.y);
		const response = Math.min(1, dt * 10, dt * 180 / Math.max(correction, 1e-8));
		const target = { x: prior.x + (desired.x - prior.x) * response, y: prior.y + (desired.y - prior.y) * response, angle: prior.angle + angleDelta(prior.angle, desired.angle) * response };
		const blend = smooth(progress);
		// Give the rolling toe a quicker release as it leaves the ground.
		const liftEase = profile.toeOffPitch === undefined ? 0.12
			: profile.steadyPushOff ? 0.12 - 0.045 * pushOffScale : 0.075;
		const arc = Math.sin(Math.PI * progress) * smooth(Math.min(progress, 1 - progress) / liftEase);
		// Extend the trailing leg just after release as the other reaches out.
		// Both offsets vanish at touchdown, so the landing plan stays planted.
		let rearStretch = 0, forwardStretch = 0;
		if (flightStretch > 0) {
			const push = flightStretch * launchWeight(swing.toeOff);
			if (paired) {
				const opposite = before.legs[index === 0 ? 1 : 0];
				const oppositePush = flightStretch * launchWeight(opposite.swing?.toeOff ?? opposite.toeOff);
				rearStretch = push * flightReach(progress, flightMidpoint);
				forwardStretch = oppositePush * flightReach(1 - progress, flightMidpoint);
			} else {
				rearStretch = push * smooth(progress / 0.17) * (1 - smooth((progress - 0.20) / 0.26));
				forwardStretch = flightStretch * (profile.steadyPushOff
					? smooth((progress - 0.28) / 0.40) * (1 - smooth((progress - 0.71) / 0.29))
					: smooth((progress - 0.43) / 0.31) * (1 - smooth((progress - 0.77) / 0.23)));
			}
		}
		const reach = flightStride ? flightStride.forwardReach * forwardStretch - flightStride.rearReach * rearStretch : 0;
		const foot: Foot = {
			x: swing.from.x + (target.x - swing.from.x) * blend + cos * reach,
			y: swing.from.y + (target.y - swing.from.y) * blend + sin * reach,
			angle: swing.from.angle + angleDelta(swing.from.angle, target.angle) * blend,
			lift: progress === 1 ? 0 : swing.from.lift * (1 - blend) + arc * profile.swingLift + (flightStride?.forwardLift ?? 0) * forwardStretch,
		};
		if (progress === 1) landed = true;
		// Carry the planted heel rise into early flight, then release it as
		// the ankle folds through recovery. Touchdown remains close to level.
		const toeOff = (swing.toeOff ?? 0) * (1 - smooth(progress / 0.46));
		return { foot, leg: leg(progress === 1 ? undefined : { ...swing, elapsed, target }, toeOff, rearStretch) };
	};
	const left = advanceLeg(0); const right = advanceLeg(1);
	const impact = landed ? 1 : previous.motion.impact * Math.exp(-dt * 14);
	const halfPhase = phase * 2 % 1; const flight = (halfPhase - stanceFraction * 2) / (1 - stanceFraction * 2);
	const flightWeight = !stopping && flight > 0 ? Math.sin(Math.PI * flight) ** 2 : 0;
	const heelRise = Math.max(left.leg.toeOff ?? 0, right.leg.toeOff ?? 0);
	// Unload the rear leg as it pushes. Blend into the existing flight lift
	// so the hull rises earlier without stacking a second bounce on top.
	const pushRise = profile.toeOffPitch ? (profile.pushOffRise ?? 0) * heelRise / profile.toeOffPitch : 0;
	const lift = (1 - flightWeight) * pushRise + flightWeight * profile.bodyLift;
	const motion = { lift: (lift - impact * 0.8) / 0.3, roll: Math.sin(phase * Math.PI * 2) * profile.bodyRoll, pitch: -Math.min(1, Math.max(-1, speed / profile.referenceSpeed)) * profile.bodyPitch, impact };
	const gait: WalkerGait = { body, feet: [left.foot, right.foot], swing: undefined, nextFoot: phase < 0.5 ? 1 : 0, travelSpeed: Math.hypot(dx, dy), motion };
	if (stopping && !left.leg.swing && !right.leg.swing && left.foot.lift === 0 && right.foot.lift === 0 && (!profile.steadyPushOff || heelRise === 0)) return gait;
	return { ...gait, running: { phase, swingRate: rate, legs: [left.leg, right.leg], stopping, ...(flightStride ? { flightStretch } : {}), ...(sideHandoff ? { sideHandoff: true } : {}) } };
};

export const authoredRunFootPitch = function (gait: AuthoredGait, index: 0 | 1, amplitude = 0.18): number {
	const swing = gait.running?.legs[index].swing;
	return swing ? -Math.sin(swing.elapsed / swing.duration * Math.PI * 2) * amplitude : 0;
};
