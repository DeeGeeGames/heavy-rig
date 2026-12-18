import { enemySpotted } from './battlefield-intel';
import { getFrame, type FrameId } from './frames';
import { mechScale, type Foot, type Gaits, type WalkerGait } from './gait';
import { isEnemyMech, type CombatStateView, type Point, type Unit } from './simulation';

export interface Footfall {
	foot: Foot;
	side: -1 | 1;
	size: number;
	impact: number;
}

// Sample every fixed step. A short stance can start and finish between draws.
// Keep only the last pose of each live rig, including its authored run cycle.
export const createFootfallSampler = function (emit: (state: CombatStateView, landing: Footfall) => void) {
	let previous = new WeakMap<Point, WalkerGait>();
	let owner: CombatStateView | undefined;
	let time = 0;
	return function (state: CombatStateView, gaits: Gaits, reset: boolean) {
		if (reset || state !== owner || state.time < time) previous = new WeakMap();
		owner = state; time = state.time;
		const sample = function (rig: Point & { hp: number }, gait: WalkerGait | undefined, frame: FrameId | undefined, enemy?: Unit) {
			if (!gait || rig.hp <= 0) return false;
			const prior = previous.get(rig);
			previous.set(rig, gait);
			if (!prior) return false;
			let landed = false;
			for (const index of [0, 1] as const) {
				const foot = gait.feet[index];
				if (prior.feet[index].lift <= 0 || foot.lift !== 0) continue;
				if (enemy && !enemySpotted(state, enemy)) return false;
				const size = frame ? getFrame(frame).size : enemy ? mechScale(enemy.kind) : 1;
				if (Math.hypot(gait.body.x - prior.body.x, gait.body.y - prior.body.y) > 80 * size) return false;
				landed = true;
				const impact = prior.dashing ? 1 : gait.motion.impact;
				// A rig at rest can make a final tiny stance correction. Keep
				// the existing audio timing and still show slow walking steps.
				if (impact < .08 && (gait.travelSpeed ?? 0) <= .1) continue;
				emit(state, { foot, side: index === 0 ? -1 : 1, size, impact });
			}
			return landed;
		};
		const playerLanded = sample(state.player, state.authoredPose?.gait ?? gaits.player, state.frame);
		for (const mate of state.squadmates) sample(mate, mate.authoredPose?.gait ?? gaits.squadmates.get(mate.pilotId), mate.frameId);
		for (const enemy of state.enemies) {
			if (!isEnemyMech(enemy) || enemy.brood || enemy.entry) continue;
			sample(enemy, enemy.catalog?.authoredPose?.gait ?? gaits.enemies.get(enemy.id), enemy.catalog?.frameId, enemy);
		}
		// A two-foot landing still has just one player audio cue.
		return playerLanded;
	};
};
