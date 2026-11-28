import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGame, projectRoot } from './build-game';

const dist = join(projectRoot, 'dist');
await rm(dist, { recursive: true, force: true });

await buildGame(dist, ['warden-preview.html', 'models-preview.html', 'warden-stress.html', 'authored-mech-study.html', 'kestrel-study.html', 'maul-study.html']);

for (const alias of ['kestrel-preview.html', 'maul-preview.html']) {
	await Bun.write(join(dist, alias), Bun.file(join(dist, 'index.html')));
}

for (const path of ['CNAME', '.nojekyll']) {
	await Bun.write(join(dist, path), Bun.file(join(projectRoot, path)));
}
console.log('Built Heavy Rig in dist/');
await import('./build-warden-study');
await import('./build-models-study');
