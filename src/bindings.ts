export const ACTIONS = ['forward', 'back', 'left', 'right', 'stop', 'mount-0', 'mount-1', 'mount-2', 'mount-3', 'coolant', 'dash', 'indicator-info', 'sprint', 'headlights'] as const;
export type Action = typeof ACTIONS[number];
export type KeyboardBindings = Record<Action, string[]>;
export const CONTROLLER_ACTIONS = ['stop', 'sprint', 'zoom', 'coolant', 'dash', 'mount-0', 'mount-1', 'mount-2', 'mount-3'] as const;
export const CONTROLLER_BUTTONS = Array.from({ length: 18 }, function (_, index) { return index; }).filter(function (index) { return index !== 9; });
export type ControllerBindings = Record<typeof CONTROLLER_ACTIONS[number], number>;
export const LABELS: Record<Action | keyof ControllerBindings, string> = { forward: 'Increase throttle', back: 'Decrease throttle', left: 'Steer left', right: 'Steer right', stop: 'Stop', sprint: 'Sprint', zoom: 'Cycle zoom', 'mount-0': 'Fire group 1', 'mount-1': 'Fire group 2', 'mount-2': 'Fire group 3', 'mount-3': 'Fire group 4', coolant: 'Vent coolant', dash: 'Dash with boost module', 'indicator-info': 'Toggle battlefield info', headlights: 'Toggle rig lights' };
export const defaultKeyboard = function (): KeyboardBindings { return { forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], stop: ['KeyX'], 'mount-0': ['Space', 'Digit1', 'Mouse0'], 'mount-1': ['KeyE', 'Digit2', 'Mouse2'], 'mount-2': ['KeyQ', 'Digit3', 'Mouse1'], 'mount-3': ['KeyF', 'Digit4', 'Mouse3'], coolant: ['KeyV'], dash: ['Space'], 'indicator-info': ['KeyI'], sprint: ['ShiftLeft'], headlights: ['KeyL'] }; };
export const VIEW_BUTTON = 8;
export const DPAD_UP = 12;
export const DPAD_DOWN = 13;
export const DPAD_LEFT = 14;
export const DPAD_RIGHT = 15;
export const defaultController = function (): ControllerBindings { return { stop: 0, sprint: 10, zoom: 2, 'mount-0': 7, 'mount-1': 6, 'mount-2': 5, 'mount-3': 4, coolant: 3, dash: 1 }; };
export const validKey = function (value: unknown): value is string { return typeof value === 'string' && /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|F[1-9]|F1[0-2]|Numpad[0-9]|Mouse[0-4]|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote)$/.test(value) && !['Escape', 'Enter'].includes(value); };
const object = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
export const parseKeyboard = function (value: unknown): KeyboardBindings {
	const result = defaultKeyboard();
	if (object(value)) for (const action of ACTIONS) { const keys = value[action]; if (Array.isArray(keys) && keys.length <= 8 && keys.every(validKey)) result[action] = keys; }
	// Space doubles as group one on unequipped rigs. Never steal a
	// customized key or the player's only group-one binding.
	if (object(value) && !Array.isArray(value['dash']) && (!result['mount-0'].includes('Space') || result['mount-0'].length === 1
		|| ACTIONS.some(function (action) { return action !== 'dash' && action !== 'mount-0' && result[action].includes('Space'); }))) result.dash = [];
	// Resolve newer shortcuts first so an older profile keeps its existing assignments.
	for (const shortcut of ['headlights', 'sprint', 'indicator-info'] as const) {
		result[shortcut] = result[shortcut].filter(function (key) {
			return !ACTIONS.some(function (action) { return action !== shortcut && result[action].includes(key); });
		});
	}
	return result;
};
export const parseController = function (value: unknown): ControllerBindings {
	const defaults = defaultController();
	const result = { ...defaults };
	if (!object(value)) return result;
	const legacy = !Object.hasOwn(value, 'zoom');
	const isButton = function (button: unknown): button is number { return typeof button === 'number' && CONTROLLER_BUTTONS.includes(button); };
	const savedSprint = isButton(value['sprint']) ? value['sprint'] : value['cruise'];
	for (const action of CONTROLLER_ACTIONS) {
		const button = action === 'sprint' ? savedSprint : value[action];
		// Before zoom was remappable, west was the default stop and south was reserved for zoom.
		if (legacy && (button === 0 || action === 'stop' && button === 2)) continue;
		if (isButton(button)) result[action] = button;
	}
	// Update the previous stock layout without changing customized layouts.
	if (!isButton(value['dash']) && result.coolant === defaults.dash && CONTROLLER_ACTIONS.every(function (action) {
		return action === 'coolant' || result[action] === defaults[action];
	})) result.coolant = defaults.coolant;
	if (!isButton(value['zoom'])) {
		const occupied = CONTROLLER_ACTIONS.filter(function (action) { return action !== 'dash' && action !== 'zoom' && (action !== 'sprint' || isButton(savedSprint)); }).map(function (action) { return result[action]; });
		// Keep a saved custom west-button assignment. Prefer its original zoom button if free.
		if (occupied.includes(result.zoom)) result.zoom = CONTROLLER_BUTTONS.find(function (button) { return !occupied.includes(button); }) ?? result.zoom;
	}
	const occupied = CONTROLLER_ACTIONS.filter(function (action) { return action !== 'sprint' && action !== 'dash'; }).map(function (action) { return result[action]; });
	// Keep existing L3 assignments. Another shipped combat button will be free.
	if (occupied.includes(result.sprint)) result.sprint = Object.values(defaults).find(function (button) { return !occupied.includes(button); }) ?? result.sprint;
	// A custom layout can already use B. Give Dash a free button without moving existing actions.
	occupied.push(result.sprint);
	if (occupied.includes(result.dash)) result.dash = Object.values(defaults).find(function (button) { return !occupied.includes(button); }) ?? result.dash;
	return result;
};
export const keyLabel = function (code: string) { return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Mouse/, 'Mouse '); };
const combatKeyNames: Readonly<Partial<Record<string, string>>> = {
	Mouse0: 'left mouse button', Mouse1: 'middle mouse button', Mouse2: 'right mouse button',
	Mouse3: 'mouse button 4', Mouse4: 'mouse button 5', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift',
};
export const combatKeyLabel = function (code: string) { return combatKeyNames[code] ?? keyLabel(code); };
export const keyboardFireHint = function (keyboard: KeyboardBindings) {
	const labels = (['mount-0', 'mount-1'] as const).flatMap(function (action) {
		const bindings = keyboard[action].filter(function (code) {
			return ACTIONS.find(function (other) { return keyboard[other].includes(code); }) === action;
		});
		const binding = bindings.find(function (code) { return code.startsWith('Mouse'); }) ?? bindings[0];
		return binding ? [combatKeyLabel(binding)] : [];
	});
	return labels.join(' or ') || 'a fire button';
};
export const padLabel = function (button: number) { return ['A / ×', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'Back / Share', 'Start / Options', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide', 'Touchpad'][button] ?? `Button ${button}`; };
