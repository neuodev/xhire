import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { OrgId } from "@xhire/common";
import { headers } from "next/headers";

/**
 * The limits on requests that email someone or guess at a code (wrangler.jsonc, `ratelimits`):
 * signing in, and inviting to a company, each counted apart, so inviting someone never spends
 * their own sign-in limit.
 */

/**
 * Whether a sign-in request about `key` is within its limits (wrangler.jsonc, `ratelimits`): 5 a
 * minute for one key, and 10 from one IP. The key is what the request is about: the email asking
 * for a code or signing in, or the pending code's id a guess is for, so guesses at one code are
 * limited wherever they come from. An email and a code's id (a UUID) never look alike, so they
 * share the one limit without counting against each other. The IP is Cloudflare's
 * `cf-connecting-ip`, which `next dev` does not send, so there only the key's limit applies.
 *   withinLimits("galal@xhire.net"), its 6th this minute → false
 *   withinLimits("0b6f…"), a code's 3rd guess this minute, the IP's 4th request → true
 */
export async function withinLimits(key: string): Promise<boolean> {
	const env = getCloudflareContext().env;
	const byKey = await env.AUTH_KEY_LIMIT.limit({ key });
	if (!byKey.success) return false;

	const ip = (await headers()).get("cf-connecting-ip");
	if (ip === null) return true;
	const byIp = await env.AUTH_IP_LIMIT.limit({ key: ip });
	return byIp.success;
}

/**
 * Whether the company may email another invitation: 20 a minute from one company, whichever of
 * its admins sends them, so inviting a team of 20 goes through and the 21st waits a minute.
 */
export async function withinInviteLimit(orgId: OrgId): Promise<boolean> {
	const byCompany = await getCloudflareContext().env.INVITE_LIMIT.limit({ key: orgId });
	return byCompany.success;
}
