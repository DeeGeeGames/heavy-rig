import { combatKeyLabel, keyboardFireHint, padLabel, type ControllerBindings, type KeyboardBindings } from './bindings';
import type { Campaign } from './campaign';
import { createBattlefieldFog, updateBattlefieldFog } from './battlefield-fog';
import { loadedMounts } from './combat-resources';
import { createCompany } from './company';
import { assignCrew } from './enemy-aim';
import type { FrameId } from './frames';
import { stockPackage } from './hardpoints';
import type { LegControls, TorsoAim } from './profile';
import { createEnemyLoadout, createState, distance, type Point, type State } from './simulation';

// The standalone escape is also the Steam demo's tutorial. Keep its original script.
export const DEMO_INTRO_LINES = [
	"They haven't seen me yet.",
	'Just a little more to the Rig Bay.',
	"Then I'm finally free...",
	"Made it. Now, let's see what my gracious hosts will be lending me.",
] as const;
export const DEMO_SADDLE_LINES = [
	"It's good to be back in the saddle.",
	'Now, I just have to pray to God that they got my signal...',
] as const;
export const INTRO_LINES = [
	'The cell door clicks open.',
	'The last guard turns the corner.',
	'A strip of green lights leads to the Rig Bay.',
	'Two rigs on the lift. Both hatches open.',
] as const;
export const SADDLE_LINES = [
	'HATCH SEALED  /  REACTOR ONLINE',
	'DISTRESS SIGNAL  /  AWAITING REPLY',
] as const;
export const INTRO_FRAMES = ['kestrel', 'specter'] as const satisfies readonly FrameId[];
export type IntroFrame = typeof INTRO_FRAMES[number];
export const ESCAPE_WRECKS = [
	{ x: 1370, y: 1140, angle: -.5 }, { x: 1510, y: 1070, angle: -1.1 },
	{ x: 1640, y: 1360, angle: -.44 }, { x: 2540, y: 2050, angle: -.88 },
] as const;

export const completeEscape = function (campaign: Campaign, frame: IntroFrame): Campaign {
	if (campaign.introComplete) return campaign;
	// Only the story campaign is guaranteed to still have its provisional fleet.
	if (campaign.mode !== 'campaign') return { ...campaign, introComplete: true };
	return { ...campaign, ...createCompany(frame), introComplete: true };
};

export const createBorrowedRig = function (frame: IntroFrame | 'blackstep'): State {
	const state = createState({ frame, difficulty: 'story', seed: 74156863 });
	const equipment = stockPackage(frame);
	state.loadout = loadedMounts(equipment.loadout, equipment.reserves);
	state.spawnIn = Infinity;
	return state;
};

export const createEscape = function (frame: IntroFrame, meridian = false): State {
	const state = createBorrowedRig(frame);
	const scale = Math.sqrt(3);
	const width = 2600 * scale; const height = 2000 * scale;
	const drop = { x: 220, y: 220 };
	const extraction = { x: width - 220, y: height - 220 };
	const heading = Math.atan2(extraction.y - drop.y, extraction.x - drop.x);
	state.player = { ...state.player, ...drop, angle: heading, turret: heading, headlightsOn: meridian };
	// The escape uses the existing extraction, navigation marker, minimap, and
	// enemy rules. It has no company contract and never settles campaign rewards.
	state.mission = {
		fog: createBattlefieldFog(width, height, meridian),
		contract: { id: 'intro-escape', seed: state.seed, planetId: 'meridian', kind: 'clearance', employer: 'freeholds', opponent: 'combine', title: 'Stolen freedom', briefing: 'Reach the evacuation point.', reward: 0, favor: 0, hostility: 0, tier: 1, requiredReputation: 0 },
		map: {
			seed: state.seed, biome: 'badlands', width, height, drop, objective: extraction, extraction,
			...(meridian ? { timeOfDay: 'night' as const } : {}),
			rigBay: { kind: 'exterior', gate: { x: drop.x - Math.cos(heading) * 108, y: drop.y - Math.sin(heading) * 108 }, heading },
			sites: [], landmarks: [
				{ x: 160, y: 400, radius: 90, rotation: 0, kind: 'depot' },
				{ x: 510, y: 160, radius: 110, rotation: 0, kind: 'depot' },
				{ x: 1050, y: 380, radius: 80, rotation: 0.4, kind: 'rocks' },
				{ x: 800, y: 1200, radius: 100, rotation: 0.8, kind: 'crater' },
				{ x: 1920, y: 850, radius: 90, rotation: 0.2, kind: 'depot' },
				{ x: 1600, y: 1730, radius: 90, rotation: 0.7, kind: 'rocks' },
				{ x: 2500, y: 1650, radius: 110, rotation: 0.4, kind: 'crater' },
				{ x: 3150, y: 1800, radius: 100, rotation: 0.2, kind: 'depot' },
				{ x: 2800, y: 2550, radius: 120, rotation: 0.6, kind: 'rocks' },
				{ x: 3900, y: 2400, radius: 95, rotation: 0, kind: 'depot' },
				{ x: 3600, y: 3150, radius: 100, rotation: 0.7, kind: 'rocks' },
			],
		},
		stage: 'extract', structure: undefined, targetId: undefined, progress: 0, required: 0, extractTime: 0,
	};
	updateBattlefieldFog(state);
	state.enemies = [
		{ x: 2000, y: 1150 },
		{ x: 2240, y: 1540 },
		{ x: 2900, y: 2000 },
		{ x: 3370, y: 2500 },
		{ x: 3800, y: 2780 },
		{ x: 4110, y: 3020 },
	].map(function (point, index) {
		const id = state.nextId++;
		return { ...point, id, crew: assignCrew(state, index), angle: heading + Math.PI, hp: 120, maxHp: 120, cooldown: 5,
			heavy: false, kind: 'scout' as const, engaged: false, loadout: createEnemyLoadout('scout'), reactor: { heat: 0, overheated: false } };
	});
	return state;
};

export interface EscapePrompts {
	device: 'keyboard' | 'gamepad' | 'touch';
	coolantCharges: number;
	keyboard: KeyboardBindings;
	controller: ControllerBindings;
	legControls: LegControls;
	torsoAim: TorsoAim;
	buttonLabel?: (index: number) => string;
}
export const escapeMessage = function (time: number, prompts: EscapePrompts, meridian = false, player?: Point): string {
	const key = function (action: keyof KeyboardBindings) { return prompts.keyboard[action].map(combatKeyLabel).join(' / ') || 'the on-screen control'; };
	const button = prompts.buttonLabel ?? padLabel;
	const arcade = prompts.legControls === 'arcade';
	const drive = prompts.device === 'touch' ? arcade ? 'Point the left stick to move. Release to slow.' : 'Push up or down to adjust throttle. Release to cruise.'
		: prompts.device === 'gamepad' ? arcade ? 'Point the left stick to move; release to slow.' : 'Left stick up/down sets throttle; release to cruise.'
			: arcade ? `${key('forward')} / ${key('back')} / ${key('left')} / ${key('right')} move; release to slow.` : `${key('forward')} raises throttle; ${key('back')} lowers it. Release to cruise.`;
	const steer = prompts.device === 'touch' ? arcade ? 'Point the stick to move. Pull back to reverse. STOP brings you to neutral.' : 'Steer left or right. STOP brings you to neutral.'
		: prompts.device === 'gamepad' ? `${arcade ? 'Left stick chooses your direction.' : 'Left stick left/right turns your legs.'} ${button(prompts.controller.stop)} stops.`
			: `${arcade ? 'Movement keys choose your direction.' : `${key('left')} / ${key('right')} turn your legs.`} ${key('stop')} stops.`;
	const aim = prompts.device === 'touch' ? 'Tap a guard to track it, or use NEXT. Arm group chips, then hold FIRE.'
		: prompts.device === 'gamepad' ? `${prompts.torsoAim === 'rotate' ? 'Right stick left/right turns your torso.' : 'Point the right stick to aim.'} Hold ${button(prompts.controller['mount-0'])} to fire.`
			: `${arcade ? 'Aim with the mouse. Stop moving to face the cursor.' : 'Mouse aim turns your torso independently of your legs.'} Hold ${keyboardFireHint(prompts.keyboard)} to fire.`;
	const coolant = prompts.device === 'gamepad' ? button(prompts.controller.coolant)
		: prompts.device === 'touch' || !prompts.keyboard.coolant.length ? 'VENT' : key('coolant');
	if (meridian && player) {
		// Measure progress along the southeast route. Both starter rigs can
		// sprint past a timed transmission or stop to deal with a patrol.
		const along = (player.x - 220) * .8 + (player.y - 220) * .6;
		if (along < 540) return `Head southeast to the green beacon. ${drive}`;
		if (along < 2010) {
			if (ESCAPE_WRECKS.some(function (wreck) { return distance(wreck, player) < 380; })) return 'Flint · Yeah, that’s the convoy. Six weeks and they haven’t moved a single truck.';
			return 'Security · Stolen rig leaving the bay. All patrols, seal the perimeter.';
		}
		if (along < 3080) return 'Unknown · Reading your transponder. Southeast perimeter. Hold inside the green beacon for three seconds.';
		if (along < 3970) return `Security ahead. Keep moving or fight. ${aim}`;
		return 'Reach the green evacuation point to the southeast. Hold inside it for 3 seconds.';
	}
	if (time < 7) return `ALARMS ARE UP. Head southeast to the green evacuation point. ${drive}`;
	if (time < 9) return '';
	if (time < 16) return steer;
	if (time < 18) return '';
	if (time < 26) return `Security ahead. ${aim} Fight or keep moving.`;
	if (time < 28) return '';
	if (time < 35) return `Ammo runs out. Energy weapons run hot. ${prompts.coolantCharges ? 'Use ' + coolant + ' to cool.' : 'Ease off the triggers to cool.'} Keep moving. Kills are optional.`;
	if (time < 38) return '';
	return 'Reach the green evacuation point in the bottom-right of the map. Hold inside it for 3 seconds.';
};
