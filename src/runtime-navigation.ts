import { definePlugin, type ScreenConfiguratorFn, type ScreenDefinition, type ScreenResource } from 'ecspresso';
import type { ShipScreen } from './company-ui';

export type RuntimeBaseScreen = ShipScreen | 'title' | 'intro' | 'rig-bay' | 'escape-result' | 'jump' | 'launch' | 'playing' | 'pause-panel' | 'result' | 'training-setup' | 'training-result' | 'situation-setup' | 'situation-team' | 'situation-result' | 'field-trial';
export type RuntimeAuxiliary = 'game-menu' | 'leave-sortie' | 'settings' | 'handbook' | 'confirm' | 'instant-action-training' | 'company-event' | 'save-conflict' | 'squad-orders' | 'fire-groups' | 'rig-bay-controls' | 'rig-bay-briefing' | 'dialogue';
export type RuntimeScreen = RuntimeBaseScreen | RuntimeAuxiliary | 'training';
type RuntimeScreens = Record<RuntimeScreen, ScreenDefinition>;

interface NavigationWorld {
	getCurrentScreen: () => RuntimeScreen | null;
	getResource: (name: '$screen') => ScreenResource<RuntimeScreens>;
	setScreen: (name: RuntimeScreen, config: Record<string, never>) => Promise<void>;
	pushScreen: (name: RuntimeScreen, config: Record<string, never>) => Promise<void>;
	popScreen: () => Promise<void>;
}

const isAuxiliary = function (screen: RuntimeScreen | null): screen is RuntimeAuxiliary {
	return screen === 'game-menu' || screen === 'leave-sortie' || screen === 'settings' || screen === 'handbook' || screen === 'confirm' || screen === 'instant-action-training' || screen === 'company-event' || screen === 'save-conflict' || screen === 'squad-orders' || screen === 'fire-groups' || screen === 'rig-bay-controls' || screen === 'rig-bay-briefing' || screen === 'dialogue';
};
const definition: Pick<ScreenDefinition, 'initialState'> = { initialState: function () { return {}; } };

// Screen definitions use the public application builder. The plugin supplies
// the typed controller; it does not reach into ECSpresso's registration internals.
const screens: ScreenConfiguratorFn<RuntimeScreens> = function (configurator) {
	return configurator
		.add('title', definition)
		.add('intro', definition)
		.add('dialogue', definition)
		.add('rig-bay', definition)
		.add('rig-bay-controls', definition)
		.add('rig-bay-briefing', definition)
		.add('escape-result', definition)
		.add('command-deck', definition)
		.add('bridge', definition)
		.add('calendar', definition)
		.add('starmap', definition)
		.add('mechbay', definition)
		.add('market', definition)
		.add('engineering', definition)
		.add('pilots', definition)
		.add('jump', definition)
		.add('launch', definition)
		.add('playing', definition)
		.add('training', definition)
		.add('training-setup', definition)
		.add('pause-panel', definition)
		.add('squad-orders', definition)
		.add('fire-groups', definition)
		.add('result', definition)
		.add('training-result', definition)
		.add('situation-setup', definition)
		.add('situation-team', definition)
		.add('situation-result', definition)
		.add('field-trial', definition)
		.add('game-menu', definition)
		.add('leave-sortie', definition)
		.add('settings', definition)
		.add('handbook', definition)
		.add('confirm', definition)
		.add('instant-action-training', definition)
		.add('company-event', definition)
		.add('save-conflict', definition);
};

export const createRuntimeNavigation = function () {
	let world: NavigationWorld | undefined;
	let closed = false;
	let pauseOnLanding = false;
	let queued = 0;
	let tail = Promise.resolve();
	const listeners = new Set<() => void>();
	const requireWorld = function () {
		if (!world) throw new Error('Runtime navigation is not installed');
		return world;
	};
	const enqueue = function (operation: (owner: NavigationWorld) => Promise<void>): Promise<void> {
		if (closed) return Promise.resolve();
		queued++;
		const transition = tail.then(async function () {
			if (closed) return;
			try {
				const owner = requireWorld();
				// A stale company must reload. Focus/context loss cannot replace this overlay.
				if (owner.getCurrentScreen() !== 'save-conflict') await operation(owner);
			}
			catch (error: unknown) { if (!closed) throw error; }
		}).finally(function () {
			queued--;
			if (!closed) for (const listener of listeners) listener();
		});
		// A failed transition is reported to its caller, while later requests still
		// run. Serializing prevents a pop racing a push during rapid menu input.
		tail = transition.catch(function () {});
		return transition;
	};
	const baseScreen = function (): RuntimeBaseScreen {
		if (!world || !world.getCurrentScreen()) return 'title';
		const resource = world.getResource('$screen');
		const current = resource.current;
		const base = isAuxiliary(current)
			? [...resource.stack].reverse().find(function (entry) { return !isAuxiliary(entry.name); })?.name
			: current;
		return base === 'training' ? 'playing' : base && !isAuxiliary(base) ? base : 'title';
	};
	const popAuxiliary = async function (owner: NavigationWorld) {
		while (!closed && isAuxiliary(owner.getCurrentScreen())) await owner.popScreen();
	};
	const pause = function () {
		return enqueue(async function (owner) {
			await popAuxiliary(owner);
			const current = owner.getCurrentScreen();
			if (current === 'launch') pauseOnLanding = true;
			if (!closed && (current === 'playing' || current === 'training')) await owner.pushScreen('pause-panel', {});
		});
	};
	const resume = function () {
		return enqueue(async function (owner) {
			await popAuxiliary(owner);
			if (!closed && owner.getCurrentScreen() === 'pause-panel') await owner.popScreen();
		});
	};
	const plugin = definePlugin('heavy-rig-navigation')
		.withScreenTypes<RuntimeScreens>()
		.withResourceTypes<{ $screen: ScreenResource<RuntimeScreens> }>()
		.install(function (owner, onCleanup) {
			if (world || closed) throw new Error('Create a navigation controller for each application world');
			world = owner;
			onCleanup(async function () {
				closed = true;
				listeners.clear();
				await tail;
				world = undefined;
			});
		});
	return {
		plugin,
		screens,
		initialize: function () { return enqueue(function (owner) { return owner.setScreen('title', {}); }); },
		get screen() { return baseScreen(); },
		get auxiliary() {
			const current = world?.getCurrentScreen() ?? null;
			return isAuxiliary(current) ? current : undefined;
		},
		get training() {
			return world?.getCurrentScreen() === 'training' || Boolean(world?.getResource('$screen').stack.some(function (entry) { return entry.name === 'training'; }));
		},
		get transitioning() { return queued > 0; },
		setScreen: function (screen: RuntimeBaseScreen, training = false) {
			if (screen === 'pause-panel') return pause();
			return enqueue(async function (owner) {
				// Keep combat gated throughout touchdown, including a skipped cinematic.
				const interrupted = pauseOnLanding && owner.getCurrentScreen() === 'launch' && screen === 'playing';
				pauseOnLanding = false;
				await owner.setScreen(screen === 'playing' && training ? 'training' : screen, {});
				if (!closed && interrupted) await owner.pushScreen('pause-panel', {});
			});
		},
		showAuxiliary: function (screen: RuntimeAuxiliary) {
			return enqueue(async function (owner) {
				const current = owner.getCurrentScreen();
				if (current === screen) return;
				// A menu owns its settings, handbook, or exit confirmation. Other
				// auxiliary screens replace their sibling at the same depth.
				if (isAuxiliary(current) && current !== 'game-menu' && current !== 'leave-sortie') await owner.popScreen();
				if (!closed) await owner.pushScreen(screen, {});
			});
		},
		closeAuxiliary: function () {
			return enqueue(async function (owner) {
				if (isAuxiliary(owner.getCurrentScreen())) await owner.popScreen();
			});
		},
		openSquadOrders: function () {
			return enqueue(async function (owner) {
				if (owner.getCurrentScreen() === 'playing') await owner.pushScreen('pause-panel', {});
				if (!closed && owner.getCurrentScreen() === 'pause-panel') await owner.pushScreen('squad-orders', {});
			});
		},
		pause,
		resume,
		subscribe: function (listener: () => void) {
			listeners.add(listener);
			return function () { listeners.delete(listener); };
		},
	};
};
