import type { SteamInputContext, SteamPad } from './steam-input';

export interface DesktopControls {
	readonly quit: () => void;
	readonly getFullscreen: () => Promise<boolean>;
	readonly toggleFullscreen: () => void;
	readonly onFullscreenChanged: (listener: (active: boolean) => void) => () => void;
	readonly reportControllerInput?: (sample: string) => void;
	readonly steamInput?: { readonly snapshot: (context: SteamInputContext) => readonly SteamPad[] };
}

declare global {
	interface Window {
		readonly heavyRigDesktop?: DesktopControls;
	}
}
