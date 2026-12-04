import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopControls } from '../src/desktop';

const controls: DesktopControls = {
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
};
contextBridge.exposeInMainWorld('heavyRigDesktop', controls);
