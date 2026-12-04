export interface DesktopControls {
	readonly quit: () => void;
	readonly getFullscreen: () => Promise<boolean>;
	readonly toggleFullscreen: () => void;
	readonly onFullscreenChanged: (listener: (active: boolean) => void) => () => void;
	readonly reportControllerInput?: (sample: string) => void;
}

declare global {
	interface Window {
		readonly heavyRigDesktop?: DesktopControls;
	}
}
