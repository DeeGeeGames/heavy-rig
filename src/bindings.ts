export const ACTIONS = ['forward', 'back', 'left', 'right', 'stop', 'mount-0', 'mount-1', 'mount-2', 'mount-3', 'coolant', 'target-nearest', 'target-next', 'indicator-info', 'sprint'] as const;
export type Action = typeof ACTIONS[number];
export type KeyboardBindings = Record<Action, string[]>;
export const CONTROLLER_ACTIONS = ['target-nearest', 'target-next', 'stop', 'sprint', 'zoom', 'coolant', 'mount-0', 'mount-1', 'mount-2', 'mount-3'] as const;
export const CONTROLLER_BUTTONS = Array.from({ length: 18 }, function (_, index) { return index; }).filter(function (index) { return index !== 9; });
export type ControllerBindings = Record<typeof CONTROLLER_ACTIONS[number], number>;
export const LABELS: Record<Action | keyof ControllerBindings, string> = { forward: 'Increase throttle', back: 'Decrease throttle', left: 'Steer left', right: 'Steer right', stop: 'Stop', sprint: 'Sprint', zoom: 'Cycle zoom', 'mount-0': 'Mount 1', 'mount-1': 'Mount 2', 'mount-2': 'Mount 3', 'mount-3': 'Mount 4', coolant: 'Vent coolant', 'target-nearest': 'Target closest', 'target-next': 'Target next', 'indicator-info': 'Toggle battlefield labels' };
export const defaultKeyboard = function (): KeyboardBindings { return { forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], stop: ['KeyX'], 'mount-0': ['Space', 'Digit1', 'Mouse0'], 'mount-1': ['KeyE', 'Digit2', 'Mouse2'], 'mount-2': ['KeyQ', 'Digit3', 'Mouse1'], 'mount-3': ['KeyF', 'Digit4', 'Mouse3'], coolant: ['KeyV'], 'target-nearest': ['KeyT'], 'target-next': ['Tab'], 'indicator-info': ['KeyI'], sprint: ['ShiftLeft'] }; };
export const VIEW_BUTTON = 8;
export const DPAD_UP = 12;
export const DPAD_DOWN = 13;
export const DPAD_LEFT = 14;
export const defaultController = function (): ControllerBindings { return { stop: 0, sprint: 10, zoom: 2, 'mount-0': 7, 'mount-1': 6, 'mount-2': 5, 'mount-3': 4, coolant: 1, 'target-nearest': 11, 'target-next': 3 }; };
export const validKey = function (value: unknown): value is string { return typeof value === 'string' && /^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|F[1-9]|F1[0-2]|Numpad[0-9]|Mouse[0-4]|Tab|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote)$/.test(value) && !['Escape', 'Enter'].includes(value); };
const object = function (value: unknown): value is Record<string, unknown> { return typeof value === 'object' && value !== null && !Array.isArray(value); };
export const parseKeyboard = function (value: unknown): KeyboardBindings {
	const result = defaultKeyboard();
	if (object(value)) for (const action of ACTIONS) { const keys = value[action]; if (Array.isArray(keys) && keys.length <= 8 && keys.every(validKey)) result[action] = keys; }
	// Do not take an existing Shift assignment when adding Sprint to a profile.
	result.sprint = result.sprint.filter(function (key) {
		return !ACTIONS.some(function (action) { return action !== 'sprint' && result[action].includes(key); });
	});
	// Existing bindings take precedence when adding the new shortcut to a saved profile.
	result['indicator-info'] = result['indicator-info'].filter(function (key) {
		return !ACTIONS.some(function (action) { return action !== 'indicator-info' && result[action].includes(key); });
	});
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
	if (!isButton(value['zoom'])) {
		const occupied = CONTROLLER_ACTIONS.filter(function (action) { return action !== 'zoom' && (action !== 'sprint' || isButton(savedSprint)); }).map(function (action) { return result[action]; });
		// Keep a saved custom west-button assignment. Prefer its original zoom button if free.
		if (occupied.includes(result.zoom)) result.zoom = CONTROLLER_BUTTONS.find(function (button) { return !occupied.includes(button); }) ?? result.zoom;
	}
	const occupied = CONTROLLER_ACTIONS.filter(function (action) { return action !== 'sprint'; }).map(function (action) { return result[action]; });
	// Keep existing L3 assignments. Another shipped combat button will be free.
	if (occupied.includes(result.sprint)) result.sprint = Object.values(defaults).find(function (button) { return !occupied.includes(button); }) ?? result.sprint;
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
	return labels.join(' or ') || 'a weapon button';
};
export const padLabel = function (button: number) { return ['A / ×', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2', 'Back / Share', 'Start / Options', 'Left stick press', 'Right stick press', 'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide', 'Touchpad'][button] ?? `Button ${button}`; };
