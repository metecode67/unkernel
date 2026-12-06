// SPDX-License-Identifier: MIT
// Copyright (C) 2026 metecode67
// A CORS proxy for Debian's archive, as a Cloudflare Worker, for a page the
// project's mirror (mirror.unkernel.dev) does not answer: it answers only
// the origins it knows, and github.io is not one, so apt in the guest gets
// 403 there. It serves https://deb.debian.org/debian/ and /debian-security/
// under the same paths, GET and HEAD, with Range and conditional requests,
// to the origins in the ORIGINS variable (comma-separated, e.g.
// https://<owner>.github.io; unset: every origin). Nothing else: it is no
// open proxy. apt checks what comes through it (the signed InRelease, then
// each file's hash), so the proxy needs no trust beyond availability.
//
// Deploy (Cloudflare's free plan): Workers & Pages > Create > Worker, paste
// this file, Deploy; under Settings > Variables add ORIGINS. Then build the
// page with KW_ROUTES=deb.debian.org=https://<worker>.<account>.workers.dev
// (on GitHub Pages: the repository variable KW_ROUTES, Settings > Secrets
// and variables > Actions > Variables, and run the Pages workflow again).
// .agents/web.md, Running and deploying.

const UPSTREAM = "https://deb.debian.org";
/** Debian's archive and its security archive: the paths apt asks for. */
const PATHS = /^\/(debian|debian-security)\//;
/** Request headers passed on (and allowed in a preflight). */
const FORWARD = ["range", "if-range", "if-modified-since", "if-none-match"];
/** Response headers the page may read. */
const EXPOSE = "Content-Length, Content-Range, Accept-Ranges, ETag, Last-Modified, Content-Encoding";

export default {
	async fetch(request, env) {
		const origin = request.headers.get("origin");
		const allowed = (env?.ORIGINS ?? "").split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
		if (origin && allowed.length && !allowed.includes(origin)) return text(403, "Origin not allowed", null);
		const cors = {
			"access-control-allow-origin": allowed.length && origin ? origin : "*",
			"access-control-expose-headers": EXPOSE,
			"cross-origin-resource-policy": "cross-origin",
			...(allowed.length ? { vary: "Origin" } : {}),
		};
		if (request.method === "OPTIONS") {
			return new Response(null, {
				status: 204,
				headers: {
					...cors,
					"access-control-allow-methods": "GET, HEAD, OPTIONS",
					"access-control-allow-headers": "Range, If-Range, If-Modified-Since, If-None-Match",
					"access-control-max-age": "86400",
				},
			});
		}
		if (request.method !== "GET" && request.method !== "HEAD") return text(405, "GET and HEAD only", cors);
		const url = new URL(request.url);
		if (!PATHS.test(url.pathname)) return text(404, "Debian's /debian/ and /debian-security/ only", cors);
		const headers = new Headers();
		for (const h of FORWARD) {
			const v = request.headers.get(h);
			if (v !== null) headers.set(h, v);
		}
		const res = await fetch(UPSTREAM + url.pathname + url.search, { method: request.method, headers, redirect: "follow" });
		const out = new Headers(res.headers);
		for (const [k, v] of Object.entries(cors)) out.set(k, v);
		return new Response(res.body, { status: res.status, statusText: res.statusText, headers: out });
	},
};

function text(status, msg, cors) {
	return new Response(`${msg}\n`, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...(cors ?? {}) } });
}
