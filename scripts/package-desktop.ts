import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import manifest from '../package.json';
import { buildGame, projectRoot } from './build-game';
import { packageSteamInput } from './package-steam-input';

const [, , target, edition, ...extra] = process.argv;
if ((target !== 'linux' && target !== 'win32') || (edition !== undefined && edition !== '--demo') || extra.length > 0) {
	throw new Error('Usage: bun run scripts/package-desktop.ts linux|win32 [--demo]');
}
const demo = edition === '--demo';
const productName = demo ? 'Heavy Rig Demo' : 'Heavy Rig';

const temporary = await mkdtemp(join(tmpdir(), 'heavy-rig-package-'));
const stage = join(temporary, 'app');
const steamInput = join(temporary, 'steam-input');
const nativeModules = join(temporary, 'node_modules');
try {
	const game = join(stage, 'game');
	await buildGame(game);
	// The canonical URL and social previews belong only to the public web page.
	const index = Bun.file(join(game, 'index.html'));
	const html = new HTMLRewriter()
		.on('link[rel="canonical"], meta[name^="twitter:"], meta[property^="og:"]', {
			element(element) { element.remove(); },
		})
		.transform(await index.text());
	await Bun.write(index, html);
	await rm(join(game, 'preview.png'), { force: true });
	const git = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { cwd: projectRoot, stderr: 'ignore' });
	const revision = git.success ? git.stdout.toString().trim() : 'unknown';
	const shell = await Bun.build({
		entrypoints: ['main.ts', 'preload.ts'].map(function (path) { return join(projectRoot, 'desktop', path); }),
		outdir: stage,
		naming: '[name].cjs',
		target: 'node',
		format: 'cjs',
		define: { HEAVY_RIG_REVISION: JSON.stringify(revision), HEAVY_RIG_DEMO: String(demo) },
		external: ['electron', 'steamworks-ffi-node'],
	});
	if (!shell.success) throw new AggregateError(shell.logs, 'Heavy Rig desktop shell build failed');

	await Bun.write(join(stage, 'package.json'), JSON.stringify({
		name: manifest.name,
		productName,
		version: manifest.version,
		author: manifest.author,
		description: manifest.description,
		main: 'main.cjs',
	}));
	await packageSteamInput(target, projectRoot, steamInput, nativeModules);
	// Koffi loads JavaScript from its source tree. Strip build inputs by file type.
	const developmentFiles = new Bun.Glob('**/*.{map,d.ts,cc,h,hh,inc,asm,S,def}');
	for await (const file of developmentFiles.scan(nativeModules)) {
		await rm(join(nativeModules, file));
	}
	const packager = Bun.spawn([
		process.execPath, 'x', '--no-install', 'electron-packager', stage, manifest.name,
		`--platform=${target}`, '--arch=x64', `--electron-version=${manifest.devDependencies.electron}`,
		`--out=${join(projectRoot, 'desktop-dist')}`, '--asar', '--overwrite', `--extra-resource=${steamInput}`, `--extra-resource=${nativeModules}`,
		...(target === 'win32' ? [
			`--icon=${join(projectRoot, 'desktop', 'heavy-rig.ico')}`,
			`--win32metadata.ProductName=${productName}`, `--win32metadata.FileDescription=${productName}`,
		] : []),
	], { cwd: projectRoot, stdout: 'inherit', stderr: 'inherit' });
	const exitCode = await packager.exited;
	if (exitCode !== 0) throw new Error(`Electron Packager exited with code ${exitCode}`);
} finally {
	await rm(temporary, { recursive: true, force: true });
}

// Both editions ship an English UI. Keep Chromium's fallback locale.
const locales = join(projectRoot, 'desktop-dist', `heavy-rig-${target}-x64`, 'locales');
if (!await Bun.file(join(locales, 'en-US.pak')).exists()) throw new Error('Missing Chromium en-US locale');
for await (const pack of new Bun.Glob('*.pak').scan(locales)) {
	if (pack !== 'en-US.pak') await rm(join(locales, pack));
}
