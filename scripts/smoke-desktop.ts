import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

if (process.platform !== 'linux' && process.platform !== 'win32') {
	throw new Error('The desktop smoke check needs a Windows or Linux display.');
}
const canUseSandbox = !process.argv.includes('--ci-no-sandbox');
const demo = process.argv.includes('--demo');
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
		await page.locator('#alpha-continue').waitFor({ state: 'visible' });
		if (await page.evaluate(function () { return window.heavyRigDesktop?.demo === true; }) !== demo) {
			throw new Error('The packaged game opened in the wrong edition.');
		}
		if ((await page.content()).includes('heavyrig.deegeegames.com')) {
			throw new Error('The Steam build includes a link to the browser game.');
		}
		if (await page.locator('#alpha-save-warning').isVisible() === demo) {
			throw new Error('The save warning should appear only in the full game.');
		}
		await page.locator('#alpha-continue').click();
		const loaded = await page.evaluate(async function () {
			const [font] = await document.fonts.load('700 18px "Barlow Condensed"');
			const model = await fetch('./assets/mechs/kestrel/pixel.glb');
			const signature = new TextDecoder().decode((await model.arrayBuffer()).slice(0, 4));
			return location.origin === 'heavy-rig://game' && font?.status === 'loaded' && model.ok && signature === 'glTF';
		});
		if (!loaded) throw new Error('The packaged game did not load its local origin, font, or model.');
		if (demo) {
			const title = page.locator('#title');
			await title.waitFor({ state: 'visible' });
			for (const [id, label] of [['title-direct-career', 'Career'], ['title-campaign', 'Campaign']]) {
				const mode = title.locator('#' + id);
				if (!await mode.isVisible() || !await mode.isDisabled() || await mode.textContent() !== label + 'Full version') {
					throw new Error('The demo did not lock a full-game mode.');
				}
			}
			if (await title.locator('#title-company').isVisible()) throw new Error('The demo exposed saved companies.');
			await page.locator('#title-situation').click();
			await page.locator('#instant-action-train:focus').waitFor();
			await page.locator('#instant-action-continue').click();
			await page.locator('#situation-back').click();
			await page.reload();
			await page.locator('#alpha-continue').click();
			await page.locator('#title-situation').click();
			await page.locator('#situation-back').click();
			await page.locator('#title-simulator').click();
			await page.locator('#title-training').click();
			await page.locator('#training-back').click();
			await page.locator('#title-picker-back').click();
			console.log('Demo locked company modes, remembered the Training offer across a reload, and reached both playable modes.');
		}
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
