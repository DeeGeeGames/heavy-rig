import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopControls } from '../src/desktop';

const controls: DesktopControls = { quit: function () { ipcRenderer.send('heavy-rig:quit'); } };
contextBridge.exposeInMainWorld('heavyRigDesktop', controls);
