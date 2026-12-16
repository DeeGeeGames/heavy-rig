import { HEAT_LOCK, type ReactorState } from './combat-resources';
import { crewSkills, type EnemyCrew } from './enemy-aim';
import { getFrame, type FrameId } from './frames';
import type { CombatStateView, Point } from './simulation';
import { mixSeed, randomSource } from './universe';
import type { SpatialPoint } from './weapon-rig';

const profiles = {
	kestrel: { distance: 110, duration: .25, heat: 30 },
	warden: { distance: 80, duration: .30, heat: 35 },
	blackstep: { distance: 68, duration: .35, heat: 50 },
} as const;
type Profile = typeof profiles[keyof typeof profiles];
const frameBoost = function (frame: FrameId) {
	const chassis = getFrame(frame).chassisId;
	if (chassis === 'kestrel' || chassis === 'warden' || chassis === 'blackstep') return profiles[chassis];
	return undefined;
};
export const boostProfile = function (state: CombatStateView, frame: FrameId) {
	const contract = state.mission?.contract;
	return contract?.duel && contract.id === 'situation-sim' ? frameBoost(frame) : undefined;
};
export const duelBoost = function (state: CombatStateView) {
	return state.player.dashTrial ? frameBoost(state.frame) : boostProfile(state, state.frame);
};

export const preparation = { cannon: .4, ppc: .6, rocket: .48 } as const;
export interface Charge {
	started: number;
	release: number;
	kind: keyof typeof preparation;
	slot: number;
	aim?: SpatialPoint;
	direction?: SpatialPoint;
}
export interface DuelPilot {
	boostReadyAt?: number;
	boostUntil?: number;
	boostMotion?: Point & { duration: number };
	charges?: Charge[];
	windup?: Charge;
	reactionAt?: number;
	burstStarted?: number;
	lastRoundAt?: number;
}

export const showCharge = function (pilot: DuelPilot, charges: Charge[]) {
	if (!charges.length) {
		delete pilot.charges;
		delete pilot.windup;
		return;
	}
	pilot.charges = charges;
	pilot.windup = charges.reduce(function (a, b) { return a.release <= b.release ? a : b; });
};

export const dashProgress = function (pilot: DuelPilot, time: number) {
	if (!pilot.boostMotion || pilot.boostUntil === undefined) return;
	if (time + 1e-9 >= pilot.boostUntil) return 1;
	return 1 - (pilot.boostUntil - time) / pilot.boostMotion.duration;
};

export const boosting = function (pilot: DuelPilot, time: number) { return (pilot.boostUntil ?? 0) > time + 1e-9; };

// Integrate a half-sine velocity curve so fractional last ticks travel the
// same distance. The launch vector stays fixed throughout the burst.
export const boostStep = function (pilot: DuelPilot, body: ReactorState, profile: Profile, direction: Point | undefined, weight: number, time: number, dt: number) {
	if (direction && !body.overheated && time + 1e-9 >= (pilot.boostReadyAt ?? 0)) {
		const { x: dx, y: dy } = direction;
		const movement = Math.hypot(dx, dy);
		if (movement <= 1e-9) return;
		const scale = profile.distance * weight / movement;
		pilot.boostMotion = { x: dx * scale, y: dy * scale, duration: profile.duration };
		pilot.boostUntil = time - dt + profile.duration;
		pilot.boostReadyAt = pilot.boostUntil + 1;
		body.heat = Math.min(HEAT_LOCK, body.heat + profile.heat);
		body.overheated = body.heat >= HEAT_LOCK;
	}
	const motion = pilot.boostMotion;
	if (!motion || pilot.boostUntil === undefined) return;
	if (time - dt >= pilot.boostUntil - 1e-9) {
		delete pilot.boostMotion;
		return;
	}
	const remaining = Math.max(0, pilot.boostUntil - time);
	const scale = Math.PI / motion.duration;
	const fraction = (Math.cos(remaining * scale) - Math.cos(Math.min(motion.duration, remaining + dt) * scale)) / 2;
	return { x: motion.x * fraction, y: motion.y * fraction };
};

// Roll once per visible preparation or sustained burst, never per frame.
export const rivalResponse = function (pilot: DuelPilot, crew: EnemyCrew, player: DuelPilot, roundInterval: number | undefined, time: number) {
	const cue = player.windup;
	// Firing is a one-tick pulse. Allow for the fixed-step rounding between rounds.
	if (roundInterval !== undefined) {
		if (pilot.lastRoundAt === undefined || time - pilot.lastRoundAt > roundInterval * 1.5) pilot.burstStarted = time;
		pilot.lastRoundAt = time;
	}
	const skill = crewSkills[crew.rank];
	const started = cue?.started ?? (roundInterval !== undefined ? pilot.burstStarted : undefined);
	if (started === undefined) return;
	if (pilot.reactionAt === started || time < started + (cue ? preparation[cue.kind] - skill.dodgeLead : skill.burstReaction)) return;
	pilot.reactionAt = started;
	const random = randomSource(mixSeed(crew.seed, Math.round(started * 60)));
	return random() <= skill.dodgeChance;
};

export const chargeProgress = function (charge: Charge, time: number) {
	return Math.min(1, Math.max(0, (time - charge.started) / (charge.release - charge.started)));
};
