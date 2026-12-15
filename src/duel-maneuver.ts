import { HEAT_LOCK, type ReactorState } from './combat-resources';
import type { EnemyCrew } from './enemy-aim';
import { getFrame, type FrameId } from './frames';
import type { CombatStateView, Point } from './simulation';
import { mixSeed, randomSource } from './universe';
import type { SpatialPoint } from './weapon-rig';

const profiles = {
	kestrel: { distance: 55, duration: .25, heat: 30 },
	warden: { distance: 40, duration: .30, heat: 35 },
	blackstep: { distance: 34, duration: .35, heat: 50 },
} as const;
type Profile = typeof profiles[keyof typeof profiles];
export const boostProfile = function (state: CombatStateView, frame: FrameId) {
	const contract = state.mission?.contract;
	if (!contract?.duel || contract.id !== 'situation-sim') return;
	const chassis = getFrame(frame).chassisId;
	if (chassis === 'kestrel' || chassis === 'warden' || chassis === 'blackstep') return profiles[chassis];
	return undefined;
};
export const duelBoost = function (state: CombatStateView) { return boostProfile(state, state.frame); };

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

export const boosting = function (pilot: DuelPilot, time: number) { return (pilot.boostUntil ?? 0) > time + 1e-9; };

// Integrate a half-sine velocity curve so fractional last ticks travel the
// same distance. Capture the lateral axis once, independent of steering.
export const boostStep = function (pilot: DuelPilot, body: ReactorState & { turret: number }, profile: Profile, direction: -1 | 1 | undefined, weight: number, time: number, dt: number) {
	if (direction && !body.overheated && time + 1e-9 >= (pilot.boostReadyAt ?? 0)) {
		const travel = profile.distance * direction * weight;
		pilot.boostMotion = { x: -Math.sin(body.turret) * travel, y: Math.cos(body.turret) * travel, duration: profile.duration };
		pilot.boostUntil = time - dt + profile.duration;
		pilot.boostReadyAt = pilot.boostUntil + 1;
		body.heat = Math.min(HEAT_LOCK, body.heat + profile.heat);
		body.overheated = body.heat >= HEAT_LOCK;
	}
	const motion = pilot.boostMotion;
	if (!motion || pilot.boostUntil === undefined) return;
	const remaining = Math.max(0, pilot.boostUntil - time);
	const scale = Math.PI / motion.duration;
	const fraction = (Math.cos(remaining * scale) - Math.cos(Math.min(motion.duration, remaining + dt) * scale)) / 2;
	if (remaining < 1e-9) delete pilot.boostMotion;
	return { x: motion.x * fraction, y: motion.y * fraction };
};

// Roll once per visible preparation or sustained burst, never per frame.
export const rivalResponse = function (pilot: DuelPilot, crew: EnemyCrew, player: DuelPilot, sustained: boolean, time: number) {
	const cue = player.windup;
	if (!cue && !sustained) return;
	const skill = crew.rank === 'veteran' ? .8 : crew.rank === 'regular' ? .55 : .35;
	const started = cue?.started ?? Math.floor(time / 3) * 3;
	if (pilot.reactionAt === started || time < started + (cue ? preparation[cue.kind] - .1 - skill * .08 : .55)) return;
	pilot.reactionAt = started;
	const random = randomSource(mixSeed(crew.seed, Math.round(started * 60)));
	if (random() > skill) return;
	return random() < .5 ? -1 : 1;
};

export const chargeProgress = function (charge: Charge, time: number) {
	return Math.min(1, Math.max(0, (time - charge.started) / (charge.release - charge.started)));
};
