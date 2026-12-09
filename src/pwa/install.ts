const mountInstall = function () {
	if (window.top !== window || !('serviceWorker' in navigator) || new URLSearchParams(location.search).has('rig-test')) return;
	const row = document.getElementById('pwa-install');
	const status = document.getElementById('pwa-status');
	const button = document.querySelector<HTMLButtonElement>('#pwa-install-button');
	if (!row || !status || !button) return;
	const workers = navigator.serviceWorker;
	const appWindow = window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)');
	let installed = false;
	let promptInstall: (() => Promise<unknown>) | undefined;
	const refreshButton = function () {
		button.hidden = installed || appWindow.matches || !workers.controller || !promptInstall;
	};
	const refreshStatus = function () {
		status.textContent = workers.controller ? 'Ready for offline play' : 'Preparing offline play…';
		refreshButton();
	};
	const showFailure = function () {
		if (!workers.controller) status.textContent = 'Offline setup incomplete. Reload while online to retry.';
	};
	window.addEventListener('beforeinstallprompt', function (event) {
		if (!('prompt' in event) || typeof event.prompt !== 'function') return;
		const { prompt } = event;
		event.preventDefault();
		promptInstall = function () { return Promise.resolve(Reflect.apply(prompt, event, [])); };
		refreshButton();
	});
	window.addEventListener('appinstalled', function () { installed = true; refreshButton(); });
	appWindow.addEventListener('change', refreshButton);
	button.addEventListener('click', async function () {
		if (!promptInstall) return;
		const showPrompt = promptInstall;
		promptInstall = undefined;
		try { await showPrompt(); } catch { /* Installation remains available from the browser menu. */ }
		refreshButton();
	});
	workers.addEventListener('controllerchange', refreshStatus);
	row.hidden = false;
	refreshStatus();
	void workers.register(new URL('../sw.js', import.meta.url), { updateViaCache: 'none' }).then(function (registration) {
		const watchInstall = function () {
			const installing = registration.installing;
			if (!installing) return;
			installing.addEventListener('statechange', function () {
				if (installing.state === 'redundant') showFailure();
			});
		};
		registration.addEventListener('updatefound', watchInstall);
		watchInstall();
	}, showFailure);
};

mountInstall();
