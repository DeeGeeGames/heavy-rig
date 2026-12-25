import { combatKeyLabel, keyboardFireHint, padLabel, type Action, type ControllerBindings } from './bindings';
import { HEAT_LOCK, HEAT_RECOVERY } from './combat-resources';
import { BAY_FIRE_SECONDS, BAY_HOLD_SECONDS, BAY_SPRINT_SECONDS, type BayBriefingStage, type BayMode, type BayPractice, type BayStage, type TestCannon, type TrialDirection } from './escape-bay';
import type { EscapePrompts } from './intro';
import type { Settings } from './profile';

type BayPrompts = EscapePrompts & Pick<Settings, 'keyboardSprintMode' | 'controllerSprintMode'>;
interface BayReadout {
	overheated: boolean;
	sprinting: boolean;
	sprintArmed: boolean;
	overheatSeen: boolean;
	tanksRemaining: number;
	touchMountReady: boolean;
	testedCannons?: readonly TestCannon[];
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
	const cannon = function (side: TestCannon) {
		const action = side === 'left' ? 'mount-0' : 'mount-1';
		if (touch) return side === 'left' ? 'G1' : 'G2';
		return gamepad ? button(action) : key(action);
	};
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
	return { touch, gamepad, fire, cannon, closest, next, stop, key, keys, sprint, holdSprint, startSprint, vent, useVent };
};

const directionName: Record<TrialDirection, string> = { forward: 'up', back: 'down', left: 'left', right: 'right' };
const driveEffect: Record<'arcade' | 'tank', Record<TrialDirection, string>> = {
	arcade: { forward: 'walk up', back: 'walk down', left: 'walk left', right: 'walk right' },
	tank: { forward: 'increase throttle', back: 'decrease throttle', left: 'steer the legs left', right: 'steer the legs right' },
};

export const bayPrompt = function (stage: BayStage, prompts: BayPrompts, practice: BayPractice | undefined, readout: BayReadout, mode: BayMode = 'training') {
	const { touch, gamepad, fire, cannon, closest, next, stop, key, sprint, startSprint } = controlLabels(prompts);
	const acceptance = mode === 'acceptance';
	const direction = practice?.direction;
	const hold = function (stick: 'left' | 'right') {
		if (!direction) return '';
		const action = direction.action;
		if (!touch && !gamepad && !prompts.keyboard[action].length) return `Bind ${action} in Settings to continue.`;
		const control = touch || gamepad ? `the ${stick} stick ${directionName[action]}` : key(action);
		const effect = stage === 'arcade' || stage === 'tank' ? driveEffect[stage][action] : stage === 'aim' ? `point the torso ${directionName[action]}` : `rotate the torso ${directionName[action]}`;
		return `Hold ${control} for at least ${BAY_HOLD_SECONDS} second to ${effect}.`;
	};
	const fireStart = touch && !readout.touchMountReady ? 'Tap a ready group chip, then hold FIRE' : `Hold ${fire}`;
	const fireCue = `${fireStart} for at least ${BAY_FIRE_SECONDS} seconds.`;
	const stopCue = stop === 'unbound' ? 'Bind Stop in Settings to bring the throttle to neutral.' : `Press ${stop} to bring the throttle to neutral.`;
	const sprintGoal = acceptance || readout.overheatSeen ? `Sprint for ${BAY_SPRINT_SECONDS} seconds.` : `Keep sprinting to ${HEAT_LOCK}% heat.`;
	const sprintCue = readout.overheated ? `Cool to ${HEAT_RECOVERY}% heat before trying to sprint.`
		: readout.sprinting ? `${sprintGoal} Weapons offline.`
			: readout.sprintArmed ? `Drive to sprint. ${sprintGoal}`
				: sprint ? `${startSprint} ${sprintGoal}` : startSprint;
	const recoverCue = acceptance ? `Release fire. Restart at ${HEAT_RECOVERY}% heat. Let the sights settle before firing again.`
		: `Wait for automatic restart at ${HEAT_RECOVERY}% heat. ${prompts.coolantCharges ? 'Vent before shutdown next time.' : 'Use short bursts to stay cool.'}`;
	const tanksLeft = `${readout.tanksRemaining} ${readout.tanksRemaining === 1 ? 'tank' : 'tanks'} left.`;
	const turnCue = prompts.legControls === 'arcade' && (!gamepad || prompts.torsoAim === 'point')
		? 'Stop moving to face the tank while aiming.' : 'Turn your legs if the tank is out of arc.';
	const destroyCue = touch
		? readout.touchMountReady ? 'Tap a tank or NEXT. Stop to face it, then hold FIRE.' : 'Arm a group, tap NEXT, then hold FIRE.'
		: `Aim at a tank and hold ${fire}. ${turnCue}`;
	const pending = (['left', 'right'] as const).filter(function (side) { return !readout.testedCannons?.includes(side); });
	const groups = pending.map(cannon).join(' and ');
	const cannonCue = touch ? `Arm ${groups}, then tap FIRE to test the particle cannons.`
		: groups.includes('unbound') ? 'Bind Fire Groups 1 and 2 in Settings to test both particle cannons.'
			: `Fire ${groups} once to test ${pending.length === 2 ? 'both particle cannons' : `the ${pending[0]} particle cannon`}.`;
	const copy: Record<BayStage, readonly [string, string]> = {
		arcade: ['Arcade movement', hold('left')],
		tank: ['Tank movement', hold('left')],
		'legs-choice': ['Drive preference', 'Choose which movement style to keep.'],
		aim: [gamepad ? 'Point aim' : 'Aim the torso', gamepad ? hold('right')
			: `${touch ? 'Tap the floor off to one side' : 'Aim off to one side with the mouse'} and hold that aim for ${BAY_HOLD_SECONDS} second.`],
		rotate: ['Rotate aim', hold('right')],
		'torso-choice': ['Torso preference', 'Choose which right-stick aim style to keep.'],
		fire: acceptance ? ['Test the Tempests', cannonCue] : ['Fire a weapon', fireCue],
		nearest: ['Acquire a target', gamepad ? 'Use the right stick to aim the torso at an unmanned tank.' : prompts.device === 'keyboard' ? 'Move the mouse reticle over an unmanned tank.'
			: `Tap ${closest} to track the closest unmanned tank.`],
		next: ['Switch targets', gamepad ? 'Aim the torso at a different tank with the right stick.' : prompts.device === 'keyboard' ? 'Move the reticle to a different tank.'
			: `Tap ${next} to track another tank, even off screen.`],
		destroy: [acceptance ? 'Destroy the remote tanks' : 'Destroy the practice tanks', acceptance && readout.overheated ? recoverCue : `${tanksLeft} ${destroyCue}`],
		sprint: [acceptance ? 'Test the drive' : readout.overheatSeen ? 'Sprint practice' : 'Sprint to shutdown', sprintCue],
		overheat: ['Reactor shutdown', recoverCue],
		recover: ['Reactor cooling', recoverCue],
		exit: acceptance ? ['Return for handover', `Park on the green service lift. ${!touch && prompts.legControls === 'tank' ? stopCue : 'Release movement to stop.'}`]
			: ['Bay door open', 'Walk through the green bay door when you’re ready.'],
	};
	const [title, detail] = copy[stage];
	const returnCue = practice?.unavailable ? `${stage === 'tank' ? 'Tank needs a keyboard or controller.' : 'Rotate needs a controller.'} ${practice.canContinue ? 'Continue to skip this trial.' : 'Park on the lit start pad to skip.'}`
		: practice?.canContinue ? 'Continue when you’re ready.'
			: stage === 'tank' && !touch ? `Return to the lit start pad. ${stopCue}`
				: 'Return to the lit start pad and stop when you’re ready.';
	return {
		title: `${acceptance ? 'B-17' : mode === 'breakout' ? 'Breakout' : 'Rig Bay'} · ${title}${direction ? ` · ${direction.number}/${direction.total}` : ''}`,
		detail: practice?.ready ? returnCue : detail,
	};
};

export const isBayBriefingStage = function (stage: BayStage | undefined): stage is BayBriefingStage {
	return stage === 'arcade' || stage === 'tank' || stage === 'aim' || stage === 'rotate' || stage === 'fire' || stage === 'sprint' || stage === 'overheat';
};

export const DEMO_BAY_BRIEFING_LINES = {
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

export const BAY_BRIEFING_LINES = {
	arcade: ['Cockpit · Drive online. Check leg response before leaving the bay.'],
	tank: ['Cockpit · Arcade check complete. Switching to Tank controls.'],
	aim: ['Cockpit · Drive check complete. Test the torso servos.'],
	rotate: ['Cockpit · Switching to manual rotation. Check the sights again.'],
	fire: ['Cockpit · Sights aligned. Fire a short burst, then engage the unmanned tanks.'],
	sprint: ['Cockpit · Range clear. Try a sprint and watch the heat gauge.'],
} as const satisfies Record<Exclude<BayBriefingStage, 'overheat'>, readonly string[]>;

export const ACCEPTANCE_BRIEFING_LINES = {
	arcade: [
		'Flint · Morning, Commander. Try to remember that one’s worth more than both our ships.',
		'Flint · They did ask for a better pilot. I was busy.',
		'Flint · Blackstep B-17. New legs, new bearings. Take her off the lift and see if she walks straight.',
	],
	tank: [
		'Flint · Good. Now try the old throttle setup. I need both drive modes on the sheet.',
	],
	aim: [
		'Flint · I replaced the whole turret ring. Swing the torso and tell me if it still catches.',
	],
	rotate: [
		'Flint · One more pass. This time, turn the torso a little at a time.',
	],
	fire: [
		'Flint · Careful with those particle cannons. Fire them together twice and you’ll be sitting still long enough for somebody to walk around behind you.',
		'Flint · Range is clear. Give me a shot from each arm, then I’ll send out the remotes.',
	],
	sprint: [
		'Flint · Both Tempests signed off. Give me a short sprint and bring her back to the service lift.',
		'Flint · I’ll tell the Combine they can come collect their rig.',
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

const torsoMovement = function (prompts: EscapePrompts, stage: 'aim' | 'rotate'): ControlRow {
	const arcade = prompts.device === 'touch' || prompts.legControls === 'arcade';
	const detail = !arcade ? 'You steer the legs separately from the sights.'
		: stage === 'aim' ? 'At rest your legs face your aim. Tap sideways to sidestep or hold to turn into the walk.'
			: 'Move backward to retreat without turning around. The shaded arc shows where you can aim.';
	return { action: 'Movement', input: arcade ? 'Arcade Movement' : 'Tank Movement', detail };
};

export const bayBriefingCopy = function (stage: BayBriefingStage, prompts: BayPrompts, overheatSeen: boolean, mode: BayMode = 'training'): BriefingCopy {
	const { touch, gamepad, fire, cannon, closest, next, stop, keys, sprint, holdSprint, vent, useVent } = controlLabels(prompts);
	const acceptance = mode === 'acceptance';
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
				{ action: 'Aim torso', input: gamepad ? 'Right stick' : touch ? 'Tap the floor' : 'Mouse', detail: gamepad ? 'Point the stick where you want to aim. Release to hold your heading.' : touch ? 'Track that spot as you move. Tap the blue marker to clear it.' : 'Point where you want the torso to aim.' },
				torsoMovement(prompts, stage),
			],
			note: 'Follow the objective bar. Continue from the lit start pad when you’re ready.',
		};
		case 'rotate': return {
			title: 'Rotate Aim',
			controls: gamepad ? [
				{ action: 'Turn torso', input: 'Right stick left/right', detail: 'Hold to rotate. Release to hold the heading.' },
				torsoMovement(prompts, stage),
			] : [],
			note: gamepad ? 'Follow each prompt, then park on the start pad to choose an aim mode.' : 'Rotate aim needs a controller. You can skip this trial from the start pad.',
		};
		case 'fire': return {
			title: acceptance ? 'Twin Tempests' : 'Weapons and targeting',
			controls: [
				acceptance
					? { action: 'Fire', input: `${cannon('left')} / ${cannon('right')}`, detail: touch ? 'Groups start armed. Tap FIRE for a volley. Tap a group to toggle it.' : 'Fire each arm once. Stagger your shots to manage heat.' }
					: { action: 'Fire', input: fire, detail: touch ? 'Your groups start armed. Hold FIRE. Tap a group chip to toggle it.' : 'Hold to fire the corresponding group.' },
				...(gamepad ? [
					{ action: 'Aim', input: 'Right stick', detail: 'Aim the torso at one tank, then another. Look for the reticle around each tank.' },
				] : prompts.device === 'keyboard' ? [
					{ action: 'Aim', input: 'Mouse', detail: 'Keep the reticle on a tank. Move it to another tank to switch targets.' },
				] : [
					{ action: 'Closest', input: closest, detail: 'Track the nearest contact in squad sight.' },
					{ action: 'Next', input: next, detail: 'Cycle contacts, including those off screen.' },
				]),
			],
			note: acceptance ? `Destroy all three remote tanks. ${prompts.coolantCharges ? useVent : 'Pause between shots'} to shed heat before shutdown at ${HEAT_LOCK}%.`
				: `Hold one trigger for ${BAY_FIRE_SECONDS} seconds to bring out the unmanned tanks, then destroy them all. If all weapons run dry, the bay reloads them.`,
		};
		case 'sprint': return {
			title: 'Sprint',
			controls: [{ action: 'Sprint', input: sprint ? `${sprint} (${holdSprint ? 'hold' : 'toggle'})` : 'Unbound', detail: sprint ? 'Sprint while driving, even without a Boost module. Sprint builds heat and disables weapons.' : 'Bind Sprint in Settings or switch to a controller or touch.' }],
			note: acceptance ? `Sprint for ${BAY_SPRINT_SECONDS} seconds. Return to the service lift and stop to hand over B-17.`
				: overheatSeen ? `Try a ${BAY_SPRINT_SECONDS}-second sprint before leaving the bay.` : 'Watch the heat gauge. Sprint until the reactor overheats.',
		};
		case 'overheat': return {
			title: 'Reactor shutdown',
			controls: [
				{ action: 'Shutdown', input: `${HEAT_LOCK}% heat`, detail: 'The rig stops. Steering, aiming, weapons and coolant go offline.' },
				...(prompts.coolantCharges ? [{ action: 'Vent', input: vent, detail: `${useVent} before shutdown. A practice charge purges 55 heat.` }] : []),
				{ action: 'Recover', input: `${HEAT_RECOVERY}% heat`, detail: 'Your rig restarts automatically. Press Stop to clear a saved Tank throttle.' },
			],
			note: acceptance ? 'Release the triggers. Let the sights settle before the next shot, then alternate the two arms.' : 'Sprinting and firing build heat in the same reactor.',
		};
	}
};
