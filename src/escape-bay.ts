import { getWeapon } from './arsenal';
import { hasAmmunition } from './combat-resources';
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
	// Shots from the empty-bay check must not hit targets as they appear.
	state.shots = [];
	state.enemies = BAY_PARKING.map(function (point) {
		return {
			...point, id: state.nextId++, kind: 'tank', heavy: true, stationary: true, unmanned: true,
			angle: Math.PI / 2, hullAngle: Math.PI / 2, hp: 180, maxHp: 180, cooldown: Infinity, loadout: [],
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
type BayHeatStage = 'overheat' | 'coolant' | 'recover';
type BayDrillStage = TrialStage | 'fire' | 'sprint' | 'legs-choice' | 'torso-choice' | 'nearest' | 'next' | 'destroy' | 'exit';
export type BayBriefingStage = TrialStage | 'fire' | 'sprint' | 'overheat';
export type BayStage = BayDrillStage | BayHeatStage;
type BayStepResult = 'leave-bay' | 'sprint' | 'overheat' | undefined;
type BayChoice = 'legs' | 'torso';
export type BayDevice = EscapePrompts['device'];
export interface BayStep {
	time: number;
	turret: number;
	fire: Controls['fire'];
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
	return stage === 'sprint' || stage === 'overheat' || stage === 'coolant' || stage === 'recover';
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

export const createBayLesson = function () {
	let stage: BayDrillStage = 'arcade';
	let heatStage: BayHeatStage | undefined;
	let overheatSeen = false, sprintCompleteOnRecovery = false;
	let finishedWith: BayDevice | undefined, previousDevice: BayDevice | undefined;
	let directionIndex = 0, heldFor = 0;
	const fireHolds = new Map<number, { time: number; fired: boolean }>();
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
		const start = state.mission?.map.drop ?? START;
		const player = state.player;
		const parked = onStartPad(player, start) && Math.abs(player.throttle) < .02 && Math.abs(player.speed) < 5;
		const directions = directionsFor(stage, device);
		const action = ready ? undefined : directions[directionIndex];
		return {
			direction: action ? { action, number: directionIndex + 1, total: directions.length, progress: heldFor / BAY_HOLD_SECONDS } : undefined,
			ready, unavailable: notAvailable,
			canContinue: ready && parked && (stage !== 'tank' || device === 'touch' || stopped),
		};
	};
	const openExit = function (state: CombatStateView) {
		markPad(state, false);
		if (state.mission) state.mission.bayExitOpen = true;
		heatStage = undefined;
		advance('exit');
	};
	const canSprint = function () { return stage === 'sprint' || stage === 'exit'; };
	const canFire = function () { return stage === 'fire' || stage === 'destroy' || canSprint(); };
	const target = function (action: 'nearest' | 'cycle' | 'reticle', contact: number | undefined) {
		if (heatStage || contact === undefined) return;
		if (stage === 'nearest' && action !== 'cycle') { firstTarget = contact; advance('next'); }
		else if (stage === 'next' && action !== 'nearest' && contact !== firstTarget) advance('destroy');
	};
	return {
		get stage(): BayStage { return heatStage ?? stage; },
		get choice(): BayChoice | undefined { return stage === 'legs-choice' ? 'legs' : stage === 'torso-choice' ? 'torso' : undefined; },
		get canFire() { return canFire(); },
		get canSprint() { return canSprint(); },
		get overheatSeen() { return overheatSeen; },
		get holdProgress() {
			if (heatStage) return undefined;
			if (stage === 'fire') {
				let longest = 0;
				for (const hold of fireHolds.values()) longest = Math.max(longest, hold.time);
				return Math.min(1, longest / BAY_FIRE_SECONDS);
			}
			if (stage === 'sprint' && overheatSeen) return Math.min(1, heldFor / BAY_SPRINT_SECONDS);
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
		resumeAfterOverheat: function (state: CombatStateView) {
			if (heatStage === 'overheat') heatStage = state.coolantCharges > 0 ? 'coolant' : 'recover';
		},
		target,
		finishStep: function (state: CombatStateView, step: BayStep): BayStepResult {
			const { player } = state;
			const { device } = step;
			if (stage === 'exit') return atExit(player) ? 'leave-bay' : undefined;
			if (heatStage) {
				if (heatStage === 'overheat') return;
				if (!player.overheated) {
					heatStage = undefined;
					if (sprintCompleteOnRecovery) openExit(state);
				} else if (heatStage === 'coolant' && (state.events.includes('coolant') || state.coolantCharges === 0)) {
					heatStage = 'recover';
				}
				return;
			}
			if (!overheatSeen && state.events.includes('overheat')) {
				overheatSeen = true;
				sprintCompleteOnRecovery = stage === 'sprint' && Boolean(player.sprinting);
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
			} else if (stage === 'fire') {
				for (const [index, mount] of state.loadout.entries()) {
					const slot = mount.slot ?? index;
					if (!step.fire[slot]) { fireHolds.delete(slot); continue; }
					const hold = fireHolds.get(slot) ?? { time: 0, fired: false };
					hold.time += dt;
					hold.fired ||= mount.firing;
					if (hold.time >= BAY_FIRE_SECONDS - 1e-9 && hold.fired) {
						placeVehicles(state); advance('nearest');
						return;
					}
					fireHolds.set(slot, hold);
				}
				restockDryWeapons(state);
			} else if (stage === 'nearest' || stage === 'next') {
				if (device === 'keyboard' && step.manualAim) target('reticle', player.targetId);
			} else if (stage === 'destroy') {
				if (bayTanksRemaining(state) === 0) {
					advance('sprint');
					return 'sprint';
				}
				restockDryWeapons(state);
			} else if (stage === 'sprint' && overheatSeen) {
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
