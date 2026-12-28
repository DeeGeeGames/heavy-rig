import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Company Cloud belongs to the full game, not to another App ID using this shell.
export const companyCloudAppId = 5769650;

export const steamLaunchAppId = function (installedId: string, environment: Readonly<NodeJS.ProcessEnv>): number | undefined {
	const launched = environment['SteamAppId'] ?? environment['SteamGameId'];
	return installedId === launched && /^[1-9]\d{0,9}$/.test(installedId) && Number(installedId) <= 0xffffffff ? Number(installedId) : undefined;
};

export const installedSteamLaunch = function (resources: string, environment: Readonly<NodeJS.ProcessEnv>) {
	const path = join(resources, 'steam-input');
	let installedId: string;
	try { installedId = readFileSync(join(path, 'app-id'), 'utf8').trim(); } catch { return undefined; }
	const appId = steamLaunchAppId(installedId, environment);
	return appId ? { path, appId } : undefined;
};

export const openSteamSession = async function ({ path, appId }: NonNullable<ReturnType<typeof installedSteamLaunch>>) {
	const { SteamworksSDK, EFloatingGamepadTextInputMode } = await import('steamworks-ffi-node');
	const steam = SteamworksSDK.getInstance();
	steam.setSdkPath(join(path, 'sdk'));
	if (!steam.init({ appId })) throw new Error('Steamworks initialization failed.');
	return {
		steam, path,
		showKeyboard: function (x: number, y: number, width: number, height: number) {
			return steam.utils.showFloatingGamepadTextInput(EFloatingGamepadTextInputMode.SingleLine, x, y, width, height);
		},
		close: function () { steam.shutdown(); },
	};
};
