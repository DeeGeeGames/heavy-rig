export const steamBuildConfig = function (app: string | undefined, windows: string | undefined, linux: string | undefined, mode?: string) {
	const isId = function (id: string | undefined): id is string {
		return id !== undefined && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 0xffffffff;
	};
	if (!isId(app) || !isId(windows) || !isId(linux) || new Set([app, windows, linux]).size !== 3
		|| (mode !== undefined && mode !== '--upload')) {
		throw new Error('Provide distinct Steamworks IDs as <app-id> <windows-depot-id> <linux-depot-id> or set STEAM_APP_ID, STEAM_WINDOWS_DEPOT_ID and STEAM_LINUX_DEPOT_ID. The optional final flag is --upload.');
	}
	const preview = mode !== '--upload';
	const depots = [
		{ id: windows, directory: 'heavy-rig-win32-x64', executable: 'heavy-rig.exe' },
		{ id: linux, directory: 'heavy-rig-linux-x64', executable: 'heavy-rig' },
	];
	return {
		depots,
		file: `app_${app}_${preview ? 'preview' : 'upload'}.vdf`,
		body: `"AppBuild"
{
	"AppID" "${app}"
	"Desc" "Heavy Rig Windows and Linux x64"
	"Preview" "${preview ? '1' : '0'}"
	"ContentRoot" ".."
	"BuildOutput" "output"
	"Depots"
	{
${depots.map(function ({ id, directory }) {
		return `		"${id}"
		{
			"FileMapping"
			{
				"LocalPath" "${directory}/*"
				"DepotPath" "."
				"Recursive" "1"
			}
		}`;
	}).join('\n')}
	}
}
`,
	};
};
