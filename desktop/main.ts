import { app, BrowserWindow, ipcMain, net, protocol } from 'electron';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gameAssetPath, gameScheme, gameUrl } from './game-url';

declare const HEAVY_RIG_REVISION: string;

const appPath = app.getAppPath();
const renderer = join(appPath, 'game');
const profileOverride = app.commandLine.getSwitchValue('user-data-dir');
const userData = profileOverride ? resolve(profileOverride) : join(app.getPath('appData'), 'heavy-rig');
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);
const displayPreference = join(userData, 'display-mode');
const preferredFullscreen = function () {
	try {
		const mode = readFileSync(displayPreference, 'utf8').trim();
		if (mode === 'fullscreen' || mode === 'windowed') return mode === 'fullscreen';
	} catch { /* An absent or unreadable preference leaves the launch defaults intact. */ }
	return process.env['SteamDeck'] === '1';
};

protocol.registerSchemesAsPrivileged([{
	scheme: gameScheme,
	privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

const csp = [
	"default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "font-src 'self' data:",
	"img-src 'self' data: blob:", "connect-src 'self' data: blob:", "media-src 'self' data: blob:",
	"object-src 'none'", "base-uri 'none'", "frame-src 'none'", "form-action 'none'",
].join('; ');

const assetUrls = new Map<string, string>();
const indexAssets = function (directory: string, prefix = '') {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const key = prefix + entry.name;
		const path = join(directory, entry.name);
		if (entry.isDirectory()) indexAssets(path, key + '/');
		else if (entry.isFile()) assetUrls.set(key, pathToFileURL(path).href);
	}
};

const loadAsset = async function (request: Request): Promise<Response> {
	const path = gameAssetPath(request.url);
	const asset = path && assetUrls.get(path);
	if (!asset || (request.method !== 'GET' && request.method !== 'HEAD')) return new Response(null, { status: 404 });
	try {
		const response = await net.fetch(asset, { method: request.method });
		if (path !== 'index.html') return response;
		const headers = new Headers(response.headers);
		headers.set('Content-Security-Policy', csp);
		return new Response(response.body, { status: response.status, headers });
	} catch {
		return new Response(null, { status: 404 });
	}
};

if (!app.requestSingleInstanceLock()) {
	app.quit();
} else {
	app.on('second-instance', function () {
		const window = BrowserWindow.getAllWindows()[0];
		if (window?.isMinimized()) window.restore();
		window?.focus();
	});
	app.on('window-all-closed', function () { app.quit(); });

	void app.whenReady().then(async function () {
		indexAssets(renderer);
		protocol.handle(gameScheme, loadAsset);
		if (process.platform === 'win32') app.setAppUserModelId('com.deegeegames.heavyrig');
		const inputDiagnostics = process.env['HEAVY_RIG_INPUT_DIAGNOSTICS'] === '1';
		const window = new BrowserWindow({
			width: 1280, height: 800,
			title: 'Heavy Rig',
			icon: join(renderer, 'brand', 'heavy-rig.png'),
			backgroundColor: '#181c1a',
			fullscreen: process.argv.includes('--fullscreen') || preferredFullscreen(),
			show: false,
			webPreferences: {
				preload: join(appPath, 'preload.cjs'),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				additionalArguments: inputDiagnostics ? ['--heavy-rig-input-diagnostics'] : [],
				// Native play, including controller-only boot, has no browser audio gate.
				autoplayPolicy: 'no-user-gesture-required',
			},
		});
		window.removeMenu();
		window.webContents.setWindowOpenHandler(function () { return { action: 'deny' }; });
		window.webContents.on('will-navigate', function (event, url) {
			if (url !== gameUrl) event.preventDefault();
		});
		let requestedFullscreen: boolean | undefined;
		const toggleFullscreen = function () {
			requestedFullscreen = !window.isFullScreen();
			window.setFullScreen(requestedFullscreen);
		};
		const fullscreenChanged = function (active: boolean) {
			if (active === requestedFullscreen) {
				requestedFullscreen = undefined;
				try {
					writeFileSync(displayPreference, active ? 'fullscreen' : 'windowed');
				} catch (error) {
					console.warn('Could not save Heavy Rig display mode.', error);
				}
			}
			window.webContents.send('heavy-rig:fullscreen-changed', active);
		};
		window.on('enter-full-screen', function () { fullscreenChanged(true); });
		window.on('leave-full-screen', function () { fullscreenChanged(false); });
		window.webContents.on('before-input-event', function (event, input) {
			if (input.key !== 'F11') return;
			event.preventDefault();
			if (input.type === 'keyDown' && !input.isAutoRepeat) toggleFullscreen();
		});
		const fromGame = function (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) {
			const frame = event.senderFrame;
			return event.sender === window.webContents && frame?.parent === null && frame.url === gameUrl;
		};
		ipcMain.handle('heavy-rig:get-fullscreen', function (event) {
			return fromGame(event) ? window.isFullScreen() : undefined;
		});
		ipcMain.on('heavy-rig:toggle-fullscreen', function (event) {
			if (fromGame(event)) toggleFullscreen();
		});
		ipcMain.on('heavy-rig:quit', function (event) {
			if (fromGame(event)) app.quit();
		});
		if (inputDiagnostics) {
			let remaining = 4 * 1024 * 1024;
			console.log('[controller-input] ' + JSON.stringify({
				event: 'session', revision: HEAVY_RIG_REVISION, platform: process.platform,
				deck: process.env['SteamDeck'] === '1', electron: process.versions.electron,
			}));
			ipcMain.on('heavy-rig:controller-input', function (event, sample: unknown) {
				if (!remaining || !fromGame(event) || typeof sample !== 'string' || sample.length > 16 * 1024 || /[\r\n]/.test(sample)) return;
				const line = '[controller-input] ' + sample;
				const bytes = Buffer.byteLength(line) + 1;
				if (remaining < bytes) {
					remaining = 0;
					console.log('[controller-input] {"event":"sample-limit"}');
					return;
				}
				remaining -= bytes;
				console.log(line);
			});
		}
		window.once('ready-to-show', function () { window.show(); });
		await window.loadURL(gameUrl);
	}).catch(function (error: unknown) {
		console.error('Could not start Heavy Rig.', error);
		app.exit(1);
	});
}
