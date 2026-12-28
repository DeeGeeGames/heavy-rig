import { app, BrowserWindow, ipcMain, net, protocol } from 'electron';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gameAssetPath, gameScheme, gameUrl } from './game-url';
import { openSteamInput } from './steam-input';
import { companyCloudAppId, installedSteamLaunch, openSteamSession } from './steam-session';
import { createSteamCompanySaves, isLegacyCompanies } from './steam-company-saves';
import { isCompanySlot } from '../src/company-saves';
import type { SteamInputContext, SteamInputFrame } from '../src/steam-input';

declare const HEAVY_RIG_REVISION: string;
declare const HEAVY_RIG_DEMO: boolean;

const appPath = app.getAppPath();
const renderer = join(appPath, 'game');
const profileOverride = app.commandLine.getSwitchValue('user-data-dir');
const userData = profileOverride ? resolve(profileOverride) : join(app.getPath('appData'), HEAVY_RIG_DEMO ? 'heavy-rig-demo' : 'heavy-rig');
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

const loadAsset = async function (request: Request, steamGlyph?: (path: string) => ArrayBuffer | undefined): Promise<Response> {
	const path = gameAssetPath(request.url);
	if (!path || (request.method !== 'GET' && request.method !== 'HEAD')) return new Response(null, { status: 404 });
	const glyph = steamGlyph?.(path);
	if (glyph) return new Response(request.method === 'HEAD' ? null : glyph, { headers: { 'Content-Type': 'image/png' } });
	const asset = assetUrls.get(path);
	if (!asset) return new Response(null, { status: 404 });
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
		if (process.platform === 'win32') app.setAppUserModelId(HEAVY_RIG_DEMO ? 'com.deegeegames.heavyrig.demo' : 'com.deegeegames.heavyrig');
		const inputDiagnostics = process.env['HEAVY_RIG_INPUT_DIAGNOSTICS'] === '1';
		const manifestOverride = process.argv.includes('--steam-input-native');
		const steamLaunch = installedSteamLaunch(process.resourcesPath, process.env);
		const steamCloud = !HEAVY_RIG_DEMO && steamLaunch?.appId === companyCloudAppId;
		const session = steamLaunch && await openSteamSession(steamLaunch).catch(function (error: unknown) {
			console.warn('Steamworks unavailable. Keeping conventional controls.', error);
			return undefined;
		});
		if (session) app.once('will-quit', session.close);
		let steamInput: ReturnType<typeof openSteamInput> | undefined;
		let steamSaves: ReturnType<typeof createSteamCompanySaves>;
		if (session) {
			if (steamCloud) {
				try { steamSaves = createSteamCompanySaves(userData, session.steam.getStatus().steamId); }
				catch (error) { console.warn('Steam account unavailable for company saves.', error); }
			}
			try { steamInput = openSteamInput(session, manifestOverride); }
			catch (error) { console.warn('Steam Input unavailable. Keeping conventional controls.', error); }
		}
		protocol.handle(gameScheme, function (request) { return loadAsset(request, steamInput?.glyph); });
		const window = new BrowserWindow({
			width: 1280, height: 800,
			title: HEAVY_RIG_DEMO ? 'Heavy Rig Demo' : 'Heavy Rig',
			icon: join(renderer, 'brand', 'heavy-rig.png'),
			backgroundColor: '#181c1a',
			fullscreen: process.argv.includes('--fullscreen') || preferredFullscreen(),
			show: false,
			webPreferences: {
				preload: join(appPath, 'preload.cjs'),
				contextIsolation: true,
				nodeIntegration: false,
				sandbox: true,
				additionalArguments: [
					...(inputDiagnostics ? ['--heavy-rig-input-diagnostics'] : []),
					...(!HEAVY_RIG_DEMO && session ? ['--heavy-rig-steam-keyboard'] : []),
					...(steamInput ? ['--heavy-rig-steam-input'] : []),
					...(steamCloud ? ['--heavy-rig-steam-saves'] : []),
				],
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
		if (!HEAVY_RIG_DEMO && session) {
			const pixel = function (value: unknown): value is number {
				return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 0x7fffffff;
			};
			ipcMain.on('heavy-rig:steam-keyboard', function (event, x: unknown, y: unknown, width: unknown, height: unknown) {
				event.returnValue = fromGame(event) && window.isFocused() && pixel(x) && pixel(y)
					&& pixel(width) && width > 0 && pixel(height) && height > 0
					&& session.showKeyboard(x, y, width, height);
			});
			ipcMain.on('heavy-rig:dismiss-keyboard', function (event) {
				if (fromGame(event)) session.steam.utils.dismissFloatingGamepadTextInput();
			});
		}
		if (steamCloud) {
			// Synchronous transactions preserve the game's checkpoint and quit semantics.
			ipcMain.on('heavy-rig:steam-company', function (event, operation: unknown, slot: unknown, expected: unknown, next: unknown, replaceRejected: unknown) {
				try {
					if (fromGame(event) && steamSaves) {
						if (operation === 'read' && isCompanySlot(slot)) { event.returnValue = steamSaves.read(slot); return; }
						if (operation === 'write' && isCompanySlot(slot) && (expected === null || typeof expected === 'string') && typeof next === 'string' && (replaceRejected === undefined || typeof replaceRejected === 'string')) {
							event.returnValue = steamSaves.write(slot, expected, next, replaceRejected); return;
						}
						if (operation === 'needs-migration') { event.returnValue = steamSaves.needsMigration(); return; }
						if (operation === 'migrate' && isLegacyCompanies(slot)) steamSaves.migrate(slot);
					}
				} catch (error) { console.warn('Steam company storage operation failed.', error); }
				event.returnValue = null;
			});
		}
		if (steamInput) {
			let context: SteamInputContext = 'menu';
			let revision = 0;
			let previousRoute = '';
			ipcMain.on('heavy-rig:steam-context', function (event, next: unknown, version: unknown) {
				if (!fromGame(event) || (next !== 'menu' && next !== 'gameplay') || typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return;
				context = next;
				revision = version;
			});
			const send = function (frame: SteamInputFrame) { window.webContents.send('heavy-rig:steam-pads', frame); };
			const poll = setInterval(function () {
				if (!steamInput || window.isDestroyed() || window.webContents.getURL() !== gameUrl) return;
				try {
					const pads = steamInput.sample(context, window.isFocused(), performance.now());
					send({ revision, pads });
					if (inputDiagnostics) {
						const route = JSON.stringify({ event: 'steam-route', context, pads: pads.map(function (pad) { return { id: pad.id, ready: pad.steamInput.ready }; }) });
						if (route !== previousRoute) console.log('[controller-input] ' + route);
						previousRoute = route;
					}
				} catch (error) {
					console.warn('Steam Input polling stopped. Keeping conventional controls.', error);
					stopSteamInput();
					send({ revision, pads: [] });
				}
			}, 1000 / 60);
			const stopSteamInput = function () {
				clearInterval(poll);
				const current = steamInput;
				steamInput = undefined;
				try { current?.close(); } catch (error) { console.warn('Steam Input could not shut down cleanly.', error); }
			};
			window.once('closed', stopSteamInput);
			app.once('before-quit', stopSteamInput);
		}
		if (inputDiagnostics) {
			let remaining = 4 * 1024 * 1024;
			console.log('[controller-input] ' + JSON.stringify({
				event: 'session', revision: HEAVY_RIG_REVISION, platform: process.platform,
				deck: process.env['SteamDeck'] === '1', electron: process.versions.electron,
				steamInput: Boolean(steamInput), manifestOverride,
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
