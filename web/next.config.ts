/**
 * Next's config for web: the dev overlay off, the size a server action takes, what `next dev`
 * resolves for Cloudflare's own modules, and the headers our public pages answer with.
 */
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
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
	/** The Micropub endpoint's Link on each page a client may be given. */
	headers: async () => MICROPUB_PAGES.map((source) => ({ source, headers: [MICROPUB_LINK] })),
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
