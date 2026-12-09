import type { DesktopControls } from './desktop';

export const mountDisplayMode = function (container: HTMLElement, desktop: DesktopControls | undefined, signal: AbortSignal) {
	const button = container.querySelector<HTMLButtonElement>('#display-mode');
	const status = container.querySelector('#display-mode-status');
	const shortcut = container.querySelector<HTMLButtonElement>('#mobile-fullscreen');
	const shortcutStatus = container.querySelector('#fullscreen-status');
	if (!button || !status || !shortcut || !shortcutStatus) throw new Error('Missing display controls');

	if (desktop) {
		const showMode = function (active: boolean) {
			button.textContent = active ? 'DISPLAY MODE: FULL SCREEN' : 'DISPLAY MODE: WINDOWED';
			button.disabled = false;
			status.textContent = 'Select to switch modes. F11 also switches modes.';
		};
		const unsubscribe = desktop.onFullscreenChanged(showMode);
		signal.addEventListener('abort', unsubscribe, { once: true });
		void desktop.getFullscreen().then(function (active) {
			if (!signal.aborted && button.disabled) showMode(active);
		}, function () {
			if (!signal.aborted && button.disabled) status.textContent = 'Display mode is unavailable.';
		});
		button.addEventListener('click', function () { desktop.toggleFullscreen(); }, { signal });
		return function () {};
	}

	let touch = false; let controller = false; let busy = false; let initialized = false;
	// Desktop Chromium opens installed games in an app window even when the
	// manifest requests fullscreen. Keep a one-click title shortcut in that window.
	const standaloneWindow = window.matchMedia('(display-mode: standalone)').matches;
	const installedFullscreen = window.matchMedia('(display-mode: fullscreen)');
	const unavailable = 'Full screen is not available in this browser or view.';
	const alreadyFullscreen = 'The game is already in full screen.';
	const update = function () {
		const active = document.fullscreenElement === container;
		const managedFullscreen = !active && installedFullscreen.matches;
		const available = active || (!managedFullscreen && document.fullscreenEnabled && typeof container.requestFullscreen === 'function');
		button.disabled = !available;
		button.textContent = active ? 'EXIT FULL SCREEN' : managedFullscreen ? 'FULL SCREEN' : 'ENTER FULL SCREEN';
		if (!available) status.textContent = managedFullscreen ? alreadyFullscreen : unavailable;
		else if (status.textContent === unavailable || status.textContent === alreadyFullscreen) status.textContent = '';
		shortcut.hidden = (!touch && !standaloneWindow) || (!active && (!available || touch && controller));
		container.classList.toggle('has-mobile-fullscreen', touch && !shortcut.hidden);
		container.classList.toggle('has-app-fullscreen', !touch && !shortcut.hidden);
		shortcut.setAttribute('aria-label', active ? 'Exit full screen' : 'Enter full screen');
		shortcut.title = active ? 'Exit full screen' : 'Full screen';
		shortcut.textContent = active ? 'EXIT ⛶' : 'FULL ⛶';
		if (shortcut.hidden) shortcutStatus.textContent = '';
	};
	const clearStatus = function () { status.textContent = ''; shortcutStatus.textContent = ''; };
	const toggle = async function (event: Event) {
		if (busy || button.disabled) return;
		busy = true; clearStatus();
		const feedback = event.currentTarget === shortcut ? shortcutStatus : status;
		const active = document.fullscreenElement === container;
		const userActivation = navigator.userActivation?.isActive;
		try {
			if (active) await document.exitFullscreen();
			else await container.requestFullscreen({ navigationUI: 'hide' });
		} catch {
			const message = !active && userActivation === false
				? 'Use a mouse, touch, or keyboard to enter full screen in this browser.'
				: 'Could not switch full-screen mode. Try again.';
			feedback.textContent = message;
		} finally { busy = false; update(); }
	};
	button.addEventListener('click', toggle, { signal });
	shortcut.addEventListener('click', toggle, { signal });
	document.addEventListener('fullscreenchange', function () { clearStatus(); update(); }, { signal });
	installedFullscreen.addEventListener('change', update, { signal });
	update();
	return function (hasTouch: boolean, hasController: boolean) {
		if (initialized && touch === hasTouch && controller === hasController) return;
		initialized = true; touch = hasTouch; controller = hasController; update();
	};
};
