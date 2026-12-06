// SPDX-License-Identifier: MIT
// Copyright (C) 2026 metecode67
// Cross-origin isolation for a host that cannot send the page's headers
// (GitHub Pages; a KW_PAGES=1 build, vite.config.ts). Registered by
// src/isolate.ts at the page's base, it answers the page's documents and
// worker scripts from the network with COOP same-origin and COEP
// require-corp added, as the Node server and Vercel send them (Nitro's route
// rules), so the page gets SharedArrayBuffer: worker mode's shared
// transport and several CPUs. Every other request goes to the network
// without it. The guest preview's documents (<base>vm/) are vm-sw.js's,
// whose scope is narrower and so wins.
//
// A plain script, not a module, and not part of the TypeScript build, like
// vm-sw.js.
"use strict";

const ISOLATION = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" };

// A new coi-sw.js takes over at once; claiming the open pages makes
// isolate.ts reload them into isolation.
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => {
	event.waitUntil((async () => {
		// Navigation preload: the document's request starts while this worker starts.
		if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => {});
		await self.clients.claim();
	})());
});

self.addEventListener("fetch", (event) => {
	const req = event.request;
	if (new URL(req.url).origin !== location.origin) return;
	const navigate = req.mode === "navigate";
	if (!navigate && req.destination !== "worker" && req.destination !== "sharedworker") return;
	event.respondWith(isolated(event, navigate));
});

async function isolated(event, navigate) {
	const preload = navigate && event.preloadResponse ? await event.preloadResponse.catch(() => undefined) : undefined;
	const res = preload || await fetch(event.request);
	// A redirect (opaque) or a network error: as it is.
	if (res.type === "opaqueredirect" || res.status === 0) return res;
	const headers = new Headers(res.headers);
	for (const [k, v] of Object.entries(ISOLATION)) headers.set(k, v);
	return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
