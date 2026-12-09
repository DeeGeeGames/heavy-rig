import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import manifest from '../package.json';
import { buildGame, projectRoot } from './build-game';
import { packageSteamInput } from './package-steam-input';

const target = process.argv[2];
if (process.argv.length !== 3 || (target !== 'linux' && target !== 'win32')) {
	throw new Error('Usage: bun run scripts/package-desktop.ts linux|win32');
}

const temporary = await mkdtemp(join(tmpdir(), 'heavy-rig-package-'));
const stage = join(temporary, 'app');
const steamInput = join(temporary, 'steam-input');
const nativeModules = join(temporary, 'node_modules');
try {
	await buildGame(join(stage, 'game'));
	const git = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: projectRoot, stderr: 'ignore' });
	const revision = git.success ? git.stdout.toString().trim() : 'unknown';
	const shell = await Bun.build({
		entrypoints: ['main.ts', 'preload.ts'].map(function (path) { return join(projectRoot, 'desktop', path); }),
		outdir: stage,
		naming: '[name].cjs',
		target: 'node',
		format: 'cjs',
		define: { HEAVY_RIG_REVISION: JSON.stringify(revision) },
		external: ['electron', 'steamworks-ffi-node'],
	});
	if (!shell.success) throw new AggregateError(shell.logs, 'Heavy Rig desktop shell build failed');

	await Bun.write(join(stage, 'package.json'), JSON.stringify({
		name: manifest.name,
		productName: 'Heavy Rig',
		version: manifest.version,
		author: manifest.author,
		description: manifest.description,
		main: 'main.cjs',
	}));
	await packageSteamInput(target, projectRoot, steamInput, nativeModules);
	const packager = Bun.spawn([
		process.execPath, 'x', '--no-install', 'electron-packager', stage, manifest.name,
		`--platform=${target}`, '--arch=x64', `--electron-version=${manifest.devDependencies.electron}`,
		`--out=${join(projectRoot, 'desktop-dist')}`, '--asar', '--overwrite', `--extra-resource=${steamInput}`, `--extra-resource=${nativeModules}`,
		...(target === 'win32' ? [
			`--icon=${join(projectRoot, 'desktop', 'heavy-rig.ico')}`,
			'--win32metadata.ProductName=Heavy Rig', '--win32metadata.FileDescription=Heavy Rig',
		] : []),
	], { cwd: projectRoot, stdout: 'inherit', stderr: 'inherit' });
	const exitCode = await packager.exited;
	if (exitCode !== 0) throw new Error(`Electron Packager exited with code ${exitCode}`);
} finally {
	await rm(temporary, { recursive: true, force: true });
}
