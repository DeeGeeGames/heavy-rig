import type { SteamInputContext, SteamPad } from './steam-input';
import type { SteamCompanySaves } from './steam-company-saves';

export interface DesktopControls {
	readonly demo?: boolean;
	readonly quit: () => void;
	readonly getFullscreen: () => Promise<boolean>;
	readonly toggleFullscreen: () => void;
	readonly onFullscreenChanged: (listener: (active: boolean) => void) => () => void;
	readonly reportControllerInput?: (sample: string) => void;
	readonly steamKeyboard?: {
		readonly show: (x: number, y: number, width: number, height: number) => boolean;
		readonly dismiss: () => void;
	};
	readonly steamInput?: { readonly snapshot: (context: SteamInputContext) => readonly SteamPad[] };
	readonly steamCompanySaves?: SteamCompanySaves;
}

declare global {
	interface Window {
		readonly heavyRigDesktop?: DesktopControls;
	}
}
