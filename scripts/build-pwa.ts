import { join, relative } from 'node:path';
import { projectRoot } from './build-game';

export const buildPwa = async function (dist: string, gameFiles: readonly string[]): Promise<void> {
	const source = join(projectRoot, 'pwa');
	const pwaFiles = ['manifest.webmanifest'];
	await Bun.write(join(dist, 'manifest.webmanifest'), Bun.file(join(source, 'manifest.webmanifest')));
	for await (const path of new Bun.Glob('*.{png,webp}').scan({ cwd: source, onlyFiles: true })) {
		const output = `pwa/${path}`;
		await Bun.write(join(dist, output), Bun.file(join(source, path)));
		pwaFiles.push(output);
	}

	const client = await Bun.build({
		entrypoints: [join(projectRoot, 'src/pwa/install.ts')],
		outdir: dist,
		naming: 'pwa/install-[hash].js',
		target: 'browser',
		minify: true,
	});
	const entry = client.outputs.find(function (output) { return output.kind === 'entry-point'; });
	if (!client.success || !entry) throw new AggregateError(client.logs, 'Heavy Rig PWA install UI build failed');
	const script = relative(dist, entry.path);
	pwaFiles.push(script);
	const index = Bun.file(join(dist, 'index.html'));
	const html = await new HTMLRewriter().on('head', {
		element(head) {
			head.append(`\n<link rel="manifest" href="./manifest.webmanifest">\n<link rel="apple-touch-icon" href="./pwa/icon-192.png">\n<script type="module" src="./${script}"></script>\n`, { html: true });
		},
	}).transform(new Response(index)).text();
	await Bun.write(index, html);

	const files = new Set([...gameFiles, ...pwaFiles]);
	const manifest: unknown = await Bun.file(join(dist, 'manifest.webmanifest')).json();
	if (!manifest || typeof manifest !== 'object' || !('icons' in manifest) || !('screenshots' in manifest)
		|| !Array.isArray(manifest.icons) || !Array.isArray(manifest.screenshots)) {
		throw new Error('Heavy Rig PWA manifest is missing icons or screenshots');
	}
	const images: readonly unknown[] = [...manifest.icons, ...manifest.screenshots];
	for (const image of images) {
		if (!image || typeof image !== 'object' || !('src' in image) || typeof image.src !== 'string'
			|| !image.src.startsWith('./pwa/') || !files.has(image.src.slice(2))) {
			throw new Error(`Missing or invalid PWA image: ${JSON.stringify(image)}`);
		}
	}
	const assets = await Promise.all([...files].sort().map(async function (path) {
		const file = Bun.file(join(dist, path));
		const hash = Bun.CryptoHasher.hash('sha256', await file.bytes(), 'base64');
		return { path, integrity: `sha256-${hash}` };
	}));
	const precache = JSON.stringify(assets);
	const workerEntry = join(projectRoot, 'src/pwa/service-worker.ts');
	const version = new Bun.CryptoHasher('sha256').update(precache).update(await Bun.file(workerEntry).bytes()).digest('hex');
	const worker = await Bun.build({
		entrypoints: [workerEntry],
		outdir: dist,
		naming: 'sw.js',
		target: 'browser',
		minify: true,
		define: {
			PRECACHE: precache,
			VERSION: JSON.stringify(version),
		},
	});
	if (!worker.success) throw new AggregateError(worker.logs, 'Heavy Rig service worker build failed');
};
