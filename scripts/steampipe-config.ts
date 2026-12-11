export const steamBuildConfig = function (app: string | undefined, windows: string | undefined, linux: string | undefined, mode?: string, sourceRevision?: string, paidIds?: readonly [string | undefined, string | undefined, string | undefined]) {
	const isId = function (id: string | undefined): id is string {
		return id !== undefined && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 0xffffffff;
	};
	const demo = mode === '--demo-upload' || mode === '--demo-private';
	const internalTest = mode === '--internal-test';
	if (!isId(app) || !isId(windows) || !isId(linux) || new Set([app, windows, linux]).size !== 3
		|| (mode !== undefined && mode !== '--upload' && !internalTest && !demo)) {
		throw new Error('Provide distinct Steamworks IDs as <app-id> <windows-depot-id> <linux-depot-id> and a supported upload mode.');
	}
	if (demo && (!paidIds?.every(isId) || new Set(paidIds).size !== 3 || [app, windows, linux].some(function (id) { return paidIds.includes(id); }))) {
		throw new Error('Configure all three paid Steamworks IDs and use distinct demo IDs that do not overlap them.');
	}
	if ((internalTest || demo) && (sourceRevision === undefined || !/^[0-9a-f]{40}$/.test(sourceRevision))) {
		throw new Error(demo ? 'A demo build requires a full STEAM_SOURCE_REVISION.' : 'An internal-test build requires a full GITHUB_SHA.');
	}
	const preview = mode === undefined;
	const branch = internalTest ? 'internal-test' : mode === '--demo-private' ? 'demo-private' : undefined;
	const suffix = mode === '--demo-private' ? 'demo_private' : demo ? 'demo_upload' : internalTest ? 'internal_test' : preview ? 'preview' : 'upload';
	const description = demo ? `Heavy Rig Demo ${sourceRevision}` : internalTest ? `Heavy Rig internal-test ${sourceRevision}` : 'Heavy Rig Windows and Linux x64';
	const depots = [
		{ id: windows, directory: 'heavy-rig-win32-x64', executable: 'heavy-rig.exe' },
		{ id: linux, directory: 'heavy-rig-linux-x64', executable: 'heavy-rig' },
	];
	return {
		depots,
		file: `app_${app}_${suffix}.vdf`,
		body: `"AppBuild"
{
	"AppID" "${app}"
	"Desc" "${description}"
	"Preview" "${preview ? '1' : '0'}"
${branch ? `\t"SetLive" "${branch}"\n` : ''}	"ContentRoot" ".."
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
