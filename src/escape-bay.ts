import { keyLabel, padLabel, type Action } from './bindings';
import { createBorrowedRig, type EscapePrompts, type IntroFrame } from './intro';
import type { LegControls, TorsoAim } from './profile';
import { angleDelta, distance, type CombatStateView, type Controls, type State } from './simulation';

const BAY_SIZE = { width: 760, height: 630 };
const GATE = { x: 556, y: 26 };
export const BAY_GATE_WIDTH = 154;
export const BAY_PARKING = [{ x: 285, y: 232 }, { x: 409, y: 239 }, { x: 311, y: 350 }] as const;

export const createEscapeBay = function (frame: IntroFrame): State {
	const state = createBorrowedRig(frame);
	const drop = { x: 444, y: 420 };
	state.player = { ...state.player, ...drop, angle: -Math.PI * .75, turret: -Math.PI * .75 };
	state.mission = {
		contract: { id: 'intro-rig-bay', seed: state.seed, planetId: 'meridian', kind: 'clearance', employer: 'freeholds', opponent: 'combine', title: 'Rig Bay', briefing: 'Check the borrowed rig and get out.', reward: 0, favor: 0, hostility: 0, tier: 1, requiredReputation: 0 },
		map: {
			...BAY_SIZE, seed: state.seed, biome: 'badlands', drop, objective: { x: 335, y: 272 },
			extraction: { x: GATE.x, y: GATE.y + 20 }, sites: [], landmarks: [],
			rigBay: { kind: 'interior', gate: GATE, heading: Math.PI / 2 },
		},
		// The bay has no campaign outcomes. Crossing its exit is a chapter change.
		stage: 'active', structure: undefined, targetId: undefined, progress: 0, required: Infinity, extractTime: 0,
	};
	return state;
};

const placeVehicles = function (state: CombatStateView) {
	state.enemies = BAY_PARKING.map(function (point) {
		return {
			...point, id: state.nextId++, kind: 'tank', heavy: true, stationary: true, unmanned: true,
			angle: Math.PI / 2, hullAngle: Math.PI / 2, hp: 180, maxHp: 180, cooldown: Infinity, loadout: [],
		};
	});
};

type BayStage = 'arcade' | 'tank' | 'stop' | 'legs-choice' | 'aim' | 'rotate' | 'torso-choice' | 'fire' | 'nearest' | 'next' | 'hit' | 'exit';
type BayChoice = 'legs' | 'torso';
export type BayDevice = EscapePrompts['device'];
export interface BayStep {
	before: Readonly<Pick<CombatStateView['player'], 'x' | 'y' | 'angle' | 'turret'>>;
	shots: number;
	damage: number;
	stop: boolean;
	manualAim: boolean;
	device: BayDevice;
}

const atExit = function (point: Readonly<Pick<CombatStateView['player'], 'x' | 'y'>>) {
	return point.y <= GATE.y + 50 && Math.abs(point.x - GATE.x) < BAY_GATE_WIDTH / 2 - 20;
};

export const createBayLesson = function () {
	let stage: BayStage = 'arcade';
	let travel = 0, swing = 0, stopped = false;
	let nearestId: number | undefined;
	const advance = function (next: BayStage) {
		stage = next; travel = 0; swing = 0; stopped = false;
	};
	const openExit = function (state: CombatStateView) {
		if (state.mission) state.mission.bayExitOpen = true;
		advance('exit');
	};
	const canFire = function () { return stage === 'fire' || stage === 'hit' || stage === 'exit'; };
	return {
		get stage(): BayStage { return stage; },
		get choice(): BayChoice | undefined { return stage === 'legs-choice' ? 'legs' : stage === 'torso-choice' ? 'torso' : undefined; },
		get canFire() { return canFire(); },
		legs: function (saved: LegControls): LegControls {
			return stage === 'arcade' ? 'arcade' : stage === 'tank' || stage === 'stop' ? 'tank' : saved;
		},
		torso: function (saved: TorsoAim): TorsoAim {
			return stage === 'aim' ? 'point' : stage === 'rotate' ? 'rotate' : saved;
		},
		choose: function () {
			if (stage === 'legs-choice') advance('aim');
			else if (stage === 'torso-choice') advance('fire');
		},
		skip: openExit,
		target: function (action: 'nearest' | 'cycle', contact: number | undefined) {
			if (contact === undefined) return;
			if (stage === 'nearest' && action === 'nearest') { nearestId = contact; advance('next'); }
			else if (stage === 'next' && action === 'cycle' && contact !== nearestId) advance('hit');
		},
		finishStep: function (state: CombatStateView, step: BayStep): boolean {
			const { player } = state;
			const { before, device } = step;
			if (stage === 'exit') return atExit(player);
			if (stage === 'arcade') {
				travel += distance(before, player);
				if (travel >= 42) advance(device === 'touch' ? 'aim' : 'tank');
			} else if (stage === 'tank') {
				if (device === 'touch') advance('aim');
				else {
					travel += distance(before, player);
					swing += Math.abs(angleDelta(before.angle, player.angle));
					if (travel >= 42 && swing >= Math.PI / 6) advance('stop');
				}
			} else if (stage === 'stop') {
				stopped ||= step.stop;
				if (device === 'touch') advance('aim');
				else if (stopped && player.throttle === 0 && Math.abs(player.speed) < 8) advance('legs-choice');
			} else if (stage === 'aim' || stage === 'rotate') {
				if (stage === 'rotate' && device !== 'gamepad') advance('aim');
				else {
					if (step.manualAim) swing += Math.abs(angleDelta(before.turret, player.turret));
					if (swing >= Math.PI / 9) advance(stage === 'rotate' ? 'torso-choice' : device === 'gamepad' ? 'rotate' : 'fire');
				}
			} else if (stage === 'fire' && (state.stats.shotsFired > step.shots || state.beam)) {
				placeVehicles(state); advance('nearest');
			} else if (stage === 'hit' && state.stats.damageDealt > step.damage) openExit(state);
			return false;
		},
		prepare: function (input: Controls): Controls {
			return { ...input, sprint: false, fire: canFire() ? input.fire : [false, false, false, false] };
		},
	};
};

export const bayPrompt = function (stage: BayStage, prompts: EscapePrompts) {
	const touch = prompts.device === 'touch';
	const gamepad = prompts.device === 'gamepad';
	const button = prompts.buttonLabel ?? padLabel;
	const key = function (action: Action, unbound = 'bind this action in Settings') {
		const keys = prompts.keyboard[action];
		return keys[0] ? keyLabel(keys[0]) : unbound;
	};
	const movementKeys = function (...actions: Action[]) {
		return actions.flatMap(function (action) { const binding = prompts.keyboard[action][0]; return binding ? [keyLabel(binding)] : []; }).join(' / ');
	};
	const directions = movementKeys('forward', 'left', 'back', 'right');
	const movement = gamepad || touch ? 'Point the left stick' : directions ? `Use ${directions}` : 'Bind movement keys in Settings, then use them';
	const throttle = movementKeys('forward', 'back');
	const steer = movementKeys('left', 'right');
	const mounts = movementKeys('mount-0', 'mount-1');
	const fire = touch ? 'Hold FIRE. Tap mount chips to choose which weapons fire.' : gamepad ? `Hold ${button(prompts.controller['mount-0'])} or ${button(prompts.controller['mount-1'])} to fire a mount.`
		: mounts ? `Hold ${mounts}, or hold a weapon button.` : 'Hold a weapon button.';
	const closest = touch ? 'NEAREST' : gamepad ? button(prompts.controller['target-nearest']) : prompts.keyboard['target-nearest'].length ? `${key('target-nearest')} or CLOSEST` : 'CLOSEST';
	const next = touch ? 'NEXT' : gamepad ? button(prompts.controller['target-next']) : prompts.keyboard['target-next'].length ? `${key('target-next')} or NEXT` : 'NEXT';
	const stop = gamepad ? `Press ${button(prompts.controller.stop)} to bring the throttle to neutral.`
		: prompts.keyboard.stop.length ? `Press ${key('stop')} to bring the throttle to neutral.` : 'Bind Stop in Settings to bring the throttle to neutral.';
	const copy: Record<BayStage, readonly [string, string]> = {
		arcade: ['Arcade movement', `${movement} to walk in any direction. Release to slow.`],
		tank: ['Tank movement', gamepad ? 'Left stick up/down sets throttle. Left/right steers. Release to cruise. Try moving and turning.'
			: throttle && steer ? `${throttle} set throttle. ${steer} steer. Release to cruise. Try moving and turning.` : 'Bind throttle and steering keys in Settings, then try moving and turning.'],
		stop: ['Stop the rig', stop],
		'legs-choice': ['Drive preference', 'Choose which movement style to keep.'],
		aim: [gamepad ? 'Point aim' : 'Aim the torso', gamepad ? 'Point the right stick in the direction you want to aim.'
			: touch ? 'Tap the floor to point your torso there. Tap somewhere else to change heading.' : 'Move the mouse to turn your torso without steering the legs.'],
		rotate: ['Rotate aim', 'Hold the right stick left or right to turn your torso. Release to hold that angle.'],
		'torso-choice': ['Torso preference', 'Choose which right-stick aim style to keep.'],
		fire: ['Fire a weapon', fire],
		nearest: ['Acquire a target', `The parked tanks are unmanned. Use ${closest} to track the closest one in view.`],
		next: ['Switch targets', `Use ${next} with two tanks in view to switch to a different one.`],
		hit: ['Hit a practice target', touch ? 'Tap a tank or use NEXT to track it, then hold FIRE.' : `${fire} Turn the legs toward the target if it is out of arc.`],
		exit: ['Bay door open', 'Walk through the green bay door when you’re ready.'],
	};
	const [title, detail] = copy[stage];
	return { title: `Rig Bay · ${title}`, detail };
};
