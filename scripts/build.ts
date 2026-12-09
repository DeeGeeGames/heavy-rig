import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { buildGame, projectRoot } from './build-game';
import { buildPwa } from './build-pwa';

const dist = join(projectRoot, 'dist');
const measurementId = Bun.env['GA_MEASUREMENT_ID']?.trim();
if (measurementId && !/^G-[A-Z0-9]+$/.test(measurementId)) {
	throw new Error('GA_MEASUREMENT_ID must be a GA4 web stream measurement ID (G-…).');
}

await rm(dist, { recursive: true, force: true });

const gameFiles = await buildGame(dist, ['warden-preview.html', 'models-preview.html', 'warden-stress.html', 'authored-mech-study.html', 'kestrel-study.html', 'maul-study.html']);

for (const alias of ['kestrel-preview.html', 'maul-preview.html']) {
	await Bun.write(join(dist, alias), Bun.file(join(dist, 'index.html')));
}

for (const path of ['CNAME', '.nojekyll']) {
	await Bun.write(join(dist, path), Bun.file(join(projectRoot, path)));
}

// Tag only the public game entry page, not the model previews or desktop build.
if (measurementId) {
	const index = Bun.file(join(dist, 'index.html'));
	const html = await index.text();
	if (!html.includes('<head>')) throw new Error('Missing <head> in built index.html for the Google tag.');
	const hostname = (await Bun.file(join(dist, 'CNAME')).text()).trim();
	const origin = new URL(`https://${hostname}`).origin;
	const source = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
	const tag = `<script>
if (location.origin === ${JSON.stringify(origin)}) {
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('config', ${JSON.stringify(measurementId)}, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = ${JSON.stringify(source)};
  document.head.appendChild(script);
}
</script>`;
	await Bun.write(index, html.replace('<head>', `<head>\n${tag}`));
}

await buildPwa(dist, gameFiles);
console.log('Built Heavy Rig in dist/');
await import('./build-warden-study');
await import('./build-models-study');
