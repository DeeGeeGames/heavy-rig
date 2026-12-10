import { UPDATE } from './update-protocol';

const UPDATE_CHECK_INTERVAL = 60_000;
const RESTART_TIMEOUT = 10_000;

const mountInstall = function () {
	if (window.top !== window || !('serviceWorker' in navigator) || new URLSearchParams(location.search).has('rig-test')) return;
	const game = document.getElementById('game');
	const row = document.getElementById('pwa-install');
	const deck = row?.closest<HTMLElement>('#title-deck');
	const status = document.getElementById('pwa-status');
	const button = document.querySelector<HTMLButtonElement>('#pwa-install-button');
	const restart = document.querySelector<HTMLButtonElement>('#pwa-update-button');
	if (!game || !row || !deck || !status || !button || !restart) return;
	const workers = navigator.serviceWorker;
	if (!workers) return;
	const appWindow = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)');
	let installed = false;
	let promptInstall: (() => Promise<unknown>) | undefined;
	let registration: ServiceWorkerRegistration | undefined;
	let restarting = false;
	let notice: string | undefined;
	let slowRestart = false;
	let lastCheck = -Infinity;
	const atTitle = function () { return game.dataset['screen'] === 'title'; };
	const waitingUpdate = function () {
		const candidate = registration?.waiting;
		return workers.controller && candidate?.state === 'installed' ? candidate : undefined;
	};
	const refresh = function () {
		const waiting = Boolean(waitingUpdate());
		restart.hidden = !waiting && !restarting;
		restart.disabled = restarting;
		button.hidden = installed || appWindow.matches || !workers.controller || !promptInstall || !restart.hidden;
		if (restarting) status.textContent = slowRestart
			? 'Still restarting. You can close all Heavy Rig windows and reopen the game.' : 'Restarting with update…';
		else if (notice) status.textContent = notice;
		else if (waiting) status.textContent = 'Update ready';
		else if (!workers.controller) status.textContent = 'Preparing offline play…';
		else status.textContent = registration?.installing ? 'Downloading update…' : 'Ready for offline play';
	};
	const checkForUpdate = function () {
		const now = performance.now();
		if (!registration || !workers.controller || registration.installing || registration.waiting || restarting
			|| !atTitle() || document.hidden || !navigator.onLine || now - lastCheck < UPDATE_CHECK_INTERVAL) return;
		lastCheck = now;
		// A transient connection error does not make the installed build unavailable.
		void registration.update().catch(function () {}).finally(refresh);
	};
	const showFailure = function () {
		notice = workers.controller ? 'Update download failed. You can still play offline.' : 'Offline setup incomplete. Reload while online to retry.';
		refresh();
	};
	window.addEventListener('beforeinstallprompt', function (event) {
		if (!('prompt' in event) || typeof event.prompt !== 'function') return;
		const { prompt } = event;
		event.preventDefault();
		promptInstall = function () { return Promise.resolve(Reflect.apply(prompt, event, [])); };
		refresh();
	});
	window.addEventListener('appinstalled', function () { installed = true; refresh(); });
	appWindow.addEventListener('change', refresh);
	button.addEventListener('click', async function () {
		if (!promptInstall) return;
		const showPrompt = promptInstall;
		promptInstall = undefined;
		try { await showPrompt(); } catch { /* Installation remains available from the browser menu. */ }
		refresh();
	});
	restart.addEventListener('click', function () {
		const candidate = waitingUpdate();
		if (restarting || !candidate || !atTitle() || deck.inert) return;
		const previous = workers.controller;
		restarting = true;
		slowRestart = false;
		notice = undefined;
		deck.inert = true;
		refresh();

		const listeners = new AbortController();
		const channel = new MessageChannel();
		const fallback = 'Could not restart. Close all Heavy Rig windows and reopen the game.';
		const cleanUp = function () {
			window.clearTimeout(timeout);
			listeners.abort();
			channel.port1.close();
		};
		const cancel = function (message: string) {
			cleanUp();
			restarting = false;
			deck.inert = false;
			notice = message;
			refresh();
		};
		const restartWhenActive = function () {
			if (!workers.controller || workers.controller === previous || !atTitle()) return;
			cleanUp();
			window.location.reload();
		};
		// A delayed takeover can still happen after the timer. Keep the title
		// locked and the controller listener alive until the worker settles.
		const timeout = window.setTimeout(function () { slowRestart = true; refresh(); }, RESTART_TIMEOUT);
		channel.port1.onmessage = function (event) {
			if (event.data === UPDATE.blocked) cancel('Close other Heavy Rig tabs and app windows, then try again.');
			else if (event.data === UPDATE.unavailable) cancel(fallback);
		};
		workers.addEventListener('controllerchange', restartWhenActive, { signal: listeners.signal });
		candidate.addEventListener('statechange', function () {
			if (candidate.state === 'redundant' && workers.controller === previous) cancel(fallback);
		}, { signal: listeners.signal });
		try { candidate.postMessage(UPDATE.activate, [channel.port2]); }
		catch { channel.port2.close(); cancel(fallback); }
	});
	workers.addEventListener('controllerchange', function () { notice = undefined; refresh(); });
	row.hidden = false;
	refresh();
	void workers.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' }).then(function (current) {
		registration = current;
		const watchInstall = function () {
			const installing = current.installing;
			if (!installing) return;
			notice = undefined;
			installing.addEventListener('statechange', function () {
				if (installing.state === 'redundant' && !current.waiting && !current.installing) showFailure();
				else refresh();
			});
			refresh();
		};
		current.addEventListener('updatefound', watchInstall);
		watchInstall();
		refresh();
		new MutationObserver(checkForUpdate).observe(game, { attributes: true, attributeFilter: ['data-screen'] });
		document.addEventListener('visibilitychange', checkForUpdate);
		window.addEventListener('focus', checkForUpdate);
		window.addEventListener('online', function () { lastCheck = -Infinity; checkForUpdate(); });
		checkForUpdate();
	}, function () { if (!workers.controller || navigator.onLine) showFailure(); });
};

mountInstall();
