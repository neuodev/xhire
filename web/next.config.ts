/**
 * Next's config for web: the dev overlay off, the size a server action takes, what `next dev`
 * resolves for Cloudflare's own modules, and the headers our pages answer with.
 */
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import { route } from "@xhire/common";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

/**
 * Where a Micropub client finds our endpoint, given xhire.net or a page of the blog
 * (https://www.w3.org/TR/micropub/#endpoint-discovery): a Link header naming it, relative to the
 * page, so it holds locally and in production alike (docs/micropub.md).
 *   GET https://xhire.net/blog → Link: </micropub>; rel="micropub"
 */
const MICROPUB_LINK = { key: "Link", value: '</micropub>; rel="micropub"' };

/** The pages a client may be given to find it: the home page, the blog, and each post. */
const MICROPUB_PAGES = ["/", "/blog", "/blog/:slug"];

/**
 * Keeps a page out of other sites' frames, where a page laid over it could trick a click
 * (clickjacking): CSP's frame-ancestors, and X-Frame-Options for browsers before it.
 */
const NO_FRAMES = [
	{ key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
	{ key: "X-Frame-Options", value: "DENY" },
];

const nextConfig: NextConfig = {
	devIndicators: false,
	experimental: {
		/** A CV is uploaded through a server action: up to 5 MB, and the form's other fields. */
		serverActions: { bodySizeLimit: "6mb" },
	},
	turbopack: {
		/** `cloudflare:workers` exists only inside workerd, not in the Node server `next dev` runs. */
		resolveAlias: { "cloudflare:workers": "./src/server/workers.ts" },
	},
	/**
	 * The Micropub endpoint's Link on each page a client may be given, and the consent page, where a
	 * click on Connect lets an app act as the account, out of frames.
	 */
	headers: async () => [
		...MICROPUB_PAGES.map((source) => ({ source, headers: [MICROPUB_LINK] })),
		{ source: route("oauthAuthorize"), headers: NO_FRAMES },
	],
};

/** Points next-intl at src/i18n/request.ts, which loads the messages for each request. */
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);

/**
 * Exposes the wrangler.jsonc bindings (D1, R2, KV) to `next dev` through getCloudflareContext, each
 * simulated on this machine; emails are only logged. SEND_EMAILS=true in .env.development.local
 * sends them for real instead, through Cloudflare (wrangler.jsonc's remote EMAIL binding): it needs
 * `wrangler login` to xhire's account, and startup takes a few seconds longer to connect, during
 * which a page fails to reach the bindings until reloaded.
 */
initOpenNextCloudflareForDev({ remoteBindings: process.env.SEND_EMAILS === "true" });
