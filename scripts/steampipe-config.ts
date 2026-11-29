export const steamBuildConfig = function (app: string | undefined, windows: string | undefined, linux: string | undefined, mode?: string, sourceRevision?: string) {
	const isId = function (id: string | undefined): id is string {
		return id !== undefined && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 0xffffffff;
	};
	if (!isId(app) || !isId(windows) || !isId(linux) || new Set([app, windows, linux]).size !== 3
		|| (mode !== undefined && mode !== '--upload' && mode !== '--internal-test')) {
		throw new Error('Provide distinct Steamworks IDs as <app-id> <windows-depot-id> <linux-depot-id>; optional final flag: --upload or --internal-test.');
	}
	const internalTest = mode === '--internal-test';
	if (internalTest && (sourceRevision === undefined || !/^[0-9a-f]{40}$/.test(sourceRevision))) {
		throw new Error('An internal-test build requires a full GITHUB_SHA.');
	}
	const preview = mode === undefined;
	const depots = [
		{ id: windows, directory: 'heavy-rig-win32-x64', executable: 'heavy-rig.exe' },
		{ id: linux, directory: 'heavy-rig-linux-x64', executable: 'heavy-rig' },
	];
	return {
		depots,
		file: `app_${app}_${internalTest ? 'internal_test' : preview ? 'preview' : 'upload'}.vdf`,
		body: `"AppBuild"
{
	"AppID" "${app}"
	"Desc" "${internalTest ? `Heavy Rig internal-test ${sourceRevision}` : 'Heavy Rig Windows and Linux x64'}"
	"Preview" "${preview ? '1' : '0'}"
${internalTest ? '\t"SetLive" "internal-test"\n' : ''}	"ContentRoot" ".."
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
