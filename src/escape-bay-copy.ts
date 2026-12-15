import { combatKeyLabel, keyboardFireHint, padLabel, type Action, type ControllerBindings } from './bindings';
import { HEAT_LOCK, HEAT_RECOVERY } from './combat-resources';
import { BAY_FIRE_SECONDS, BAY_HOLD_SECONDS, BAY_SPRINT_SECONDS, type BayBriefingStage, type BayPractice, type BayStage, type TrialDirection } from './escape-bay';
import type { EscapePrompts } from './intro';
import type { Settings } from './profile';

type BayPrompts = EscapePrompts & Pick<Settings, 'keyboardSprintMode' | 'controllerSprintMode'>;
interface BayReadout {
	overheated: boolean;
	coolantCharges: number;
	sprinting: boolean;
	sprintArmed: boolean;
	overheatSeen: boolean;
	tanksRemaining: number;
	touchMountReady: boolean;
}

const controlLabels = function (prompts: BayPrompts) {
	const touch = prompts.device === 'touch';
	const gamepad = prompts.device === 'gamepad';
	const button = function (action: keyof ControllerBindings) {
		return (prompts.buttonLabel ?? padLabel)(prompts.controller[action]);
	};
	const key = function (action: Action, unbound = 'unbound') {
		const binding = prompts.keyboard[action][0];
		return binding ? combatKeyLabel(binding) : unbound;
	};
	const keys = function (...actions: Action[]) {
		return actions.map(function (action) { return key(action); }).join(' / ');
	};
	const fire = touch ? 'FIRE' : gamepad ? `${button('mount-0')} or ${button('mount-1')}` : keyboardFireHint(prompts.keyboard);
	const closest = 'NEAREST';
	const next = 'NEXT';
	const stop = touch ? 'STOP' : gamepad ? button('stop') : key('stop');
	const holdSprint = !touch && (gamepad ? prompts.controllerSprintMode : prompts.keyboardSprintMode) === 'hold';
	const sprintButton = prompts.controller.sprint;
	const stickClick = sprintButton === 10 ? ' (left-stick click)' : sprintButton === 11 ? ' (right-stick click)' : '';
	const sprint = touch ? 'SPRINT' : gamepad ? button('sprint') + stickClick : key('sprint', '');
	const startSprint = !sprint ? 'Bind Sprint in Settings to continue.'
		: holdSprint ? `Hold ${sprint} while driving.` : `${touch ? 'Tap' : 'Press'} ${sprint}, then drive.`;
	const ventKey = key('coolant', '');
	const vent = touch ? 'VENT' : gamepad ? button('coolant') : ventKey ? `${ventKey} or VENT` : 'VENT';
	const useVent = touch ? 'Tap VENT' : gamepad ? `Press ${vent}` : ventKey ? `Press ${ventKey} or click VENT` : 'Click VENT';
	return { touch, gamepad, fire, closest, next, stop, key, keys, sprint, holdSprint, startSprint, vent, useVent };
};

const directionName: Record<TrialDirection, string> = { forward: 'up', back: 'down', left: 'left', right: 'right' };
const driveEffect: Record<'arcade' | 'tank', Record<TrialDirection, string>> = {
	arcade: { forward: 'walk up', back: 'walk down', left: 'walk left', right: 'walk right' },
	tank: { forward: 'increase throttle', back: 'decrease throttle', left: 'steer the legs left', right: 'steer the legs right' },
};

export const bayPrompt = function (stage: BayStage, prompts: BayPrompts, practice: BayPractice | undefined, readout: BayReadout) {
	const { touch, gamepad, fire, closest, next, stop, key, sprint, startSprint, useVent } = controlLabels(prompts);
	const direction = practice?.direction;
	const hold = function (stick: 'left' | 'right') {
		if (!direction) return '';
		const action = direction.action;
		if (!touch && !gamepad && !prompts.keyboard[action].length) return `Bind ${action} in Settings to continue.`;
		const control = touch || gamepad ? `the ${stick} stick ${directionName[action]}` : key(action);
		const effect = stage === 'arcade' || stage === 'tank' ? driveEffect[stage][action] : stage === 'aim' ? `point the torso ${directionName[action]}` : `rotate the torso ${directionName[action]}`;
		return `Hold ${control} for at least ${BAY_HOLD_SECONDS} second to ${effect}.`;
	};
	const fireStart = touch && !readout.touchMountReady ? 'Tap a ready mount chip, then hold FIRE' : `Hold ${fire}`;
	const fireCue = `${fireStart} for at least ${BAY_FIRE_SECONDS} seconds.`;
	const stopCue = stop === 'unbound' ? 'Bind Stop in Settings to bring the throttle to neutral.' : `Press ${stop} to bring the throttle to neutral.`;
	const sprintGoal = readout.overheatSeen ? `Sprint for ${BAY_SPRINT_SECONDS} seconds.` : `Keep sprinting to ${HEAT_LOCK}% heat.`;
	const sprintCue = readout.overheated ? `Cool to ${HEAT_RECOVERY}% heat before trying to sprint.`
		: readout.sprinting ? `${sprintGoal} Weapons offline.`
			: readout.sprintArmed ? `Drive to sprint. ${sprintGoal}`
				: sprint ? `${startSprint} ${sprintGoal}` : startSprint;
	const ventCue = `${useVent} to cool faster, or wait for ${HEAT_RECOVERY}% heat.`;
	const recoverCue = `${readout.coolantCharges === 0 ? 'No coolant left. ' : ''}Cool to ${HEAT_RECOVERY}% heat to restore speed, sprint and weapons.`;
	const tanksLeft = `${readout.tanksRemaining} ${readout.tanksRemaining === 1 ? 'tank' : 'tanks'} left.`;
	const touchDestroyCue = readout.touchMountReady ? 'Tap a tank or use NEXT to track it, then hold FIRE.'
		: 'Arm a ready mount, then track a tank and hold FIRE.';
	const destroyCue = touch ? touchDestroyCue
		: `Aim at a tank and hold ${fire}.`;
	const tankTip = !touch && prompts.legControls === 'tank' ? ' Steer the legs if the target is out of arc.' : '';
	const copy: Record<BayStage, readonly [string, string]> = {
		arcade: ['Arcade movement', hold('left')],
		tank: ['Tank movement', hold('left')],
		'legs-choice': ['Drive preference', 'Choose which movement style to keep.'],
		aim: [gamepad ? 'Point aim' : 'Aim the torso', gamepad ? hold('right')
			: `${touch ? 'Tap the floor off to one side' : 'Aim off to one side with the mouse'} and hold that aim for ${BAY_HOLD_SECONDS} second.`],
		rotate: ['Rotate aim', hold('right')],
		'torso-choice': ['Torso preference', 'Choose which right-stick aim style to keep.'],
		fire: ['Fire a weapon', fireCue],
		nearest: ['Acquire a target', gamepad ? 'Use the right stick to aim the torso at an unmanned tank.' : prompts.device === 'keyboard' ? 'Move the mouse reticle over an unmanned tank.'
			: `The parked tanks are unmanned. Use ${closest} to track the closest one in view.`],
		next: ['Switch targets', gamepad ? 'Aim the torso at a different tank with the right stick.' : prompts.device === 'keyboard' ? 'Move the reticle to a different tank.'
			: `Use ${next} with two tanks in view to switch to a different one.`],
		destroy: ['Destroy the practice tanks', `${tanksLeft} ${destroyCue}${tankTip}`],
		sprint: [readout.overheatSeen ? 'Sprint practice' : 'Sprint to lockout', sprintCue],
		overheat: ['Reactor lockout', recoverCue],
		coolant: ['Vent coolant', ventCue],
		recover: ['Reactor cooling', recoverCue],
		exit: ['Bay door open', 'Walk through the green bay door when you’re ready.'],
	};
	const [title, detail] = copy[stage];
	const returnCue = practice?.unavailable ? `${stage === 'tank' ? 'Tank needs a keyboard or controller.' : 'Rotate needs a controller.'} ${practice.canContinue ? 'Continue to skip this trial.' : 'Park on the lit start pad to skip.'}`
		: practice?.canContinue ? 'Continue when you’re ready.'
			: stage === 'tank' && !touch ? `Return to the lit start pad. ${stopCue}`
				: 'Return to the lit start pad and stop when you’re ready.';
	return {
		title: `Rig Bay · ${title}${direction ? ` · ${direction.number}/${direction.total}` : ''}`,
		detail: practice?.ready ? returnCue : detail,
	};
};

export const isBayBriefingStage = function (stage: BayStage | undefined): stage is BayBriefingStage {
	return stage === 'arcade' || stage === 'tank' || stage === 'aim' || stage === 'rotate' || stage === 'fire' || stage === 'sprint' || stage === 'overheat';
};

export const BAY_BRIEFING_LINES = {
	arcade: [
		'Borrowed rig, borrowed time.',
		"Let's see if I can quickly remember how this goes.",
	],
	tank: [
		'Ok, starting to remember how this goes.',
		'Now, let me see if I can remember which setup feels more "right"...',
	],
	aim: [
		'Ok, now I remember how to drive this this bad boy.',
		"Let's see if I can keep the sights steady.",
	],
	rotate: [
		"That's one way to move the sights.",
		'What if I turn them a little at a time?',
	],
	fire: [
		"Sights are tracking. Let's see if the guns still work.",
		"A burst to start. Then I'll take out those tanks.",
	],
	sprint: [
		"If they spot me outside, I'll need to move fast.",
		"Let's see how fast I can get these legs moving.",
	],
} as const satisfies Record<Exclude<BayBriefingStage, 'overheat'>, readonly string[]>;

interface ControlRow {
	action: string;
	input: string;
	detail: string;
}
interface BriefingCopy {
	title: string;
	controls: readonly ControlRow[];
	note: string;
}

const torsoMovement = function (stage: 'aim' | 'rotate', prompts: EscapePrompts): ControlRow {
	const arcade = prompts.device === 'touch' || prompts.legControls === 'arcade';
	const detail = !arcade ? 'You steer the legs separately from the sights.'
		: prompts.device === 'keyboard' ? 'In free aim, your legs turn toward the cursor too, even when stopped. The movement keys still let you strafe or backpedal.'
			: stage === 'rotate' ? 'The left stick chooses travel direction and turns the legs.'
				: 'The legs turn or backpedal as needed to keep the aim in the firing arc.';
	return { action: 'Movement', input: arcade ? 'Arcade Movement' : 'Tank Movement', detail };
};

export const bayBriefingCopy = function (stage: BayBriefingStage, prompts: BayPrompts, overheatSeen: boolean): BriefingCopy {
	const { touch, gamepad, fire, closest, next, stop, keys, sprint, holdSprint, vent, useVent } = controlLabels(prompts);
	switch (stage) {
		case 'arcade': return {
			title: 'Arcade Movement',
			controls: [{ action: 'Walk', input: touch || gamepad ? 'Left stick' : keys('forward', 'back', 'left', 'right'), detail: 'Walk in that screen direction. Release to slow.' }],
			note: 'The highlighted bar at the top shows your current objective. It changes after each check.',
		};
		case 'tank': return {
			title: 'Tank Movement',
			controls: touch ? [] : [
				{ action: 'Throttle', input: gamepad ? 'Left stick up/down' : keys('forward', 'back'), detail: 'Raise or lower throttle. Release to cruise.' },
				{ action: 'Steer', input: gamepad ? 'Left stick left/right' : keys('left', 'right'), detail: 'Turn the legs without changing throttle.' },
				{ action: 'Stop', input: stop, detail: 'Bring the throttle to neutral.' },
			],
			note: touch ? 'Tank drive needs a keyboard or controller. You can skip this trial from the start pad.' : 'Follow each prompt, then park on the start pad to choose a drive mode.',
		};
		case 'aim': return {
			title: gamepad ? 'Point Aim' : 'Torso Aim',
			controls: [
				{ action: 'Aim torso', input: gamepad ? 'Right stick' : touch ? 'Tap the floor' : 'Mouse', detail: gamepad ? 'Point the stick where you want to aim. Release to hold your heading.' : touch ? 'Set a direction for the torso to hold.' : 'Point where you want the torso to aim.' },
				torsoMovement(stage, prompts),
			],
			note: 'Follow the objective bar. Continue from the lit start pad when you’re ready.',
		};
		case 'rotate': return {
			title: 'Rotate Aim',
			controls: gamepad ? [
				{ action: 'Turn torso', input: 'Right stick left/right', detail: 'Hold to rotate. Release to hold the heading within the firing arc.' },
				torsoMovement(stage, prompts),
			] : [],
			note: gamepad ? 'Follow each prompt, then park on the start pad to choose an aim mode.' : 'Rotate aim needs a controller. You can skip this trial from the start pad.',
		};
		case 'fire': return {
			title: 'Weapons and targeting',
			controls: [
				{ action: 'Fire', input: fire, detail: touch ? 'Your mounts start armed. Hold FIRE. Tap a mount chip to toggle it.' : 'Hold to fire the corresponding mount.' },
				...(gamepad ? [
					{ action: 'Aim', input: 'Right stick', detail: 'Aim the torso at one tank, then another. Look for the reticle around each tank.' },
				] : prompts.device === 'keyboard' ? [
					{ action: 'Aim', input: 'Mouse', detail: 'Keep the reticle on a tank. Move it to another tank to switch targets.' },
				] : [
					{ action: 'Closest', input: closest, detail: 'Acquire the nearest target in view.' },
					{ action: 'Next', input: next, detail: 'Switch to another target in view.' },
				]),
			],
			note: `Hold one trigger for ${BAY_FIRE_SECONDS} seconds to bring out the unmanned tanks, then destroy them all. If all weapons run dry, the bay reloads them.`,
		};
		case 'sprint': return {
			title: 'Sprint',
			controls: [{ action: 'Sprint', input: sprint ? `${sprint} (${holdSprint ? 'hold' : 'toggle'})` : 'Unbound', detail: sprint ? 'Drive to sprint. You move faster and build heat, but cannot fire while sprinting.' : 'Bind Sprint in Settings or switch to a controller or touch.' }],
			note: overheatSeen ? `Try a ${BAY_SPRINT_SECONDS}-second sprint before leaving the bay.` : 'Watch the heat gauge. Sprint until the reactor overheats.',
		};
		case 'overheat': return {
			title: 'Reactor lockout',
			controls: [
				{ action: 'Lockout', input: `${HEAT_LOCK}% heat`, detail: 'Top speed is halved. Sprint and weapons are disabled.' },
				{ action: 'Vent', input: vent, detail: `${useVent} after resuming to spend one coolant charge and shed heat quickly.` },
				{ action: 'Recover', input: `${HEAT_RECOVERY}% heat`, detail: 'Full speed, sprint and weapons return. You can also let the reactor cool on its own.' },
			],
			note: 'Sprinting and firing build heat in the same reactor.',
		};
	}
};
