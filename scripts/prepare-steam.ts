import { access, constants } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot } from './build-game';
import { steamBuildConfig } from './steampipe-config';

const args = process.argv.slice(2);
// Preserve explicit app/depot IDs for existing SteamCMD builders.
const [app, windows, linux, mode, ...extra] = args.length <= 1
	? [process.env['STEAM_APP_ID'], process.env['STEAM_WINDOWS_DEPOT_ID'], process.env['STEAM_LINUX_DEPOT_ID'], ...args]
	: args;
if (extra.length > 0) throw new Error('Expected [app-id windows-depot-id linux-depot-id] [--upload].');
const config = steamBuildConfig(app, windows, linux, mode);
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
}
const path = join(outputDir, 'steampipe', config.file);
await Bun.write(path, config.body);
console.log(`Wrote ${path}. Nothing uploaded or assigned to a Steam branch.`);
