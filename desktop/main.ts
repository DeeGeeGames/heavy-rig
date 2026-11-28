import { app, BrowserWindow, ipcMain, net, protocol } from 'electron';
import { mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gameAssetPath, gameScheme, gameUrl } from './game-url';

const appPath = app.getAppPath();
const renderer = join(appPath, 'game');
const profileOverride = app.commandLine.getSwitchValue('user-data-dir');
const userData = profileOverride ? resolve(profileOverride) : join(app.getPath('appData'), 'heavy-rig');
mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);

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
		const window = new BrowserWindow({
			width: 1280, height: 800,
			title: 'Heavy Rig',
			icon: join(renderer, 'brand', 'heavy-rig.png'),
			backgroundColor: '#181c1a',
			fullscreen: process.argv.includes('--fullscreen') || process.env['SteamDeck'] === '1',
			show: false,
			webPreferences: {
				preload: join(appPath, 'preload.cjs'),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				// Native play, including controller-only boot, has no browser audio gate.
				autoplayPolicy: 'no-user-gesture-required',
			},
		});
		window.removeMenu();
		window.webContents.setWindowOpenHandler(function () { return { action: 'deny' }; });
		window.webContents.on('will-navigate', function (event, url) {
			if (url !== gameUrl) event.preventDefault();
		});
		window.webContents.on('before-input-event', function (event, input) {
			if (input.key !== 'F11') return;
			event.preventDefault();
			if (input.type === 'keyDown' && !input.isAutoRepeat) window.setFullScreen(!window.isFullScreen());
		});
		ipcMain.on('heavy-rig:quit', function (event) {
			const frame = event.senderFrame;
			if (event.sender === window.webContents && frame && frame.parent === null && frame.url === gameUrl) app.quit();
		});
		window.once('ready-to-show', function () { window.show(); });
		await window.loadURL(gameUrl);
	}).catch(function (error: unknown) {
		console.error('Could not start Heavy Rig.', error);
		app.exit(1);
	});
}
