import { join, relative } from 'node:path';

export const projectRoot = join(import.meta.dir, '..');

const buildPages = async function (outdir: string, pages: readonly string[]) {
	const result = await Bun.build({
		entrypoints: pages.map(function (page) { return join(projectRoot, page); }),
		outdir,
		target: 'browser',
		minify: true,
		conditions: ['browser', 'production'],
		define: { 'process.env.NODE_ENV': '"production"' },
	});
	if (!result.success) throw new AggregateError(result.logs, 'Heavy Rig build failed');
	return result.outputs.map(function (output) { return relative(outdir, output.path); });
};

export const buildGame = async function (outdir: string, extraPages: readonly string[] = []): Promise<string[]> {
	// Keep the playable game's output graph separate from the optional studies.
	const gameFiles = await buildPages(outdir, ['index.html']);
	if (extraPages.length > 0) await buildPages(outdir, extraPages);
	const publicDir = join(projectRoot, 'public');
	for await (const path of new Bun.Glob('**/*').scan({ cwd: publicDir, onlyFiles: true })) {
		const file = Bun.file(join(publicDir, path));
		if ((await file.slice(0, 80).text()).startsWith('version https://git-lfs.github.com/spec/v1\n')) {
			throw new Error(`Unresolved Git LFS asset: public/${path}; run git lfs pull --include='public/**' --exclude=''`);
		}
		await Bun.write(join(outdir, path), file);
		gameFiles.push(path);
	}
	return gameFiles;
};
