export interface DesktopControls {
	readonly quit: () => void;
	readonly reportControllerInput?: (sample: string) => void;
}

declare global {
	interface Window {
		readonly heavyRigDesktop?: DesktopControls;
	}
}
