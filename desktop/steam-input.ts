import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { SteamworksSDK } from 'steamworks-ffi-node';
import { steamActions, steamActionSets, type SteamAction } from './steam-input-actions';
import type { SteamInputContext, SteamInputGlyph, SteamPad } from '../src/steam-input';

type Input = Pick<SteamworksSDK['input'], 'getActionSetHandle' | 'getDigitalActionHandle' | 'getAnalogActionHandle' |
	'getConnectedControllers' | 'getGamepadIndexForController' | 'getInputTypeForHandle' | 'activateActionSet' | 'getCurrentActionSet' |
	'getDigitalActionData' | 'getAnalogActionData' | 'getDigitalActionOrigins' | 'getAnalogActionOrigins' |
	'getStringForActionOrigin' | 'getGlyphPNGForActionOrigin' | 'runFrame'>;
type ActionSet = { handle: bigint; actions: readonly (SteamAction & { handle: bigint })[] };
type Glyphs = readonly (SteamInputGlyph | null)[];
type Device = {
	id: string; index: number; context: SteamInputContext; armed: boolean; waitingForNeutral: ReadonlySet<number>;
	lastNativeAt: number; refreshAt: number; glyphs: Glyphs; glyphKey: string;
};

const nativeGrace = 500;
const glyphRefresh = 250;
const maxGlyphBytes = 64 * 1024;
const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const deviceNames = new Map<number, string>([
	[2, 'xbox'], [3, 'xbox'], [5, 'playstation'], [8, 'switch'], [9, 'switch'], [10, 'switch'],
	[12, 'playstation'], [13, 'playstation'], [14, 'steam deck'],
]);
const axis = function (value: number) { return Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0; };
const validHandle = function (value: unknown): bigint | undefined {
	if (typeof value === 'bigint' && value > 0n) return value;
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? BigInt(value) : undefined;
};
const emptyGlyphs = function (): (SteamInputGlyph | null)[] { return Array.from({ length: 18 }, function () { return null; }); };

export const steamLaunchAppId = function (installedId: string, environment: Readonly<NodeJS.ProcessEnv>): number | undefined {
	const launched = environment['SteamAppId'] ?? environment['SteamGameId'];
	return installedId === launched && /^[1-9]\d{0,9}$/.test(installedId) && Number(installedId) <= 0xffffffff ? Number(installedId) : undefined;
};

export const createSteamInputSampler = function (input: Input) {
	const sets = new Map<SteamInputContext, ActionSet>();
	const retryAt = new Map<SteamInputContext, number>();
	const images = new Map<number, { hint: SteamInputGlyph; data?: ArrayBuffer }>();
	let devices = new Map<bigint, Device>();
	let nextDevice = 0;
	const glyphFor = function (origin: number, fallback: string): SteamInputGlyph {
		const known = images.get(origin);
		if (known) return known.hint;
		const label = input.getStringForActionOrigin(origin) || fallback;
		let data: ArrayBuffer | undefined;
		try {
			// The path comes from the Steam client, never from the renderer.
			const path = input.getGlyphPNGForActionOrigin(origin, 0, 0);
			const stat = path && statSync(path);
			if (stat && stat.isFile() && stat.size <= maxGlyphBytes) {
				const bytes = readFileSync(path);
				if (bytes.length <= maxGlyphBytes && bytes.subarray(0, pngHeader.length).equals(pngHeader)) data = Uint8Array.from(bytes).buffer;
			}
		} catch { /* Text remains usable when Steam omits a glyph. */ }
		const hint = data ? { label, origin } : { label };
		images.set(origin, data ? { hint, data } : { hint });
		return hint;
	};
	const readSet = function (context: SteamInputContext, now: number): ActionSet | undefined {
		const cached = sets.get(context);
		if (cached || now < (retryAt.get(context) ?? 0)) return cached;
		const handle = validHandle(input.getActionSetHandle(steamActionSets[context]));
		const actions = steamActions[context].flatMap(function (action) {
			const id = validHandle(action.kind === 'stick' ? input.getAnalogActionHandle(action.name) : input.getDigitalActionHandle(action.name));
			return id === undefined ? [] : [{ ...action, handle: id }];
		});
		if (handle === undefined || actions.length !== steamActions[context].length) {
			retryAt.set(context, now + 100);
			return undefined;
		}
		const set = { handle, actions };
		sets.set(context, set);
		return set;
	};
	const connected = function () {
		return [...new Set(input.getConnectedControllers().flatMap(function (value) { const handle = validHandle(value); return handle === undefined ? [] : [handle]; }))];
	};
	const sample = function (context: SteamInputContext, focused: boolean, now: number): readonly SteamPad[] {
		const set = readSet(context, now);
		if (set) for (const handle of connected()) {
			if (input.getGamepadIndexForController(handle) < 0 && validHandle(input.getCurrentActionSet(handle)) !== set.handle) {
				input.activateActionSet(handle, set.handle);
			}
		}
		input.runFrame(true);
		const live = new Map<bigint, Device>();
		const result: SteamPad[] = [];
		for (const handle of connected()) {
			// Steam already emits gamepad input for this handle. Leave it to
			// Chromium without guessing a match from browser indices or names.
			if (input.getGamepadIndexForController(handle) >= 0) continue;
			const previous = devices.get(handle);
			const sameContext = previous?.context === context;
			const refresh = !sameContext || !previous || now >= previous.refreshAt;
			const newGlyphs = emptyGlyphs();
			const axes = [0, 0, 0, 0];
			const buttons = Array.from({ length: 16 }, function (): GamepadButton { return { value: 0, pressed: false, touched: false }; });
			const waiting = new Set(sameContext ? previous.waitingForNeutral : steamActions[context].map(function (action) { return action.slot; }));
			const setActive = set && validHandle(input.getCurrentActionSet(handle)) === set.handle;
			let neutral = true;
			let usable = false;
			if (setActive) for (const action of set.actions) {
				if (refresh) {
					const origins = action.kind === 'stick' ? input.getAnalogActionOrigins(handle, set.handle, action.handle)
						: input.getDigitalActionOrigins(handle, set.handle, action.handle);
					const origin = origins.find(function (candidate) { return Number.isSafeInteger(candidate) && candidate > 0; });
					if (origin !== undefined) newGlyphs[action.slot] = glyphFor(origin, action.label);
				}
				const bound = Boolean((refresh ? newGlyphs : previous.glyphs)[action.slot]);
				const canSample = function (active: boolean, released: boolean) {
					if (!active || !bound) { waiting.add(action.slot); return false; }
					usable = true;
					neutral &&= released;
					// An inactive action is not a release. Gate only that action
					// until Steam reports neutral again, leaving other actions live.
					if (!focused) waiting.add(action.slot);
					else if (released) waiting.delete(action.slot);
					return !waiting.has(action.slot);
				};
				if (action.kind === 'stick') {
					const data = input.getAnalogActionData(handle, action.handle);
					const x = axis(data.x); const y = -axis(data.y);
					if (canSample(data.active, Math.abs(x) <= .18 && Math.abs(y) <= .18)) {
						const offset = (action.slot - 16) * 2;
						axes[offset] = x; axes[offset + 1] = y;
					}
				} else {
					const data = input.getDigitalActionData(handle, action.handle);
					if (canSample(data.active, !data.state) && data.state) buttons[action.slot] = { value: 1, pressed: true, touched: true };
				}
			}
			else for (const action of steamActions[context]) waiting.add(action.slot);
			if (!usable && (!previous || now - previous.lastNativeAt >= nativeGrace)) continue;
			const index = previous?.index ?? --nextDevice;
			const glyphs = refresh ? newGlyphs : previous.glyphs;
			const armed = usable && focused && (sameContext && previous.armed || neutral);
			const device = {
				index, id: previous?.id ?? `steam-input:${deviceNames.get(input.getInputTypeForHandle(handle)) ?? 'generic'}:${-index}`,
				context, armed, waitingForNeutral: waiting, glyphs, glyphKey: refresh ? JSON.stringify(glyphs) : previous.glyphKey,
				lastNativeAt: usable ? now : previous?.lastNativeAt ?? now, refreshAt: refresh ? now + glyphRefresh : previous.refreshAt,
			};
			live.set(handle, device);
			result.push({ id: device.id, index, connected: true, mapping: 'standard', axes, buttons,
				steamInput: { context, ready: armed, glyphs, glyphKey: device.glyphKey } });
		}
		devices = live;
		return result;
	};
	const glyph = function (path: string): ArrayBuffer | undefined {
		const match = /^steam-glyphs\/(\d+)\.png$/.exec(path);
		return match ? images.get(Number(match[1]))?.data : undefined;
	};
	return { sample, glyph };
};

export const openSteamInput = async function (resources: string, environment: Readonly<NodeJS.ProcessEnv>, override: boolean) {
	const path = join(resources, 'steam-input');
	let installedId: string;
	try { installedId = readFileSync(join(path, 'app-id'), 'utf8').trim(); } catch { return undefined; }
	const appId = steamLaunchAppId(installedId, environment);
	if (!appId) return undefined;
	const { SteamworksSDK: SDK } = await import('steamworks-ffi-node');
	const steam = SDK.getInstance();
	steam.setSdkPath(join(path, 'sdk'));
	if (!steam.init({ appId })) return undefined;
	try {
		if (override && !steam.input.setInputActionManifestFilePath(join(path, 'game_actions.vdf'))) throw new Error('Steam rejected the local action manifest.');
		if (!steam.input.init(true)) throw new Error('ISteamInput initialization failed.');
	} catch (error) {
		steam.shutdown();
		throw error;
	}
	const sampler = createSteamInputSampler(steam.input);
	const sample = function (context: SteamInputContext, focused: boolean, now: number) {
		steam.runCallbacks();
		return sampler.sample(context, focused, now);
	};
	const close = function () { try { steam.input.shutdown(); } finally { steam.shutdown(); } };
	return { sample, glyph: sampler.glyph, close };
};
