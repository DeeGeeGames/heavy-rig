import { keyLabel, padLabel, type Action, type ControllerBindings } from './bindings';
import { BAY_HOLD_SECONDS, type BayBriefingStage, type BayPractice, type BayStage, type TrialDirection } from './escape-bay';
import type { EscapePrompts } from './intro';

const controlLabels = function (prompts: EscapePrompts) {
	const touch = prompts.device === 'touch';
	const gamepad = prompts.device === 'gamepad';
	const button = function (action: keyof ControllerBindings) {
		return (prompts.buttonLabel ?? padLabel)(prompts.controller[action]);
	};
	const key = function (action: Action, unbound = 'unbound') {
		const binding = prompts.keyboard[action][0];
		return binding ? keyLabel(binding) : unbound;
	};
	const keys = function (...actions: Action[]) {
		return actions.map(function (action) { return key(action); }).join(' / ');
	};
	const mountKeys = [key('mount-0', ''), key('mount-1', '')].filter(Boolean).join(' or ');
	const fire = touch ? 'FIRE' : gamepad ? `${button('mount-0')} or ${button('mount-1')}` : mountKeys ? `${mountKeys} or a weapon button` : 'a weapon button';
	const closest = touch ? 'NEAREST' : gamepad ? button('target-nearest') : prompts.keyboard['target-nearest'].length ? `${key('target-nearest')} or CLOSEST` : 'CLOSEST';
	const next = touch ? 'NEXT' : gamepad ? button('target-next') : prompts.keyboard['target-next'].length ? `${key('target-next')} or NEXT` : 'NEXT';
	const stop = touch ? 'STOP' : gamepad ? button('stop') : key('stop');
	return { touch, gamepad, fire, closest, next, stop, key, keys };
};

const directionName: Record<TrialDirection, string> = { forward: 'up', back: 'down', left: 'left', right: 'right' };
const driveEffect: Record<'arcade' | 'tank', Record<TrialDirection, string>> = {
	arcade: { forward: 'walk up', back: 'walk down', left: 'walk left', right: 'walk right' },
	tank: { forward: 'increase throttle', back: 'decrease throttle', left: 'steer the legs left', right: 'steer the legs right' },
};

export const bayPrompt = function (stage: BayStage, prompts: EscapePrompts, practice: BayPractice | undefined) {
	const { touch, gamepad, fire, closest, next, stop, key } = controlLabels(prompts);
	const direction = practice?.direction;
	const hold = function (stick: 'left' | 'right') {
		if (!direction) return '';
		const action = direction.action;
		if (!touch && !gamepad && !prompts.keyboard[action].length) return `Bind ${action} in Settings to continue.`;
		const control = touch || gamepad ? `the ${stick} stick ${directionName[action]}` : key(action);
		const effect = stage === 'arcade' || stage === 'tank' ? driveEffect[stage][action] : stage === 'aim' ? `point the torso ${directionName[action]}` : `rotate the torso ${directionName[action]}`;
		return `Hold ${control} for at least ${BAY_HOLD_SECONDS} second to ${effect}.`;
	};
	const fireCue = touch ? 'Hold FIRE. Tap mount chips to choose which weapons fire.' : `Hold ${fire} to fire a mount.`;
	const stopCue = stop === 'unbound' ? 'Bind Stop in Settings to bring the throttle to neutral.' : `Press ${stop} to bring the throttle to neutral.`;
	const copy: Record<BayStage, readonly [string, string]> = {
		arcade: ['Arcade movement', hold('left')],
		tank: ['Tank movement', hold('left')],
		'legs-choice': ['Drive preference', 'Choose which movement style to keep.'],
		aim: [gamepad ? 'Point aim' : 'Aim the torso', gamepad ? hold('right')
			: touch ? 'Tap the floor off to one side to turn the torso, then keep that aim for 1 second.' : 'Move the mouse to turn the torso, then keep aiming for 1 second.'],
		rotate: ['Rotate aim', hold('right')],
		'torso-choice': ['Torso preference', 'Choose which right-stick aim style to keep.'],
		fire: ['Fire a weapon', fireCue],
		nearest: ['Acquire a target', `The parked tanks are unmanned. Use ${closest} to track the closest one in view.`],
		next: ['Switch targets', `Use ${next} with two tanks in view to switch to a different one.`],
		hit: ['Hit a practice target', touch ? 'Tap a tank or use NEXT to track it, then hold FIRE.' : `${fireCue} Turn the legs toward the target if it is out of arc.`],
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

export interface BayBriefing {
	readonly stage: BayBriefingStage;
	page: 'dialogue' | 'controls';
}
export const createBayBriefing = function (stage: BayStage | undefined): BayBriefing | undefined {
	return stage === 'arcade' || stage === 'tank' || stage === 'aim' || stage === 'rotate' || stage === 'fire'
		? { stage, page: 'dialogue' } : undefined;
};

interface ControlRow {
	action: string;
	input: string;
	detail: string;
}
interface BriefingCopy {
	title: string;
	dialogue: readonly [string, string, string];
	controls: readonly ControlRow[];
	note: string;
}
export const bayBriefingCopy = function (stage: BayBriefingStage, prompts: EscapePrompts): BriefingCopy {
	const { touch, gamepad, fire, closest, next, stop, keys } = controlLabels(prompts);
	switch (stage) {
		case 'arcade': return {
			title: 'Arcade drive',
			dialogue: [
				'Borrowed rig, borrowed time. Let’s see if the legs are awake.',
				'Arcade drive online.',
				'Right. Walk first. Make an entrance later.',
			],
			controls: [{ action: 'Walk', input: touch ? 'Left stick' : gamepad ? 'Left stick or D-pad' : keys('forward', 'back', 'left', 'right'), detail: 'Choose a direction. Release to slow.' }],
			note: 'The highlighted bar at the top shows your current objective. It changes after each check.',
		};
		case 'tank': return {
			title: 'Tank drive',
			dialogue: [
				'That felt good. What’s on the other drive channel?',
				'Tank drive. Throttle holds its last setting.',
				'So letting go isn’t stopping. Good to know before I meet a wall.',
			],
			controls: touch ? [] : [
				{ action: 'Throttle', input: gamepad ? 'Left stick up/down or D-pad' : keys('forward', 'back'), detail: 'Raise or lower throttle. Release to cruise.' },
				{ action: 'Steer', input: gamepad ? 'Left stick left/right or D-pad' : keys('left', 'right'), detail: 'Turn the legs without changing throttle.' },
				{ action: 'Stop', input: stop, detail: 'Bring the throttle to neutral.' },
			],
			note: touch ? 'Tank drive needs a keyboard or controller. You can skip this trial from the start pad.' : 'Follow each prompt, then park on the start pad to choose a drive mode.',
		};
		case 'aim': return {
			title: gamepad ? 'Point aim' : 'Torso aim',
			dialogue: [
				'The legs work. Can I look somewhere else while they’re doing their thing?',
				'Torso traverse is independent of the legs.',
				'Good. I’d rather see the trouble coming.',
			],
			controls: [{ action: 'Aim torso', input: gamepad ? 'Right stick' : touch ? 'Tap the floor' : 'Mouse', detail: gamepad ? 'Point the stick where you want to aim.' : touch ? 'Set a direction for the torso to hold.' : 'Point where you want the torso to aim.' }],
			note: 'Follow the objective bar. When the start pad lights up, Continue from the pad whenever you’re ready.',
		};
		case 'rotate': return {
			title: 'Rotate aim',
			dialogue: [
				'Pointing feels good. What about the old twist control?',
				'Rotate mode. Release the stick to hold the angle.',
				'There it is. That feels familiar.',
			],
			controls: [{ action: 'Turn torso', input: 'Right stick left/right', detail: 'Hold to rotate. Release to hold the angle.' }],
			note: gamepad ? 'Follow each prompt, then park on the start pad to choose an aim mode.' : 'Rotate aim needs a controller. You can skip this trial from the start pad.',
		};
		case 'fire': return {
			title: 'Weapons and targeting',
			dialogue: [
				'Legs and torso check out. What about the guns?',
				'Try a test shot. I’ll bring the unmanned vehicles up on the scope.',
				'A little target practice. Let’s keep it short.',
			],
			controls: [
				{ action: 'Fire', input: fire, detail: touch ? 'Use the mount chips to choose which weapons fire, then hold FIRE.' : 'Hold to fire the corresponding mount.' },
				{ action: 'Closest', input: closest, detail: 'Acquire the nearest target in view.' },
				{ action: 'Next', input: next, detail: 'Switch to another target in view.' },
			],
			note: 'Put a hit on one of the unmanned tanks to open the bay door.',
		};
	}
};
