import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

if (process.platform !== 'linux' && process.platform !== 'win32') {
	throw new Error('The desktop smoke check needs a Windows or Linux display.');
}
const canUseSandbox = !process.argv.includes('--ci-no-sandbox');
const executable = process.platform === 'win32' ? 'heavy-rig.exe' : 'heavy-rig';
const executablePath = join(import.meta.dirname, '..', 'desktop-dist', `heavy-rig-${process.platform}-x64`, executable);
const profile = await mkdtemp(join(tmpdir(), 'heavy-rig-smoke-'));
const env: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
	if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
}

try {
	const app = await _electron.launch({
		executablePath, env, chromiumSandbox: canUseSandbox, timeout: 20_000,
		args: [`--user-data-dir=${profile}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
	});
	const child = app.process();
	try {
		const page = await app.firstWindow();
		page.setDefaultTimeout(20_000);
		await page.locator('#alpha-continue').click();
		const loaded = await page.evaluate(async function () {
			const [font] = await document.fonts.load('700 18px "Barlow Condensed"');
			const model = await fetch('./assets/mechs/kestrel/pixel.glb');
			const signature = new TextDecoder().decode((await model.arrayBuffer()).slice(0, 4));
			return location.origin === 'heavy-rig://game' && font?.status === 'loaded' && model.ok && signature === 'glTF';
		});
		if (!loaded) throw new Error('The packaged game did not load its local origin, font, or model.');
		await page.locator('#title-quit').click();
		await Promise.all([
			app.waitForEvent('close', { timeout: 20_000 }),
			page.locator('#confirm-action').click(),
		]);
		if (child.exitCode !== 0) throw new Error('The packaged game did not exit normally.');
		console.log('Packaged Heavy Rig loaded its bundled assets, displayed the title and quit normally.');
	} finally {
		if (child.exitCode === null && child.signalCode === null) await app.close();
	}
} finally {
	await rm(profile, { recursive: true, force: true });
}
