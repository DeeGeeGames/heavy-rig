import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import manifest from '../package.json';
import { buildGame, projectRoot } from './build-game';

const target = process.argv[2];
if (process.argv.length !== 3 || (target !== 'linux' && target !== 'win32')) {
	throw new Error('Usage: bun run scripts/package-desktop.ts linux|win32');
}

const stage = await mkdtemp(join(tmpdir(), 'heavy-rig-package-'));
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
		external: ['electron'],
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
	const packager = Bun.spawn([
		process.execPath, 'x', '--no-install', 'electron-packager', stage, manifest.name,
		`--platform=${target}`, '--arch=x64', `--electron-version=${manifest.devDependencies.electron}`,
		`--out=${join(projectRoot, 'desktop-dist')}`, '--asar', '--overwrite',
		...(target === 'win32' ? [
			`--icon=${join(projectRoot, 'desktop', 'heavy-rig.ico')}`,
			'--win32metadata.ProductName=Heavy Rig', '--win32metadata.FileDescription=Heavy Rig',
		] : []),
	], { cwd: projectRoot, stdout: 'inherit', stderr: 'inherit' });
	const exitCode = await packager.exited;
	if (exitCode !== 0) throw new Error(`Electron Packager exited with code ${exitCode}`);
} finally {
	await rm(stage, { recursive: true, force: true });
}
