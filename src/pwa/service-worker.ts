declare const self: ServiceWorkerGlobalScope;
declare const VERSION: string;
declare const PRECACHE: readonly { readonly path: string; readonly integrity: string }[];

const scope = self.registration.scope;
const prefix = `heavy-rig:${scope}:`;
const cacheName = prefix + VERSION;
const index = new URL('index.html', scope).href;
const files = PRECACHE.map(function ({ path, integrity }) {
	return { url: new URL(path, scope).href, integrity };
});
const urls = new Set(files.map(function ({ url }) { return url; }));

self.addEventListener('install', function (event) {
	event.waitUntil((async function () {
		const cache = await caches.open(cacheName);
		// A static deployment can briefly serve files from two builds. Only accept a
		// complete, matching set and leave the previous worker in place on failure.
		try {
			await cache.addAll(files.map(function ({ url, integrity }) {
				return new Request(url, { cache: 'no-cache', integrity });
			}));
		} catch (error) {
			await caches.delete(cacheName);
			throw error;
		}
	})());
});

self.addEventListener('activate', function (event) {
	event.waitUntil((async function () {
		const old = (await caches.keys()).filter(function (key) {
			return key.startsWith(prefix) && key !== cacheName;
		});
		await Promise.all(old.map(function (key) { return caches.delete(key); }));
		await self.clients.claim();
	})());
});

self.addEventListener('fetch', function (event) {
	const { request } = event;
	if (request.method !== 'GET' || request.headers.has('Range')) return;
	const url = new URL(request.url);
	// Fragment selectors (including external SVG symbols) share their file's cache entry.
	url.hash = '';
	// Ignore preview navigations, external services, and out-of-build resources.
	let key = url.href;
	if (request.mode === 'navigate') {
		const page = url.origin + url.pathname;
		if ((page !== scope && page !== index) || url.searchParams.has('rig-test')) return;
		key = index;
	} else if (!urls.has(key)) return;
	event.respondWith((async function () {
		const cache = await caches.open(cacheName);
		return (await cache.match(key)) ?? fetch(request);
	})());
});

export {};
