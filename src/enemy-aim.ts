import { missionTierPressure } from './reputation';
import type { CombatStateView, Point } from './simulation';
import { mixSeed, randomSource } from './universe';
import type { SpatialPoint } from './weapon-rig';

// Reaction gates the trigger. Lag is the time a pilot trails steady movement,
// and recovery governs how quickly the initial angular error settles.
// Times are seconds, angles are radians. Impact sensitivity is per point
// of lost integrity. A shorter flank sweep leaves a more direct approach.
export const crewSkills = {
	recruit: {
		reaction: 2, lag: .64, recovery: 3, error: .3, impactSensitivity: .16,
		reconsider: 1, flankSweep: .7, fireTolerance: .52, armSeconds: 5, resumeFire: .75,
		dodgeChance: .25, dodgeLead: .05, burstReaction: .85,
	},
	regular: {
		reaction: 1, lag: .23, recovery: 2, error: .156, impactSensitivity: .07,
		reconsider: .5, flankSweep: .9, fireTolerance: .42, armSeconds: 4, resumeFire: .35,
		dodgeChance: .55, dodgeLead: .144, burstReaction: .65,
	},
	veteran: {
		reaction: .4, lag: .09, recovery: 1.3, error: .104, impactSensitivity: .02,
		reconsider: .35, flankSweep: 1, fireTolerance: .36, armSeconds: 3, resumeFire: .1,
		dodgeChance: .8, dodgeLead: .164, burstReaction: .55,
	},
} as const;
export type EnemyRank = keyof typeof crewSkills;
export interface EnemyCrew {
	readonly rank: EnemyRank;
	readonly seed: number;
}

// Early, middle and late bands span tiers 1–3, 4–6 and 7–10.
const crewRank = function (pressure: number, duel: boolean, commander: boolean, seed: number): EnemyRank {
	if (duel) return pressure < 1.5 ? 'recruit' : pressure < 3.25 ? 'regular' : 'veteran';
	if (commander) return pressure < 2 ? 'regular' : 'veteran';
	const roll = randomSource(mixSeed(seed, 0x43524557))();
	if (pressure < 1.5) return roll < .75 ? 'recruit' : 'regular';
	if (pressure < 3.25) return roll < .2 ? 'recruit' : roll < .85 ? 'regular' : 'veteran';
	return roll < .5 ? 'regular' : 'veteran';
};

export const contractCrew = function (contract: NonNullable<CombatStateView['mission']>['contract'], rosterIndex: number, commander = false): EnemyCrew {
	const seed = mixSeed(contract.seed, rosterIndex + 1);
	return { rank: crewRank(missionTierPressure(contract), Boolean(contract.duel), commander, seed), seed };
};

export const assignCrew = function (state: Pick<CombatStateView, 'seed' | 'wave' | 'mission'>, rosterIndex: number, commander = false): EnemyCrew {
	const contract = state.mission?.contract;
	if (contract) return contractCrew(contract, rosterIndex, commander);
	// Strike markers share the entity ID counter with enemies. Only the planned
	// roster and wave should determine who arrives, even if arrivals reorder.
	const waveSeed = state.wave === 1 ? state.seed : mixSeed(state.seed, state.wave);
	const seed = mixSeed(waveSeed, rosterIndex + 1);
	return { rank: crewRank(state.wave - 1, false, commander, seed), seed };
};

// Vehicle crews retain their own acquisition and tracking behavior.
const vehicleAim = {
	recruit: { reaction: 1, lag: .32, recovery: 1.5, error: .15 },
	regular: { reaction: .5, lag: .115, recovery: 1, error: .078 },
	veteran: { reaction: .2, lag: .045, recovery: .65, error: .052 },
} as const;

export const aimSkill = function (crew: EnemyCrew, rig: boolean) {
	return rig ? crewSkills[crew.rank] : vehicleAim[crew.rank];
};

export interface EnemyTrack {
	readonly targetId: number;
	readonly observed: SpatialPoint;
	readonly estimate: Point;
	readonly vx: number;
	readonly vy: number;
	readonly uncertainty: number;
	readonly visibleFor: number;
	readonly lostFor: number;
	readonly offset: number;
	readonly drift: number;
}

// Hold a correction across successive rounds, then ease into the next one.
// Independent samples keep the amount of lag unrelated to left/right drift.
const correction = function (seed: number, seconds: number) {
	const phase = seconds / .7;
	const index = Math.floor(phase);
	const from = randomSource(mixSeed(seed, index));
	const to = randomSource(mixSeed(seed, index + 1));
	const t = Math.min(1, (phase - index) * 3);
	const blend = t * t * (3 - 2 * t);
	const sample = function () { return from() * (1 - blend) + to() * blend; };
	return { lag: sample() ** 2, drift: sample() * 2 - 1 };
};

export const observeTarget = function (crew: EnemyCrew, previous: EnemyTrack | undefined, targetId: number, sight: SpatialPoint | undefined, dt: number, skill: ReturnType<typeof aimSkill> = crewSkills[crew.rank]): EnemyTrack | undefined {
	const same = previous?.targetId === targetId ? previous : undefined;
	if (dt <= 0) return same;
	if (!sight) {
		if (!same || same.lostFor + dt >= 1.25 - 1e-9) return undefined;
		return { ...same, visibleFor: 0, lostFor: same.lostFor + dt };
	}
	// Reacquiring a contact never interprets its movement behind cover as a
	// one-tick dash. Work in world space so the shooter's own turns don't count.
	const prior = same?.lostFor === 0 ? same : undefined;
	const visibleFor = (prior?.visibleFor ?? 0) + dt;
	const vx = prior ? (sight.x - prior.observed.x) / dt : 0;
	const vy = prior ? (sight.y - prior.observed.y) / dt : 0;
	const change = prior ? Math.hypot(vx - prior.vx, vy - prior.vy) : 0;
	// Smooth turns are readable. Braking and reversals disrupt a settled aim.
	const shock = Math.max(0, change - 45 * dt) / 120;
	const uncertainty = Math.min(1, (prior?.uncertainty ?? 1) * Math.exp(-dt / skill.recovery) + shock);
	const noise = correction(mixSeed(crew.seed, targetId), visibleFor);
	const lag = skill.lag * noise.lag;
	const weight = lag / (lag + dt);
	const estimate = prior ? {
		x: sight.x + (prior.estimate.x - sight.x) * weight,
		y: sight.y + (prior.estimate.y - sight.y) * weight,
	} : sight;
	const offset = skill.error * uncertainty * noise.drift;
	return { targetId, observed: sight, estimate, vx, vy, uncertainty, visibleFor, lostFor: 0, offset, drift: noise.drift };
};

// Early pilots still wander across the target after their torso aim settles.
// Reuse the pilot's smooth correction and trail only motion across the sight.
const ARC_DRIFT_METRES = 36;
const ARC_LAG_SECONDS = .25;
export const earlyLaserAim = function (track: EnemyTrack, turret: number, target: SpatialPoint): SpatialPoint {
	const rightX = -Math.sin(turret), rightY = Math.cos(turret);
	const lateralSpeed = track.vx * rightX + track.vy * rightY;
	const offset = track.drift * ARC_DRIFT_METRES - lateralSpeed * ARC_LAG_SECONDS;
	return { x: target.x + rightX * offset, y: target.y + rightY * offset, elevation: target.elevation };
};
