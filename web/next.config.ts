import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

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
};

/** Points next-intl at src/i18n/request.ts, which loads the messages for each request. */
const withNextIntl = createNextIntlPlugin();

export default withNextIntl(nextConfig);

// Exposes the wrangler.jsonc bindings (D1, R2, KV) to `next dev` through getCloudflareContext.
initOpenNextCloudflareForDev();
