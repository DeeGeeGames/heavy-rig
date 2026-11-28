import { join } from 'node:path';

export const projectRoot = join(import.meta.dir, '..');

export const buildGame = async function (outdir: string, extraPages: readonly string[] = []): Promise<void> {
	const result = await Bun.build({
		entrypoints: ['index.html', ...extraPages].map(function (page) { return join(projectRoot, page); }),
		outdir,
		target: 'browser',
		minify: true,
		conditions: ['browser', 'production'],
		define: { 'process.env.NODE_ENV': '"production"' },
	});
	if (!result.success) throw new AggregateError(result.logs, 'Heavy Rig build failed');

	const publicDir = join(projectRoot, 'public');
	for await (const path of new Bun.Glob('**/*').scan({ cwd: publicDir, onlyFiles: true })) {
		const file = Bun.file(join(publicDir, path));
		if ((await file.slice(0, 80).text()).startsWith('version https://git-lfs.github.com/spec/v1\n')) {
			throw new Error(`Unresolved Git LFS asset: public/${path}; run git lfs pull --include='public/**' --exclude=''`);
		}
		await Bun.write(join(outdir, path), file);
	}
};
