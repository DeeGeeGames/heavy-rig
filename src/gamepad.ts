import { defaultController, INDICATOR_INFO_BUTTON, type ControllerBindings } from './bindings';
import type { FireInputs } from './arsenal';

export type GamepadSnapshot = Pick<Gamepad, 'axes' | 'buttons' | 'connected' | 'index' | 'mapping' | 'id'>;
export const MENU_BUTTON = 9;
const TAKEOVER_HOLD_MS = 650;
export interface PadInput {
	connected: boolean;
	available: boolean;
	lost: boolean;
	claimed: boolean;
	takeoverAvailable: boolean;
	tookOver: boolean;
	activity: boolean;
	promptActivity: boolean;
	ready: boolean;
	index: number | undefined;
	id: string | undefined;
	drive: number;
	turn: number;
	aimX: number;
	aimY: number;
	fire: FireInputs;
	coolant: boolean;
	stop: boolean;
	toggleCruise: boolean;
	zoom: boolean;
	targetNearest: boolean;
	targetNext: boolean;
	indicatorInfo: boolean;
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
const pressedMenuButtons = function (gamepadButtons: readonly GamepadButton[], previous: ReadonlySet<number> | undefined) {
	const buttons = new Set<number>();
	gamepadButtons.forEach(function (button, index) {
		// Analog triggers must release well below their press threshold before
		// navigating again. Combat retains its existing sampling threshold.
		const threshold = index === 6 || index === 7 ? previous?.has(index) ? .2 : .55 : .35;
		if (button.pressed || button.value > threshold) buttons.add(index);
	});
	return buttons;
};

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
	let previous = new Map<string, ReadonlySet<number>>();
	let previousMenu = new Map<string, ReadonlySet<number>>();
	let owner: string | undefined;
	let navigation: PadInput['direction'];
	let repeatAt = 0;
	let promptAxes: readonly number[] | undefined;
	let gameplayReady = false;
	let menuReady = true;
	let hasClaimed = false;
	let suspended = false;
	let takeoverHolds = new Map<string, number>();
	let waitingForTakeoverRelease = false;
	const requireNeutral = function () { gameplayReady = false; menuReady = false; navigation = undefined; takeoverHolds.clear(); };
	const suspend = function () { previous.clear(); previousMenu.clear(); promptAxes = undefined; suspended = true; requireNeutral(); };
	const reset = function () { suspend(); owner = undefined; hasClaimed = false; repeatAt = 0; waitingForTakeoverRelease = false; };
	const read = function (pads: readonly (GamepadSnapshot | null)[], now: number, bindings: ControllerBindings = defaultController(), allowTakeover = false, stickDirections = true): PadInput {
		// Interpret browser indices using the standard layout, including pads
		// that expose compatible inputs with an empty mapping.
		const connected = pads.filter(function (candidate): candidate is GamepadSnapshot { return candidate !== null && candidate.connected; });
		const samples = connected.map(function (pad) {
			const key = identity(pad);
			const buttons = pad.buttons;
			return { pad, key, buttons: pressedButtons(buttons), menuButtons: pressedMenuButtons(buttons, previousMenu.get(key)) };
		});
		let sample = samples.find(function (candidate) { return candidate.key === owner; });
		const lost = owner !== undefined && !sample;
		const takeoverAvailable = allowTakeover && Boolean(sample) && samples.length > 1;
		let tookOver = false;
		let claimed = false;
		if (lost) { owner = undefined; promptAxes = undefined; waitingForTakeoverRelease = false; requireNeutral(); }
		if (takeoverAvailable && !suspended) {
			const holds = new Map<string, number>();
			for (const candidate of samples) {
				if (candidate.key === owner || candidate.buttons.size !== 1 || !candidate.buttons.has(MENU_BUTTON)) continue;
				const before = previous.get(candidate.key);
				const start = takeoverHolds.get(candidate.key) ?? (before && !before.has(MENU_BUTTON) ? now : undefined);
				if (start === undefined) continue;
				if (now - start >= TAKEOVER_HOLD_MS) { sample = candidate; tookOver = true; break; }
				holds.set(candidate.key, start);
			}
			takeoverHolds = holds;
		} else takeoverHolds.clear();
		// The browser may first expose a pad while its activation button is held.
		// Consume that press on startup. After a loss or suspension, require a
		// fresh edge so controllers held during the interruption cannot take over.
		if (!owner && !lost) {
			sample = samples.find(function (candidate) {
				const before = previous.get(candidate.key);
				return before === undefined ? !hasClaimed && !suspended && candidate.buttons.size > 0
					: [...candidate.buttons].some(function (button) { return !before.has(button); });
			});
		}
		if (sample && (tookOver || !owner)) {
			owner = sample.key; claimed = true; hasClaimed = true; repeatAt = 0; requireNeutral();
			waitingForTakeoverRelease = tookOver;
		}
		const buttons = sample?.buttons ?? new Set<number>();
		const before = sample ? previous.get(sample.key) : undefined;
		const menuBefore = sample ? previousMenu.get(sample.key) : undefined;
		const pressed = function (button: number) { return buttons.has(button); };
		const menuPressed = function (button: number) { return sample?.menuButtons.has(button) ?? false; };
		const edge = function (button: number) { return menuReady && !claimed && menuBefore !== undefined && menuPressed(button) && !menuBefore.has(button); };
		const x = deadZone(sample?.pad.axes[0] ?? 0); const y = deadZone(sample?.pad.axes[1] ?? 0);
		const aimX = deadZone(sample?.pad.axes[2] ?? 0); const aimY = deadZone(sample?.pad.axes[3] ?? 0);
		const up = pressed(12); const down = pressed(13); const left = pressed(14); const right = pressed(15);
		const drive = -y || Number(up) - Number(down);
		const turn = x || Number(right) - Number(left);
		const axes = [x, y, aimX, aimY];
		// Compare against the last meaningful sample, allowing a slow stick move
		// to accumulate without letting a held control steal keyboard prompts.
		const axesChanged = axes.some(function (value, index) { return Math.abs(value - (promptAxes?.[index] ?? 0)) >= .15; });
		const promptActivity = Boolean(sample) && (claimed || before !== undefined && (
			[...buttons].some(function (button) { return !before.has(button); }) || axesChanged && axes.some(function (value) { return value !== 0; })
		));
		if (!sample) promptAxes = undefined;
		else if (claimed || before === undefined || axesChanged || axes.every(function (value) { return value === 0; })) promptAxes = axes;
		const movementNeutral = x === 0 && y === 0 && aimX === 0 && aimY === 0 && !up && !down && !left && !right;
		const boundButtons = Object.values(bindings);
		if (!pressed(MENU_BUTTON)) waitingForTakeoverRelease = false;
		const neutral = movementNeutral && !boundButtons.some(pressed) && !pressed(INDICATOR_INFO_BUTTON) && !waitingForTakeoverRelease;
		if (sample && !claimed && neutral) gameplayReady = true;
		if (sample && !claimed && movementNeutral && ![0, 1, 2, 3, 4, 5, 6, 7, MENU_BUTTON].some(menuPressed)) menuReady = true;
		const direction = up || down || left || right
			? menuDirection(Number(right) - Number(left), Number(down) - Number(up), navigation)
			: stickDirections ? menuDirection(x, y, navigation) : undefined;
		let navigate = 0;
		if (menuReady && !claimed && direction && (navigation !== direction || now >= repeatAt)) { navigate = direction === 'up' || direction === 'left' ? -1 : 1; repeatAt = now + (navigation === direction ? 160 : 400); }
		navigation = direction;
		const ready = gameplayReady && !claimed;
		const combatEdge = function (button: number) { return ready && before !== undefined && pressed(button) && !before.has(button); };
		const result: PadInput = {
			connected: Boolean(sample), available: connected.length > 0, lost, claimed, takeoverAvailable, tookOver,
			activity: Boolean(sample) && (claimed || buttons.size > 0 || x !== 0 || y !== 0 || aimX !== 0 || aimY !== 0), promptActivity, ready, index: sample?.pad.index, id: sample?.pad.id,
			drive: ready ? drive : 0, turn: ready ? turn : 0,
			aimX: ready ? aimX : 0, aimY: ready ? aimY : 0,
			fire: [ready && pressed(bindings['mount-0']), ready && pressed(bindings['mount-1']), ready && pressed(bindings['mount-2']), ready && pressed(bindings['mount-3'])],
			coolant: ready && pressed(bindings.coolant), stop: ready && pressed(bindings.stop),
			toggleCruise: combatEdge(bindings.cruise),
			zoom: combatEdge(bindings.zoom),
			targetNearest: combatEdge(bindings['target-nearest']),
			targetNext: combatEdge(bindings['target-next']),
			indicatorInfo: !boundButtons.includes(INDICATOR_INFO_BUTTON) && combatEdge(INDICATOR_INFO_BUTTON),
			pause: edge(MENU_BUTTON), confirm: edge(0), back: edge(1), navigate,
			department: edge(4) === edge(5) ? 0 : edge(4) ? -1 : 1,
			page: edge(6) === edge(7) ? 0 : edge(6) ? -1 : 1,
			help: edge(3), discard: edge(2), direction: navigate ? direction : undefined,
			adjust: direction === 'left' || direction === 'right' ? navigate : 0,
			menuX: claimed || !menuReady ? 0 : x,
			menuY: claimed || !menuReady ? 0 : y,
			scroll: claimed || !menuReady ? 0 : aimY,
		};
		previous = new Map(samples.map(function (candidate) { return [candidate.key, candidate.buttons]; }));
		previousMenu = new Map(samples.map(function (candidate) { return [candidate.key, candidate.menuButtons]; }));
		suspended = false;
		return result;
	};
	return { read, reset, requireNeutral, suspend };
};

export const createGamepadCruise = function () {
	let enabled = false;
	const neutral = { drive: 0, turn: 0 } as const;
	let demand: Readonly<{ drive: number; turn: number }> = neutral;
	const reset = function () { enabled = false; demand = neutral; };
	const sample = function ({ drive, turn, toggleCruise }: Pick<PadInput, 'drive' | 'turn' | 'toggleCruise'>, available: boolean, stop: boolean) {
		if (!available || stop) reset();
		else if (toggleCruise) {
			if (enabled) reset();
			else enabled = true;
		}
		if (!enabled) return { drive, turn };
		if (drive !== 0 || turn !== 0) demand = { drive, turn };
		return demand;
	};
	return { sample, reset, get enabled() { return enabled; } };
};
