export type SteamInputContext = 'menu' | 'gameplay';
export interface SteamInputGlyph { readonly label: string; readonly origin?: number }
export interface SteamPadInfo {
	readonly context: SteamInputContext;
	readonly ready: boolean;
	readonly glyphs: readonly (SteamInputGlyph | null)[];
	readonly glyphKey: string;
}
export interface SteamPad {
	readonly id: string;
	readonly index: number;
	readonly mapping: 'standard';
	readonly connected: true;
	readonly axes: readonly number[];
	readonly buttons: readonly GamepadButton[];
	readonly steamInput: SteamPadInfo;
}
export interface SteamInputFrame { readonly revision: number; readonly pads: readonly SteamPad[] }

const isList = function (value: unknown): value is readonly unknown[] { return Array.isArray(value); };
const isButton = function (value: unknown): value is GamepadButton {
	return typeof value === 'object' && value !== null && 'pressed' in value && typeof value.pressed === 'boolean'
		&& 'touched' in value && typeof value.touched === 'boolean' && 'value' in value && typeof value.value === 'number' && Number.isFinite(value.value);
};
const isGlyph = function (value: unknown): value is SteamInputGlyph | null {
	return value === null || (typeof value === 'object' && value !== null && 'label' in value && typeof value.label === 'string'
		&& (!('origin' in value) || (typeof value.origin === 'number' && Number.isSafeInteger(value.origin) && value.origin > 0)));
};
const isInfo = function (value: unknown): value is SteamPadInfo {
	return typeof value === 'object' && value !== null && 'context' in value && (value.context === 'menu' || value.context === 'gameplay')
		&& 'ready' in value && typeof value.ready === 'boolean' && 'glyphKey' in value && typeof value.glyphKey === 'string'
		&& 'glyphs' in value && isList(value.glyphs) && value.glyphs.length === 18 && value.glyphs.every(isGlyph);
};
const isPad = function (value: unknown): value is SteamPad {
	return typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string'
		&& 'index' in value && typeof value.index === 'number' && Number.isSafeInteger(value.index) && value.index < 0
		&& 'mapping' in value && value.mapping === 'standard' && 'connected' in value && value.connected === true
		&& 'axes' in value && isList(value.axes) && value.axes.length === 4 && value.axes.every(function (axis) { return typeof axis === 'number' && Number.isFinite(axis); })
		&& 'buttons' in value && isList(value.buttons) && value.buttons.length === 16 && value.buttons.every(isButton)
		&& 'steamInput' in value && isInfo(value.steamInput);
};
export const isSteamInputFrame = function (value: unknown): value is SteamInputFrame {
	return typeof value === 'object' && value !== null && 'revision' in value && typeof value.revision === 'number' && Number.isSafeInteger(value.revision)
		&& 'pads' in value && isList(value.pads) && value.pads.length <= 16 && value.pads.every(isPad);
};
