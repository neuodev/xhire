import "server-only";

import type { VaultOrigin } from "@xhire/db/worker";

/**
 * Where a request came from, as the vault's log keeps it, from the headers Cloudflare adds to
 * every request it passes on: the client's IP (CF-Connecting-IP), its country (CF-IPCountry, an
 * ISO code), and the request's ray id (CF-Ray), with its user agent. `next dev` has no Cloudflare
 * in front of it, so locally the IP comes from X-Forwarded-For, which Next sets, and the rest is
 * null.
 *
 *   CF-Connecting-IP: 197.34.1.20, CF-IPCountry: EG, CF-Ray: 8f1c2a3b4d5e6f70-CAI
 *   → { ip: "197.34.1.20", country: "EG", userAgent: "Mozilla/5.0 …", ray: "8f1c…-CAI" }
 */
export function originOf(headers: Headers): VaultOrigin {
	return {
		ip: present(headers.get("cf-connecting-ip")) ?? forwardedFor(headers),
		country: present(headers.get("cf-ipcountry")),
		userAgent: present(headers.get("user-agent")),
		ray: present(headers.get("cf-ray")),
	};
}

/** The first address X-Forwarded-For lists, the client's: "197.34.1.20, 10.0.0.1" → "197.34.1.20". */
function forwardedFor(headers: Headers): string | null {
	const first = headers.get("x-forwarded-for")?.split(",").at(0);
	if (first === undefined) return null;
	return present(first.trim());
}

/** A header's value, or null when it is missing or empty. */
function present(value: string | null): string | null {
	if (value === null || value === "") return null;
	return value;
}
