import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopControls } from '../src/desktop';
import { isSteamInputFrame, type SteamInputContext, type SteamInputFrame } from '../src/steam-input';
import type { SteamCompanySaves } from '../src/steam-company-saves';

declare const HEAVY_RIG_DEMO: boolean;

const steamCompanySaves: SteamCompanySaves = {
	read: function (slot) {
		const result: unknown = ipcRenderer.sendSync('heavy-rig:steam-company', 'read', slot);
		if (result && typeof result === 'object' && 'status' in result) {
			if (result.status === 'rejected' && 'revision' in result && typeof result.revision === 'string') return { status: 'rejected', revision: result.revision };
			if (result.status === 'ready' && 'token' in result && (result.token === null || typeof result.token === 'string')) {
				return { status: 'ready', token: result.token };
			}
		}
		return { status: 'unavailable' };
	},
	write: function (slot, expected, next, replaceRejected) {
		const result: unknown = ipcRenderer.sendSync('heavy-rig:steam-company', 'write', slot, expected, next, replaceRejected);
		return result === 'saved' || result === 'conflict' ? result : 'unavailable';
	},
	needsMigration: function () { return ipcRenderer.sendSync('heavy-rig:steam-company', 'needs-migration') === true; },
	migrate: function (legacy) { ipcRenderer.sendSync('heavy-rig:steam-company', 'migrate', legacy); },
};

const steamInput = function (): NonNullable<DesktopControls['steamInput']> {
	let frame: SteamInputFrame = { revision: 0, pads: [] };
	let receivedAt = -Infinity;
	let context: SteamInputContext | undefined;
	let revision = 0;
	ipcRenderer.on('heavy-rig:steam-pads', function (_event, value: unknown) {
		if (!isSteamInputFrame(value) || value.revision !== revision) return;
		frame = value;
		receivedAt = performance.now();
	});
	return {
		snapshot: function (next) {
			if (next !== 'menu' && next !== 'gameplay') return [];
			if (next !== context) {
				context = next;
				ipcRenderer.send('heavy-rig:steam-context', context, ++revision);
			}
			if (performance.now() - receivedAt > 500) return [];
			// Preserve ownership during the IPC round-trip, but do not let a
			// sample from the previous action set arm or activate anything.
			return frame.revision === revision ? frame.pads : frame.pads.map(function (pad) {
				return { ...pad, steamInput: { ...pad.steamInput, ready: false } };
			});
		},
	};
};

const controls: DesktopControls = {
	demo: HEAVY_RIG_DEMO,
	quit: function () { ipcRenderer.send('heavy-rig:quit'); },
	getFullscreen: async function () {
		const active: unknown = await ipcRenderer.invoke('heavy-rig:get-fullscreen');
		if (typeof active !== 'boolean') throw new Error('Missing desktop fullscreen state');
		return active;
	},
	toggleFullscreen: function () { ipcRenderer.send('heavy-rig:toggle-fullscreen'); },
	onFullscreenChanged: function (listener) {
		const update = function (_event: Electron.IpcRendererEvent, active: unknown) {
			if (typeof active === 'boolean') listener(active);
		};
		ipcRenderer.on('heavy-rig:fullscreen-changed', update);
		return function () { ipcRenderer.removeListener('heavy-rig:fullscreen-changed', update); };
	},
	...(process.argv.includes('--heavy-rig-input-diagnostics') ? {
		reportControllerInput: function (sample: string) { ipcRenderer.send('heavy-rig:controller-input', sample); },
	} : {}),
	...(process.argv.includes('--heavy-rig-steam-keyboard') ? {
		steamKeyboard: {
			show: function (x, y, width, height) {
				return ipcRenderer.sendSync('heavy-rig:steam-keyboard', x, y, width, height) === true;
			},
			dismiss: function () { ipcRenderer.send('heavy-rig:dismiss-keyboard'); },
		},
	} : {}),
	...(process.argv.includes('--heavy-rig-steam-input') ? { steamInput: steamInput() } : {}),
	...(process.argv.includes('--heavy-rig-steam-saves') ? { steamCompanySaves } : {}),
};
contextBridge.exposeInMainWorld('heavyRigDesktop', controls);
