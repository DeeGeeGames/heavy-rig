import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopControls } from '../src/desktop';

const controls: DesktopControls = {
	quit: function () { ipcRenderer.send('heavy-rig:quit'); },
	...(process.argv.includes('--heavy-rig-input-diagnostics') ? {
		reportControllerInput: function (sample: string) { ipcRenderer.send('heavy-rig:controller-input', sample); },
	} : {}),
};
contextBridge.exposeInMainWorld('heavyRigDesktop', controls);
