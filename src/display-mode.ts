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
	const standalone = window.matchMedia('(display-mode: standalone)');
	const unavailable = 'Full screen is not available in this browser or view.';
	const update = function () {
		const active = document.fullscreenElement === container;
		const available = active || (!standalone.matches && document.fullscreenEnabled && typeof container.requestFullscreen === 'function');
		button.disabled = !available;
		button.textContent = active ? 'EXIT FULL SCREEN' : 'ENTER FULL SCREEN';
		if (!available) status.textContent = unavailable;
		else if (status.textContent === unavailable) status.textContent = '';
		shortcut.hidden = !touch || (!active && (controller || !available));
		container.classList.toggle('has-mobile-fullscreen', !shortcut.hidden);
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
	standalone.addEventListener('change', update, { signal });
	update();
	return function (hasTouch: boolean, hasController: boolean) {
		if (initialized && touch === hasTouch && controller === hasController) return;
		initialized = true; touch = hasTouch; controller = hasController; update();
	};
};
