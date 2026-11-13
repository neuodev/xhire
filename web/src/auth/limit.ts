import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import { headers } from "next/headers";

/**
 * Whether a sign-in request about `email` is within its limits (wrangler.jsonc, `ratelimits`): 5 a
 * minute for one email, and 10 from one IP. The IP is Cloudflare's `cf-connecting-ip`, which
 * `next dev` does not send, so there only the email's limit applies.
 */
export async function withinLimits(email: string): Promise<boolean> {
	const env = getCloudflareContext().env;
	const byEmail = await env.AUTH_EMAIL_LIMIT.limit({ key: email });
	if (!byEmail.success) return false;

	const ip = (await headers()).get("cf-connecting-ip");
	if (ip === null) return true;
	const byIp = await env.AUTH_IP_LIMIT.limit({ key: ip });
	return byIp.success;
}
