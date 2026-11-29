import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { OrgId } from "@xhire/common";
import { headers } from "next/headers";

/**
 * The limits on requests that send someone an email (wrangler.jsonc, `ratelimits`), so no one
 * floods an inbox: signing in, and inviting to a company, each counted apart, so inviting
 * someone never spends their own sign-in limit.
 */

/**
 * Whether a sign-in request about `email` is within its limits: 5 a minute for one email, and 10
 * from one IP. The IP is Cloudflare's `cf-connecting-ip`, which `next dev` does not send, so there
 * only the email's limit applies.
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

/**
 * Whether the company may email another invitation: 20 a minute from one company, whichever of
 * its admins sends them, so inviting a team of 20 goes through and the 21st waits a minute.
 */
export async function withinInviteLimit(orgId: OrgId): Promise<boolean> {
	const byCompany = await getCloudflareContext().env.INVITE_LIMIT.limit({ key: orgId });
	return byCompany.success;
}
