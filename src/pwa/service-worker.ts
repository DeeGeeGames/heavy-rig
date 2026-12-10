import { UPDATE } from './update-protocol';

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

const isGamePage = function (url: URL): boolean {
	const page = url.origin + url.pathname;
	return (page === scope || page === index) && !url.searchParams.has('rig-test');
};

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

self.addEventListener('message', function (event) {
	const { source } = event;
	const reply = event.ports[0];
	if (event.data !== UPDATE.activate || !reply) return;
	event.waitUntil((async function () {
		try {
			if (!source || !('id' in source) || !isGamePage(new URL(source.url)) || self.registration.waiting?.state !== 'installed') {
				reply.postMessage(UPDATE.unavailable);
				return;
			}
			// A waiting worker controls no clients yet. Include clients of the old
			// worker so a restart cannot displace another open copy of the game.
			const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			if (!windows.some(function (client) { return client.id === source.id; })) {
				reply.postMessage(UPDATE.unavailable);
				return;
			}
			if (windows.some(function (client) { return client.id !== source.id && client.url.startsWith(scope); })) {
				reply.postMessage(UPDATE.blocked);
				return;
			}
			await self.skipWaiting();
		} catch {
			reply.postMessage(UPDATE.unavailable);
		} finally { reply.close(); }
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
		if (!isGamePage(url)) return;
		key = index;
	} else if (!urls.has(key)) return;
	event.respondWith((async function () {
		const cache = await caches.open(cacheName);
		return (await cache.match(key)) ?? fetch(request);
	})());
});
