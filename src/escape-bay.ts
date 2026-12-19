import { getWeapon } from './arsenal';
import { hasAmmunition } from './combat-resources';
import { createBorrowedRig, type EscapePrompts, type IntroFrame } from './intro';
import { provingGround } from './meridian-field';
import type { LegControls, TorsoAim } from './profile';
import { angleDelta, type CombatStateView, type Controls, type Point, type State } from './simulation';

const BAY_SIZE = { width: 1040, height: 840 };
const START = { x: 530, y: 450 };
const GATE = { x: 720, y: 26 };
export const BAY_GATE_WIDTH = 154;
export const BAY_START_PAD_SIZE = 144;
export const BAY_START_PAD_EDGE = BAY_START_PAD_SIZE / 2 - 10;
export const BAY_PARKING = [{ x: 371, y: 262 }, { x: 495, y: 269 }, { x: 397, y: 380 }] as const;

export const createEscapeBay = function (frame: IntroFrame, breakout = false): State {
	const state = createBorrowedRig(frame);
	const drop = { ...START };
	const heading = breakout ? Math.atan2(GATE.y - START.y, GATE.x - START.x) : -Math.PI * .75;
	state.player = { ...state.player, ...drop, angle: heading, turret: heading };
	state.mission = {
		contract: { id: 'intro-rig-bay', seed: state.seed, planetId: 'meridian', kind: 'clearance', employer: 'freeholds', opponent: 'combine', title: 'Rig Bay', briefing: 'Check the borrowed rig and get out.', reward: 0, favor: 0, hostility: 0, tier: 1, requiredReputation: 0 },
		map: {
			...BAY_SIZE, seed: state.seed, biome: 'badlands', drop, objective: { x: 421, y: 302 },
			extraction: { x: GATE.x, y: GATE.y + 20 }, sites: [], landmarks: [],
			rigBay: { kind: 'interior', gate: GATE, heading: Math.PI / 2 },
		},
		// The bay has no campaign outcomes. Crossing its exit is a chapter change.
		stage: 'active', structure: undefined, targetId: undefined, progress: 0, required: Infinity, extractTime: 0,
		...(breakout ? { bayExitOpen: true } : {}),
	};
	return state;
};

export const createAcceptanceTest = function (): State {
	const state = createBorrowedRig('blackstep');
	const yard = provingGround(state.seed);
	const { drop } = yard;
	state.player = { ...state.player, ...drop, angle: 0, turret: 0 };
	state.mission = {
		contract: { id: 'intro-acceptance', seed: state.seed, planetId: 'meridian', kind: 'clearance', employer: 'combine', opponent: 'freeholds', title: 'Acceptance Test · B-17', briefing: 'Certify the Blackstep and return it to the service lift.', reward: 0, favor: 0, hostility: 0, tier: 1, requiredReputation: 0 },
		map: { ...yard, timeOfDay: 'dusk', objective: { x: drop.x + 240, y: drop.y }, extraction: drop },
		stage: 'active', structure: undefined, targetId: undefined, progress: 0, required: Infinity, extractTime: 0,
	};
	return state;
};

// Keep the three silhouettes separate from the lift, even on a narrow view.
export const rangeTargets = function (lift: Point) {
	return [
		{ x: lift.x + 192, y: lift.y - 112 },
		{ x: lift.x + 285, y: lift.y },
		{ x: lift.x + 192, y: lift.y + 112 },
	];
};
const placeVehicles = function (state: CombatStateView, acceptance: boolean) {
	// Shots from the empty-bay check must not hit targets as they appear.
	state.shots = [];
	const targets = acceptance && state.mission ? rangeTargets(state.mission.map.drop) : BAY_PARKING;
	const angle = acceptance ? Math.PI : Math.PI / 2;
	state.enemies = targets.map(function (point) {
		return {
			...point, id: state.nextId++, kind: 'tank', heavy: true, stationary: true, unmanned: true,
			angle, hullAngle: angle, hp: 180, maxHp: 180, cooldown: Infinity, loadout: [],
		};
	});
};
export const bayTanksRemaining = function (state: Pick<CombatStateView, 'enemies'>) {
	return state.enemies.filter(function (enemy) { return enemy.kind === 'tank' && enemy.unmanned && enemy.hp > 0; }).length;
};
const restockDryWeapons = function (state: CombatStateView) {
	// Let the last rounds land before restocking. Keep heat and targets unchanged.
	if (state.shots.length > 0 || state.loadout.some(hasAmmunition)) return;
	for (const mount of state.loadout) mount.rounds = getWeapon(mount.weapon).ammunition?.defaultLoad ?? 0;
};

type TrialStage = 'arcade' | 'tank' | 'aim' | 'rotate';
type BayHeatStage = 'overheat' | 'recover';
type BayDrillStage = TrialStage | 'fire' | 'sprint' | 'legs-choice' | 'torso-choice' | 'nearest' | 'next' | 'destroy' | 'exit';
export type BayBriefingStage = TrialStage | 'fire' | 'sprint' | 'overheat';
export type BayStage = BayDrillStage | BayHeatStage;
type BayStepResult = 'leave-bay' | 'sprint' | 'overheat' | undefined;
type BayChoice = 'legs' | 'torso';
export type BayMode = 'training' | 'acceptance' | 'breakout';
export type TestCannon = 'left' | 'right';
export type BayDevice = EscapePrompts['device'];
export interface BayStep {
	time: number;
	turret: number;
	fire: Controls['fire'];
	sprint: boolean;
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
export const isBayHeatStage = function (stage: BayStage | undefined) {
	return stage === 'sprint' || stage === 'overheat' || stage === 'recover';
};

const driveDirections = ['forward', 'back', 'left', 'right'] as const;
export type TrialDirection = typeof driveDirections[number];
const aimDirections = ['left', 'right'] as const;
const directionsFor = function (stage: TrialStage, device: BayDevice): readonly TrialDirection[] {
	return stage === 'arcade' || stage === 'tank' ? driveDirections : device === 'gamepad' ? aimDirections : [];
};
const unavailable = function (stage: TrialStage, device: BayDevice) {
	return stage === 'tank' && device === 'touch' || stage === 'rotate' && device !== 'gamepad';
};
export const BAY_HOLD_SECONDS = 1;
export const BAY_FIRE_SECONDS = 2;
export const BAY_SPRINT_SECONDS = 2;
const DIRECTION_THRESHOLD = .55;
export interface BayPractice {
	direction: { action: TrialDirection; number: number; total: number; progress: number } | undefined;
	ready: boolean;
	unavailable: boolean;
	canContinue: boolean;
}

const parkedOnPad = function (state: CombatStateView) {
	const { player } = state;
	return onStartPad(player, state.mission?.map.drop ?? START) && Math.abs(player.throttle) < .02 && Math.abs(player.speed) < 5;
};
export const createBayLesson = function (mode: BayMode = 'training') {
	const acceptance = mode === 'acceptance';
	let stage: BayDrillStage = mode === 'breakout' ? 'exit' : 'arcade';
	let heatStage: BayHeatStage | undefined;
	let overheatSeen = false, sprintCompleteOnRecovery = false;
	let finishedWith: BayDevice | undefined, previousDevice: BayDevice | undefined;
	let directionIndex = 0, heldFor = 0;
	const fireHolds = new Map<number, { time: number; fired: boolean }>();
	const testedCannons = new Set<TestCannon>();
	let swing = 0, manualHold = 0, stopped = false;
	let firstTarget: number | undefined;
	const interrupt = function () {
		heldFor = 0; swing = 0; manualHold = 0;
		fireHolds.clear();
	};
	const advance = function (next: BayDrillStage) {
		stage = next; stopped = false; finishedWith = undefined;
		directionIndex = 0; interrupt();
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
		const directions = directionsFor(stage, device);
		const action = ready ? undefined : directions[directionIndex];
		return {
			direction: action ? { action, number: directionIndex + 1, total: directions.length, progress: heldFor / BAY_HOLD_SECONDS } : undefined,
			ready, unavailable: notAvailable,
			canContinue: ready && parkedOnPad(state) && (stage !== 'tank' || device === 'touch' || stopped),
		};
	};
	const openExit = function (state: CombatStateView) {
		markPad(state, acceptance);
		if (state.mission && !acceptance) state.mission.bayExitOpen = true;
		heatStage = undefined;
		advance('exit');
	};
	const canSprint = function () { return stage === 'sprint' || stage === 'exit'; };
	const canFire = function () { return stage === 'fire' || stage === 'destroy' || !acceptance && canSprint(); };
	const target = function (action: 'nearest' | 'cycle' | 'reticle', contact: number | undefined) {
		if (heatStage || contact === undefined) return;
		if (stage === 'nearest' && action !== 'cycle') { firstTarget = contact; advance('next'); }
		else if (stage === 'next' && action !== 'nearest' && contact !== firstTarget) advance('destroy');
	};
	return {
		mode,
		get testedCannons() { return [...testedCannons]; },
		get stage(): BayStage { return heatStage ?? stage; },
		get choice(): BayChoice | undefined { return stage === 'legs-choice' ? 'legs' : stage === 'torso-choice' ? 'torso' : undefined; },
		get canFire() { return canFire(); },
		get canSprint() { return canSprint(); },
		get overheatSeen() { return overheatSeen; },
		get holdProgress() {
			if (heatStage) return undefined;
			if (stage === 'fire') {
				if (acceptance) return testedCannons.size / 2;
				let longest = 0;
				for (const hold of fireHolds.values()) longest = Math.max(longest, hold.time);
				return Math.min(1, longest / BAY_FIRE_SECONDS);
			}
			if (stage === 'sprint' && (acceptance || overheatSeen)) return Math.min(1, heldFor / BAY_SPRINT_SECONDS);
			return undefined;
		},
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
		resumeAfterOverheat: function () {
			if (heatStage === 'overheat') heatStage = 'recover';
		},
		target,
		finishStep: function (state: CombatStateView, step: BayStep): BayStepResult {
			const { player } = state;
			const { device } = step;
			if (stage === 'exit') return (acceptance ? parkedOnPad(state) && !player.overheated : atExit(player)) ? 'leave-bay' : undefined;
			if (heatStage) {
				if (heatStage === 'overheat') return;
				if (!player.overheated) {
					heatStage = undefined;
					if (sprintCompleteOnRecovery) openExit(state);
				}
				return;
			}
			if (acceptance && stage === 'fire') {
				// A volley that trips the reactor clears mount.firing on that same
				// step. Each of the two cold-start cannons still enters its cycle.
				for (const [index, mount] of state.loadout.entries()) {
					if (!mount.cooldown || getWeapon(mount.weapon).modelId !== 'ppc') continue;
					testedCannons.add((mount.slot ?? index) === 1 ? 'left' : 'right');
				}
				if (testedCannons.size === 2) {
					placeVehicles(state, true);
					advance('nearest');
				}
			}
			if (!overheatSeen && state.events.includes('overheat')) {
				overheatSeen = true;
				sprintCompleteOnRecovery = stage === 'sprint' && step.sprint;
				heatStage = 'overheat';
				interrupt();
				return 'overheat';
			}
			const dt = state.time - step.time;
			if (isTrial(stage)) {
				if (device !== previousDevice) { interrupt(); previousDevice = device; }
				if (stage === 'tank' && device !== 'touch') stopped ||= step.drive.stop;
				const notAvailable = unavailable(stage, device);
				if (!finishedWith && !notAvailable) {
					const directions = directionsFor(stage, device);
					const action = directions[directionIndex];
					if (action) {
						const walking = stage === 'arcade' || stage === 'tank';
						const steer = walking ? step.drive.turn : step.aimX;
						const demand = { forward: step.drive.drive, back: -step.drive.drive, left: -steer, right: steer };
						heldFor = demand[action] >= DIRECTION_THRESHOLD && (!walking || !step.drive.stop) ? heldFor + dt : 0;
						// Do not bank input against directions the HUD hasn't asked for yet.
						if (heldFor >= BAY_HOLD_SECONDS - 1e-9) {
							directionIndex++; heldFor = 0;
							if (directionIndex === directions.length) finishedWith = device;
						}
					} else if (step.manualAim) {
						const moved = Math.abs(angleDelta(step.turret, player.turret));
						swing += moved;
						manualHold = swing >= Math.PI / 9 && moved < .005 ? manualHold + dt : 0;
						if (manualHold >= BAY_HOLD_SECONDS - 1e-9) finishedWith = device;
					} else interrupt();
				}
				markPad(state, finishedWith !== undefined || notAvailable);
			} else if (stage === 'fire' && !acceptance) {
				for (const [index, mount] of state.loadout.entries()) {
					const slot = mount.slot ?? index;
					if (!step.fire[slot]) { fireHolds.delete(slot); continue; }
					const hold = fireHolds.get(slot) ?? { time: 0, fired: false };
					hold.time += dt;
					hold.fired ||= mount.firing;
					if (hold.time >= BAY_FIRE_SECONDS - 1e-9 && hold.fired) {
						placeVehicles(state, false); advance('nearest');
						return;
					}
					fireHolds.set(slot, hold);
				}
				restockDryWeapons(state);
			} else if (stage === 'nearest' || stage === 'next') {
				if (device !== 'touch' && step.manualAim) target('reticle', player.targetId);
			} else if (stage === 'destroy') {
				if (bayTanksRemaining(state) === 0) {
					advance('sprint');
					return 'sprint';
				}
				restockDryWeapons(state);
			} else if (stage === 'sprint' && (acceptance || overheatSeen)) {
				heldFor = player.sprinting && !player.overheated ? heldFor + dt : 0;
				if (heldFor >= BAY_SPRINT_SECONDS - 1e-9) openExit(state);
			}
			return undefined;
		},
		prepare: function (input: Controls): Controls {
			return { ...input, sprint: canSprint() && Boolean(input.sprint), fire: canFire() ? input.fire : [false, false, false, false] };
		},
	};
};
