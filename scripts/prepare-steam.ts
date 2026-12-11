import { access, constants } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot } from './build-game';
import { steamBuildConfig } from './steampipe-config';

const [, , app, windows, linux, mode, ...extra] = process.argv;
if (extra.length > 0) throw new Error('Expected three Steamworks IDs and at most one build mode.');
const demo = mode === '--demo-upload' || mode === '--demo-private';
const config = steamBuildConfig(app, windows, linux, mode, process.env[demo ? 'STEAM_SOURCE_REVISION' : 'GITHUB_SHA'], [
	process.env['STEAM_APP_ID'], process.env['STEAM_WINDOWS_DEPOT_ID'], process.env['STEAM_LINUX_DEPOT_ID'],
]);
const outputDir = join(projectRoot, 'desktop-dist');
for (const { directory, executable } of config.depots) {
	const depot = join(outputDir, directory);
	for (const path of [executable, 'resources/app.asar']) {
		if (!(await Bun.file(join(depot, path)).exists())) {
			throw new Error(`Missing ${directory}/${path}. Build or extract both packages first.`);
		}
	}
	if (process.platform !== 'win32' && executable === 'heavy-rig') {
		await access(join(depot, executable), constants.X_OK);
		await access(join(depot, 'chrome_crashpad_handler'), constants.X_OK);
	}
	const steamInput = join(depot, 'resources', 'steam-input');
	if (mode && await Bun.file(join(steamInput, 'game_actions.vdf')).exists()) {
		// An install marker, deliberately not Steam's development steam_appid.txt.
		// It identifies the depot's app without initializing Steam on direct launches.
		await Bun.write(join(steamInput, 'app-id'), `${app}\n`);
	}
}
const path = join(outputDir, 'steampipe', config.file);
await Bun.write(path, config.body);
console.log(`Wrote ${path}. Nothing uploaded or assigned to a Steam branch.`);
