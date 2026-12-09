import { defaultController, DPAD_DOWN, DPAD_LEFT, DPAD_RIGHT, DPAD_UP, VIEW_BUTTON } from '../src/bindings';
import type { SteamInputContext } from '../src/steam-input';

export const steamActionSets = { menu: 'Menu', gameplay: 'Gameplay' } as const;
export type SteamAction = Readonly<{ name: string; label: string; slot: number; kind: 'button' | 'stick' }>;

const button = function (name: string, label: string, slot: number): SteamAction { return { name, label, slot, kind: 'button' }; };
const stick = function (name: string, label: string, slot: number): SteamAction { return { name, label, slot, kind: 'stick' }; };
const bindings = defaultController();

// Slots are internal logical inputs, not physical Steam bindings. They let the
// native controller use the existing input edges, deadzones and ownership.
export const steamActions: Readonly<Record<SteamInputContext, readonly SteamAction[]>> = {
	menu: [
		button('menu_select', 'Select', 0), button('menu_back', 'Back', 1),
		button('menu_discard', 'Discard draft', 2), button('menu_handbook', 'Pilot Handbook', VIEW_BUTTON),
		button('menu_previous_department', 'Previous department', 4), button('menu_next_department', 'Next department', 5),
		button('menu_previous_page', 'Previous page', 6), button('menu_next_page', 'Next page', 7),
		button('menu_pause', 'Game Menu / Resume', 9),
		button('menu_up', 'Navigate up', DPAD_UP), button('menu_down', 'Navigate down', DPAD_DOWN),
		button('menu_left', 'Navigate left', DPAD_LEFT), button('menu_right', 'Navigate right', DPAD_RIGHT),
		stick('menu_navigate', 'Navigate / Move map cursor', 16), stick('menu_scroll', 'Scroll / Turn preview / Zoom map', 17),
	],
	gameplay: [
		button('game_stop', 'Stop / Continue drill', bindings.stop), button('game_coolant', 'Vent coolant', bindings.coolant),
		button('game_zoom', 'Cycle zoom', bindings.zoom), button('game_sprint', 'Sprint', bindings.sprint),
		button('game_target_nearest', 'Target closest', bindings['target-nearest']), button('game_target_next', 'Target next', bindings['target-next']),
		button('game_fire_one', 'Fire weapon 1', bindings['mount-0']), button('game_fire_two', 'Fire weapon 2', bindings['mount-1']),
		button('game_fire_three', 'Fire weapon 3', bindings['mount-2']), button('game_fire_four', 'Fire weapon 4', bindings['mount-3']),
		button('game_pause', 'Pause', 9), button('game_squad_orders', 'Squad orders', VIEW_BUTTON),
		button('game_map', 'Toggle tactical map', DPAD_UP), button('game_battlefield_info', 'Toggle battlefield info', DPAD_DOWN),
		button('game_throttle_decay', 'Toggle throttle decay', DPAD_LEFT), button('game_lights', 'Toggle rig lights', DPAD_RIGHT),
		stick('game_drive', 'Drive', 16), stick('game_aim', 'Aim torso', 17),
	],
};
