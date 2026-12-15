import { defaultController, DPAD_DOWN, DPAD_LEFT, DPAD_RIGHT, DPAD_UP, VIEW_BUTTON, type ControllerBindings } from './bindings';
import type { FireInputs } from './arsenal';
import type { SteamPadInfo } from './steam-input';

export type GamepadSnapshot = Pick<Gamepad, 'axes' | 'buttons' | 'connected' | 'index' | 'mapping' | 'id'> & { readonly steamInput?: SteamPadInfo };
export const MENU_BUTTON = 9;
export const steamControllerBindings: Readonly<ControllerBindings> = Object.freeze(defaultController());
const STICK_CLAIM_THRESHOLD = .6;
const STICK_RELEASE_THRESHOLD = .25;
export interface PadInput {
	connected: boolean;
	available: boolean;
	lost: boolean;
	claimed: boolean;
	tookOver: boolean;
	activity: boolean;
	promptActivity: boolean;
	ready: boolean;
	index: number | undefined;
	id: string | undefined;
	steamInput?: SteamPadInfo;
	drive: number;
	turn: number;
	aimX: number;
	aimY: number;
	pointDirection: { x: number; y: number } | undefined;
	fire: FireInputs;
	coolant: boolean;
	stop: boolean;
	sprintHeld: boolean;
	sprintPressed: boolean;
	zoom: boolean;
	indicatorInfo: boolean;
	tacticalMap: boolean;
	throttleDecayPressed: boolean;
	headlightsPressed: boolean;
	squadOrders: boolean;
	pause: boolean;
	confirm: boolean;
	back: boolean;
	department: -1 | 0 | 1;
	page: -1 | 0 | 1;
	help: boolean;
	discard: boolean;
	navigate: number;
	direction: 'up' | 'down' | 'left' | 'right' | undefined;
	adjust: number;
	menuX: number;
	menuY: number;
	menuRightX: number;
	scroll: number;
}
const deadZone = function (value: number, zone = 0.18) {
	return !Number.isFinite(value) || Math.abs(value) <= zone ? 0 : Math.sign(value) * (Math.min(1, Math.abs(value)) - zone) / (1 - zone);
};
const identity = function (pad: GamepadSnapshot) { return `${pad.index}:${pad.id}`; };
const pressedButtons = function (gamepadButtons: readonly GamepadButton[]) {
	const buttons = new Set<number>();
	gamepadButtons.forEach(function (button, index) { if (button.pressed || button.value > 0.35) buttons.add(index); });
	return buttons;
};
const pressedIntentButtons = function (gamepadButtons: readonly GamepadButton[], previous: ReadonlySet<number> | undefined, triggerThreshold: number) {
	const buttons = new Set<number>();
	gamepadButtons.forEach(function (button, index) {
		// Analog triggers must release below their press threshold before creating
		// another edge. Held combat controls retain their existing sampling threshold.
		const threshold = index === 6 || index === 7 ? previous?.has(index) ? .2 : triggerThreshold : .35;
		if (button.pressed || button.value > threshold) buttons.add(index);
	});
	return buttons;
};
const newPress = function (buttons: ReadonlySet<number>, before: ReadonlySet<number>) {
	return [...buttons].some(function (button) { return !before.has(button); });
};
const stickMagnitude = function (pad: GamepadSnapshot, axis: number) {
	return Math.hypot(deadZone(pad.axes[axis] ?? 0, 0), deadZone(pad.axes[axis + 1] ?? 0, 0));
};
const hasDigitalPress = function (buttons: ReadonlySet<number>) {
	// Do not treat analog trigger values reported on connection as a button press.
	return [...buttons].some(function (button) { return button !== 6 && button !== 7; });
};
interface PadHistory {
	buttons: ReadonlySet<number>;
	menuButtons: ReadonlySet<number>;
	claimButtons: ReadonlySet<number>;
	sticks: readonly boolean[];
}

const menuDirection = function (x: number, y: number, previous: PadInput['direction']): PadInput['direction'] {
	const horizontal = Math.abs(x);
	const vertical = Math.abs(y);
	if (Math.max(horizontal, vertical) <= .55) return undefined;
	// Keep the chosen axis steady near a diagonal while the stick is held.
	const preferHorizontal = Math.abs(horizontal - vertical) < .12 && previous
		? previous === 'left' || previous === 'right' : horizontal > vertical;
	if (preferHorizontal && horizontal > .55 || vertical <= .55) return x < 0 ? 'left' : 'right';
	return y < 0 ? 'up' : 'down';
};

export const createGamepadInput = function () {
	let previous = new Map<string, PadHistory>();
	let owner: string | undefined;
	let navigation: PadInput['direction'];
	let repeatAt = 0;
	let promptAxes: readonly number[] | undefined;
	let gameplayReady = false;
	let menuReady = true;
	let hasClaimed = false;
	let suspended = false;
	const requireNeutral = function () { gameplayReady = false; menuReady = false; navigation = undefined; };
	const suspend = function () { previous.clear(); promptAxes = undefined; suspended = true; requireNeutral(); };
	const reset = function () { suspend(); owner = undefined; hasClaimed = false; repeatAt = 0; };
	const read = function (pads: readonly (GamepadSnapshot | null)[], now: number, bindings: ControllerBindings = defaultController(), stickDirections = true): PadInput {
		// Interpret browser indices using the standard layout, including pads
		// that expose compatible inputs with an empty mapping.
		const connected = pads.filter(function (candidate): candidate is GamepadSnapshot { return candidate !== null && candidate.connected; });
		const samples = connected.map(function (pad) {
			const key = identity(pad);
			const before = previous.get(key);
			const available = pad.steamInput?.ready !== false;
			const rawButtons = available ? pad.buttons : [];
			const buttons = pressedButtons(rawButtons);
			const menuButtons = pressedIntentButtons(rawButtons, before?.menuButtons, .55);
			const claimButtons = pressedIntentButtons(rawButtons, before?.claimButtons, .35);
			const sticks = [stickMagnitude(pad, 0), stickMagnitude(pad, 2)].map(function (magnitude, index) {
				return available && magnitude >= (before?.sticks[index] === false ? STICK_CLAIM_THRESHOLD : STICK_RELEASE_THRESHOLD);
			});
			const moved = sticks.map(function (engaged, index) { return engaged && before?.sticks[index] === false; });
			const fresh = Boolean(before && (newPress(claimButtons, before.claimButtons) || moved.some(Boolean)));
			return { pad, key, buttons, menuButtons, claimButtons, sticks, moved, fresh, before, available };
		});
		let sample = samples.find(function (candidate) { return candidate.key === owner; });
		const lost = owner !== undefined && !sample;
		if (lost) { owner = undefined; promptAxes = undefined; requireNeutral(); }
		// Same-poll inputs have no reliable order. Keep the current pad if it also
		// generated an edge. An idle pad's first sample only sets its baseline.
		if (!lost && !suspended && !sample?.fresh) {
			// The browser can first expose a pad on the press that activates it.
			// Prefer observed edges, but let a first digital press claim a live handoff.
			const firstPress = samples.find(function (candidate) {
				return !candidate.before && (owner !== undefined ? hasDigitalPress(candidate.buttons) : !hasClaimed && candidate.buttons.size > 0);
			});
			sample = samples.find(function (candidate) { return candidate.fresh; }) ?? firstPress ?? sample;
		}
		const axesInput = sample?.available ? sample.pad.axes : [];
		const x = deadZone(axesInput[0] ?? 0); const y = deadZone(axesInput[1] ?? 0);
		const aimX = deadZone(axesInput[2] ?? 0); const aimY = deadZone(axesInput[3] ?? 0);
		const incoming = sample?.key !== owner ? sample : undefined;
		const claimed = incoming !== undefined;
		const tookOver = claimed && owner !== undefined;
		const before = sample?.before?.buttons;
		const claimBefore = sample?.before?.claimButtons;
		const menuBefore = sample?.before?.menuButtons;
		// Apply fresh input immediately on a live swap, but don't inherit controls
		// that were down before the new pad took over (for example a held trigger).
	const blockedClaim = incoming !== undefined && (!tookOver || !claimBefore || [...incoming.buttons].some(function (button) { return claimBefore.has(button); })
			|| !incoming.moved[0] && (x !== 0 || y !== 0) || !incoming.moved[1] && (aimX !== 0 || aimY !== 0));
		if (incoming) {
			owner = incoming.key; hasClaimed = true; repeatAt = 0; navigation = undefined;
			gameplayReady = !blockedClaim; menuReady = !blockedClaim;
		}
		if (sample?.available === false) requireNeutral();
		const buttons = sample?.buttons ?? new Set<number>();
		const pressed = function (button: number) { return buttons.has(button); };
		const menuPressed = function (button: number) { return sample?.menuButtons.has(button) ?? false; };
		const edge = function (button: number) { return menuReady && menuBefore !== undefined && menuPressed(button) && !menuBefore.has(button); };
		const up = pressed(DPAD_UP); const down = pressed(DPAD_DOWN); const left = pressed(DPAD_LEFT); const right = pressed(DPAD_RIGHT);
		const axes = [x, y, aimX, aimY];
		// Compare against the last meaningful sample, allowing a slow stick move
		// to accumulate without letting a held control steal keyboard prompts.
		const axesChanged = axes.some(function (value, index) { return Math.abs(value - (promptAxes?.[index] ?? 0)) >= .15; });
		const promptActivity = Boolean(sample) && (claimed || before !== undefined && (
			newPress(buttons, before) || axesChanged && axes.some(function (value) { return value !== 0; })
		));
		if (!sample) promptAxes = undefined;
		else if (claimed || before === undefined || axesChanged || axes.every(function (value) { return value === 0; })) promptAxes = axes;
		const movementNeutral = x === 0 && y === 0 && aimX === 0 && aimY === 0 && !up && !down && !left && !right;
		const activeBindings = sample?.pad.steamInput ? steamControllerBindings : bindings;
		const boundButtons = Object.values(activeBindings);
		const neutral = movementNeutral && !boundButtons.some(pressed) && !pressed(VIEW_BUTTON);
		if (sample?.available && !blockedClaim && neutral) gameplayReady = true;
		if (sample?.available && !blockedClaim && movementNeutral && ![0, 1, 2, 3, 4, 5, 6, 7, VIEW_BUTTON, MENU_BUTTON].some(menuPressed)) menuReady = true;
		const direction = up || down || left || right
			? menuDirection(Number(right) - Number(left), Number(down) - Number(up), navigation)
			: stickDirections ? menuDirection(x, y, navigation) : undefined;
		let navigate = 0;
		if (menuReady && direction && (navigation !== direction || now >= repeatAt)) { navigate = direction === 'up' || direction === 'left' ? -1 : 1; repeatAt = now + (navigation === direction ? 160 : 400); }
		navigation = direction;
		const ready = gameplayReady;
		// Point uses the physical angle. Per-axis dead zones bend shallow diagonals.
		const pointX = deadZone(axesInput[2] ?? 0, 0);
		const pointY = deadZone(axesInput[3] ?? 0, 0);
		const length = Math.hypot(pointX, pointY);
		const combatEdge = function (button: number) { return ready && before !== undefined && pressed(button) && !before.has(button); };
		const auxiliaryEdge = function (button: number) { return !boundButtons.includes(button) && combatEdge(button); };
		const result: PadInput = {
			connected: Boolean(sample), available: connected.length > 0, lost, claimed, tookOver,
			activity: Boolean(sample) && (claimed || buttons.size > 0 || x !== 0 || y !== 0 || aimX !== 0 || aimY !== 0), promptActivity, ready, index: sample?.pad.index, id: sample?.pad.id,
			...(sample?.pad.steamInput ? { steamInput: sample.pad.steamInput } : {}),
			drive: ready ? 0 - y : 0, turn: ready ? x : 0,
			aimX: ready ? aimX : 0, aimY: ready ? aimY : 0,
			pointDirection: ready && deadZone(length) > .2 ? { x: pointX / length, y: pointY / length } : undefined,
			fire: [ready && pressed(activeBindings['mount-0']), ready && pressed(activeBindings['mount-1']), ready && pressed(activeBindings['mount-2']), ready && pressed(activeBindings['mount-3'])],
			coolant: ready && pressed(activeBindings.coolant), stop: ready && pressed(activeBindings.stop),
			sprintHeld: ready && pressed(activeBindings.sprint),
			sprintPressed: combatEdge(activeBindings.sprint),
			zoom: combatEdge(activeBindings.zoom),
			indicatorInfo: auxiliaryEdge(DPAD_DOWN),
			tacticalMap: auxiliaryEdge(DPAD_UP), squadOrders: auxiliaryEdge(VIEW_BUTTON),
			throttleDecayPressed: auxiliaryEdge(DPAD_LEFT),
			headlightsPressed: auxiliaryEdge(DPAD_RIGHT),
			pause: edge(MENU_BUTTON), confirm: edge(0), back: edge(1), navigate,
			department: edge(4) === edge(5) ? 0 : edge(4) ? -1 : 1,
			page: edge(6) === edge(7) ? 0 : edge(6) ? -1 : 1,
			help: edge(VIEW_BUTTON) || edge(3), discard: edge(2), direction: navigate ? direction : undefined,
			adjust: direction === 'left' || direction === 'right' ? navigate : 0,
			menuX: menuReady ? x : 0,
			menuY: menuReady ? y : 0,
			menuRightX: menuReady ? aimX : 0,
			scroll: menuReady ? aimY : 0,
		};
		previous = new Map(samples.map(function ({ key, buttons, menuButtons, claimButtons, sticks }) { return [key, { buttons, menuButtons, claimButtons, sticks }]; }));
		suspended = false;
		return result;
	};
	return { read, reset, requireNeutral, suspend };
};

// Use an existing Steam Input axis. Require two distinct, predominantly
// lateral strokes through center so ordinary sustained steering never repeats.
export const createBoostGesture = function () {
	let first: { side: -1 | 1; at: number } | undefined;
	let centered = false;
	return {
		reset: function () { first = undefined; centered = false; },
		sample: function (pad: Pick<PadInput, 'turn' | 'drive'>, now: number) {
			const magnitude = Math.hypot(pad.turn, pad.drive);
			if (magnitude < .2) centered = true;
			if (!centered || magnitude < .75) return;
			centered = false;
			if (Math.abs(pad.turn) < .7 || Math.abs(pad.drive) > .45) {
				first = undefined;
				return;
			}
			const side = pad.turn < 0 ? -1 : 1;
			if (first?.side === side && now - first.at < 350) {
				first = undefined;
				return side;
			}
			first = { side, at: now };
			return;
		},
	};
};
