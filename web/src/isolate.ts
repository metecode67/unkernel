// SPDX-License-Identifier: MIT
// Copyright (C) 2026 metecode67
// Cross-origin isolation where the host cannot send COOP/COEP (a KW_PAGES=1
// build for GitHub Pages: vite.config.ts): public/coi-sw.js adds them to
// the page's documents, so a load it answers is isolated. The first load
// (no worker yet), a hard reload (which bypasses it) or a page whose
// worker was updated is not: register the worker, wait until it controls
// this page and load it again, at most once per tab session. A browser
// that still does not isolate the page runs it without (one CPU, the
// page's thread: config.ts), as on any other host without the headers.

const BASE = import.meta.env.BASE_URL;
/** sessionStorage: this tab reloaded into isolation already. */
const RELOADED_KEY = "kw-coi-reload";
/** The worker must control the page within this, else the page runs without isolation. */
const CONTROL_MS = 5000;

/**
 * True when the page is loading again (main.tsx then starts nothing);
 * false to go on, isolated or not.
 */
export async function isolate(): Promise<boolean> {
	if (!__KW_ISOLATE_SW__) return false;
	let reloaded = false;
	try {
		reloaded = sessionStorage.getItem(RELOADED_KEY) !== null;
		if (crossOriginIsolated) sessionStorage.removeItem(RELOADED_KEY);
	} catch { /* no storage: at most the reload below, whose guard then cannot hold */ }
	if (crossOriginIsolated || !isSecureContext || !("serviceWorker" in navigator)) return false;
	const sw = navigator.serviceWorker;
	try {
		const reg = await sw.register(`${BASE}coi-sw.js`, { scope: BASE, updateViaCache: "none" });
		if (reloaded) return false;
		// Controlled already, or active but bypassed (a hard reload): a plain reload goes through it.
		if (!sw.controller && !reg.active) {
			const controlled = await new Promise<boolean>((resolve) => {
				const timer = setTimeout(() => resolve(false), CONTROL_MS);
				sw.addEventListener("controllerchange", () => { clearTimeout(timer); resolve(true); }, { once: true });
			});
			if (!controlled) return false;
		}
	} catch (e) {
		console.warn(`[isolate] no service worker for cross-origin isolation: ${(e as Error).message}`);
		return false;
	}
	try { sessionStorage.setItem(RELOADED_KEY, "1"); } catch { return false; } // no guard against a reload loop: go on
	location.reload();
	return true;
}
