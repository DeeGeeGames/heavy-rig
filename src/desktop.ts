export interface DesktopControls {
	readonly quit: () => void;
}

declare global {
	interface Window {
		readonly heavyRigDesktop?: DesktopControls;
	}
}
