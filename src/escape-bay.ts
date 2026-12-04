import { keyLabel, padLabel, type Action } from './bindings';
import { createBorrowedRig, type EscapePrompts, type IntroFrame } from './intro';
import type { LegControls, TorsoAim } from './profile';
import { angleDelta, type CombatStateView, type Controls, type Point, type State } from './simulation';

const BAY_SIZE = { width: 1040, height: 840 };
const START = { x: 530, y: 450 };
const GATE = { x: 720, y: 26 };
export const BAY_GATE_WIDTH = 154;
export const BAY_START_PAD_SIZE = 144;
export const BAY_START_PAD_EDGE = BAY_START_PAD_SIZE / 2 - 10;
export const BAY_PARKING = [{ x: 371, y: 262 }, { x: 495, y: 269 }, { x: 397, y: 380 }] as const;

export const createEscapeBay = function (frame: IntroFrame): State {
	const state = createBorrowedRig(frame);
	const drop = { ...START };
	state.player = { ...state.player, ...drop, angle: -Math.PI * .75, turret: -Math.PI * .75 };
	state.mission = {
		contract: { id: 'intro-rig-bay', seed: state.seed, planetId: 'meridian', kind: 'clearance', employer: 'freeholds', opponent: 'combine', title: 'Rig Bay', briefing: 'Check the borrowed rig and get out.', reward: 0, favor: 0, hostility: 0, tier: 1, requiredReputation: 0 },
		map: {
			...BAY_SIZE, seed: state.seed, biome: 'badlands', drop, objective: { x: 421, y: 302 },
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

type TrialStage = 'arcade' | 'tank' | 'aim' | 'rotate';
type BayStage = TrialStage | 'legs-choice' | 'torso-choice' | 'fire' | 'nearest' | 'next' | 'hit' | 'exit';
type BayChoice = 'legs' | 'torso';
export type BayDevice = EscapePrompts['device'];
export interface BayStep {
	time: number;
	turret: number;
	shots: number;
	damage: number;
	drive: Pick<Controls, 'drive' | 'turn' | 'stop'>;
	aimX: number;
	manualAim: boolean;
	device: BayDevice;
}

const atExit = function (point: Point) {
	return point.y <= GATE.y + 50 && Math.abs(point.x - GATE.x) < BAY_GATE_WIDTH / 2 - 20;
};
const onStartPad = function (point: Point, start: Point) {
	return Math.abs(point.x - start.x) <= BAY_START_PAD_EDGE && Math.abs(point.y - start.y) <= BAY_START_PAD_EDGE;
};
const isTrial = function (stage: BayStage): stage is TrialStage {
	return stage === 'arcade' || stage === 'tank' || stage === 'aim' || stage === 'rotate';
};

const driveDirections = ['forward', 'back', 'left', 'right'] as const;
type TrialDirection = typeof driveDirections[number];
const aimDirections = ['left', 'right'] as const;
const directionsFor = function (stage: TrialStage, device: BayDevice): readonly TrialDirection[] {
	return stage === 'arcade' || stage === 'tank' ? driveDirections : device === 'gamepad' ? aimDirections : [];
};
const unavailable = function (stage: TrialStage, device: BayDevice) {
	return stage === 'tank' && device === 'touch' || stage === 'rotate' && device !== 'gamepad';
};
const HOLD_SECONDS = 1;
const DIRECTION_THRESHOLD = .55;
interface BayPractice {
	remaining: readonly TrialDirection[];
	ready: boolean;
	unavailable: boolean;
	canContinue: boolean;
}

export const createBayLesson = function () {
	let stage: BayStage = 'arcade';
	let finishedWith: BayDevice | undefined, previousDevice: BayDevice | undefined;
	let swing = 0, manualHold = 0, stopped = false;
	const held = { forward: 0, back: 0, left: 0, right: 0 };
	const completed = new Set<TrialDirection>();
	let nearestId: number | undefined;
	const interrupt = function () {
		for (const direction of driveDirections) held[direction] = 0;
		swing = 0; manualHold = 0;
	};
	const advance = function (next: BayStage) {
		stage = next; stopped = false; finishedWith = undefined;
		completed.clear(); interrupt();
	};
	const markPad = function (state: CombatStateView, lit: boolean) {
		if (!state.mission) return;
		if (lit) state.mission.bayReturnToPad = true;
		else delete state.mission.bayReturnToPad;
	};
	const practice = function (state: CombatStateView, device: BayDevice): BayPractice | undefined {
		if (!isTrial(stage)) return undefined;
		const notAvailable = finishedWith === undefined && unavailable(stage, device);
		const ready = finishedWith !== undefined || notAvailable;
		const start = state.mission?.map.drop ?? START;
		const player = state.player;
		const parked = onStartPad(player, start) && Math.abs(player.throttle) < .02 && Math.abs(player.speed) < 5;
		return {
			remaining: directionsFor(stage, device).filter(function (direction) { return !completed.has(direction); }),
			ready, unavailable: notAvailable,
			canContinue: ready && parked && (stage !== 'tank' || device === 'touch' || stopped),
		};
	};
	const countHold = function (direction: TrialDirection, pressed: boolean, dt: number) {
		if (completed.has(direction)) return;
		held[direction] = pressed ? held[direction] + dt : 0;
		if (held[direction] >= HOLD_SECONDS - 1e-9) completed.add(direction);
	};
	const openExit = function (state: CombatStateView) {
		markPad(state, false);
		if (state.mission) state.mission.bayExitOpen = true;
		advance('exit');
	};
	const canFire = function () { return stage === 'fire' || stage === 'hit' || stage === 'exit'; };
	return {
		get stage(): BayStage { return stage; },
		get choice(): BayChoice | undefined { return stage === 'legs-choice' ? 'legs' : stage === 'torso-choice' ? 'torso' : undefined; },
		get canFire() { return canFire(); },
		legs: function (saved: LegControls): LegControls {
			return stage === 'arcade' ? 'arcade' : stage === 'tank' ? 'tank' : saved;
		},
		torso: function (saved: TorsoAim): TorsoAim {
			return stage === 'aim' ? 'point' : stage === 'rotate' ? 'rotate' : saved;
		},
		choose: function () {
			if (stage === 'legs-choice') advance('aim');
			else if (stage === 'torso-choice') advance('fire');
		},
		practice,
		interrupt,
		continueTrial: function (state: CombatStateView, device: BayDevice): boolean {
			if (!practice(state, device)?.canContinue) return false;
			if (stage === 'arcade') advance(finishedWith === 'touch' || device === 'touch' ? 'aim' : 'tank');
			else if (stage === 'tank') advance(finishedWith ? 'legs-choice' : 'aim');
			else if (stage === 'aim') advance(finishedWith === 'gamepad' ? 'rotate' : 'fire');
			else if (stage === 'rotate') advance(finishedWith === 'gamepad' ? 'torso-choice' : 'fire');
			markPad(state, false);
			return true;
		},
		skip: openExit,
		target: function (action: 'nearest' | 'cycle', contact: number | undefined) {
			if (contact === undefined) return;
			if (stage === 'nearest' && action === 'nearest') { nearestId = contact; advance('next'); }
			else if (stage === 'next' && action === 'cycle' && contact !== nearestId) advance('hit');
		},
		finishStep: function (state: CombatStateView, step: BayStep): boolean {
			const { player } = state;
			const { device } = step;
			if (stage === 'exit') return atExit(player);
			if (isTrial(stage)) {
				if (device !== previousDevice) { interrupt(); previousDevice = device; }
				if (stage === 'tank' && device !== 'touch') stopped ||= step.drive.stop;
				const notAvailable = unavailable(stage, device);
				if (!finishedWith && !notAvailable) {
					const dt = state.time - step.time;
					if (stage === 'arcade' || stage === 'tank') {
						const { drive, turn, stop } = step.drive;
						countHold('forward', !stop && drive >= DIRECTION_THRESHOLD, dt);
						countHold('back', !stop && drive <= -DIRECTION_THRESHOLD, dt);
						countHold('left', !stop && turn <= -DIRECTION_THRESHOLD, dt);
						countHold('right', !stop && turn >= DIRECTION_THRESHOLD, dt);
						if (driveDirections.every(function (direction) { return completed.has(direction); })) finishedWith = device;
					} else if (device === 'gamepad') {
						countHold('left', step.aimX <= -DIRECTION_THRESHOLD, dt);
						countHold('right', step.aimX >= DIRECTION_THRESHOLD, dt);
						if (aimDirections.every(function (direction) { return completed.has(direction); })) finishedWith = device;
					} else if (step.manualAim) {
						const moved = Math.abs(angleDelta(step.turret, player.turret));
						swing += moved;
						manualHold = swing >= Math.PI / 9 && moved < .005 ? manualHold + dt : 0;
						if (manualHold >= HOLD_SECONDS - 1e-9) finishedWith = device;
					} else interrupt();
				}
				markPad(state, finishedWith !== undefined || notAvailable);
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

export const bayPrompt = function (stage: BayStage, prompts: EscapePrompts, practice: BayPractice | undefined) {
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
	const arrows = { forward: '↑', back: '↓', left: '←', right: '→' };
	const remaining = practice?.remaining ?? [];
	const movement = gamepad || touch ? `Hold the left stick ${remaining.map(function (direction) { return arrows[direction]; }).join(' / ')}`
		: `Hold ${remaining.map(function (direction) { return key(direction, `bind ${direction}`); }).join(' / ')}`;
	const aim = `Hold the right stick ${remaining.map(function (direction) { return arrows[direction]; }).join(' / ')} for 1 s each.`;
	const mounts = movementKeys('mount-0', 'mount-1');
	const fire = touch ? 'Hold FIRE. Tap mount chips to choose which weapons fire.' : gamepad ? `Hold ${button(prompts.controller['mount-0'])} or ${button(prompts.controller['mount-1'])} to fire a mount.`
		: mounts ? `Hold ${mounts}, or hold a weapon button.` : 'Hold a weapon button.';
	const closest = touch ? 'NEAREST' : gamepad ? button(prompts.controller['target-nearest']) : prompts.keyboard['target-nearest'].length ? `${key('target-nearest')} or CLOSEST` : 'CLOSEST';
	const next = touch ? 'NEXT' : gamepad ? button(prompts.controller['target-next']) : prompts.keyboard['target-next'].length ? `${key('target-next')} or NEXT` : 'NEXT';
	const stop = gamepad ? `Press ${button(prompts.controller.stop)} to bring the throttle to neutral.`
		: prompts.keyboard.stop.length ? `Press ${key('stop')} to bring the throttle to neutral.` : 'Bind Stop in Settings to bring the throttle to neutral.';
	const copy: Record<BayStage, readonly [string, string]> = {
		arcade: ['Arcade movement', `${movement} for 1 s each. Release to slow.`],
		tank: ['Tank movement', `${movement} for 1 s each. Forward/back sets throttle, left/right steers. Release to cruise.`],
		'legs-choice': ['Drive preference', 'Choose which movement style to keep.'],
		aim: [gamepad ? 'Point aim' : 'Aim the torso', gamepad ? `${aim} The torso points toward the stick.`
			: touch ? 'Tap the floor off to one side to turn the torso, then keep that aim for 1 s.' : 'Move the mouse to turn the torso, then keep aiming for 1 s.'],
		rotate: ['Rotate aim', `${aim} Release to hold the angle.`],
		'torso-choice': ['Torso preference', 'Choose which right-stick aim style to keep.'],
		fire: ['Fire a weapon', fire],
		nearest: ['Acquire a target', `The parked tanks are unmanned. Use ${closest} to track the closest one in view.`],
		next: ['Switch targets', `Use ${next} with two tanks in view to switch to a different one.`],
		hit: ['Hit a practice target', touch ? 'Tap a tank or use NEXT to track it, then hold FIRE.' : `${fire} Turn the legs toward the target if it is out of arc.`],
		exit: ['Bay door open', 'Walk through the green bay door when you’re ready.'],
	};
	const [title, detail] = copy[stage];
	const returnCue = practice?.unavailable ? `${stage === 'tank' ? 'Tank needs a keyboard or controller.' : 'Rotate needs a controller.'} ${practice.canContinue ? 'Continue to skip this trial.' : 'Park on the lit start pad to skip.'}`
		: practice?.canContinue ? 'Continue when you’re ready.'
			: stage === 'tank' && !touch ? `Return to the lit start pad. ${stop}`
				: 'Return to the lit start pad and stop when you’re ready.';
	return { title: `Rig Bay · ${title}`, detail: practice?.ready ? returnCue : detail };
};
