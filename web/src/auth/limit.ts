import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { OrgId } from "@xhire/common";
import { headers } from "next/headers";

/**
 * How many requests of a kind we take a minute (wrangler.jsonc, `ratelimits`), counted by what
 * they are about and by the IP they come from: signing in, inviting to a company and reading an
 * app's document, each counted apart, so inviting someone never spends their own sign-in limit.
 * The IP is Cloudflare's `cf-connecting-ip`, which `next dev` does not send, so there an IP's
 * limits never apply.
 */

/**
 * Whether a sign-in request about `key` is within its limits: 5 a minute for one key, and 10 from
 * one IP. The key is what the request is about: the email asking for a code or signing in, or the
 * pending code's id a guess is for, so guesses at one code are limited wherever they come from.
 * An email and a code's id (a UUID) never look alike, so they share the one limit without counting
 * against each other.
 *   withinLimits("galal@xhire.net"), its 6th this minute → false
 *   withinLimits("0b6f…"), a code's 3rd guess this minute, the IP's 4th request → true
 */
export function withinLimits(key: string): Promise<boolean> {
	const env = getCloudflareContext().env;
	return withinKeyAndIpLimits({ key, byKey: env.AUTH_KEY_LIMIT, byIp: env.AUTH_IP_LIMIT });
}

/**
 * Whether a message from /contact (server/contact.ts) is within its limits, which are its own, so
 * messages never use up sign-in's: 2 a minute from one email, and 5 from one IP.
 */
export function withinContactLimits(email: string): Promise<boolean> {
	const env = getCloudflareContext().env;
	return withinKeyAndIpLimits({
		key: email,
		byKey: env.CONTACT_EMAIL_LIMIT,
		byIp: env.CONTACT_IP_LIMIT,
	});
}

/**
 * Whether the request's IP may have us read one more app's Client ID Metadata Document
 * (oauth/client.ts): 20 a minute, as the consent page reads them for anyone, signed out included.
 */
export function withinDocumentLimit(): Promise<boolean> {
	return withinIpLimit(getCloudflareContext().env.CLIENT_DOCUMENT_LIMIT);
}

/** Whether a request about `key` is within the key's limit, then its IP's. */
async function withinKeyAndIpLimits({
	key,
	byKey,
	byIp,
}: {
	/** What the request is about: an email, or a pending code's id. */
	key: string;
	/** The limit counted by it. */
	byKey: RateLimit;
	/** The limit counted by the request's IP. */
	byIp: RateLimit;
}): Promise<boolean> {
	const keyCount = await byKey.limit({ key });
	if (!keyCount.success) return false;
	return withinIpLimit(byIp);
}

/** Whether the request's IP is within `limit`; always, with no IP to count, under `next dev`. */
async function withinIpLimit(limit: RateLimit): Promise<boolean> {
	const ip = (await headers()).get("cf-connecting-ip");
	if (ip === null) return true;
	const ipCount = await limit.limit({ key: ip });
	return ipCount.success;
}

/**
 * Whether the company may email another invitation: 20 a minute from one company, whichever of
 * its admins sends them, so inviting a team of 20 goes through and the 21st waits a minute.
 */
export async function withinInviteLimit(orgId: OrgId): Promise<boolean> {
	const byCompany = await getCloudflareContext().env.INVITE_LIMIT.limit({ key: orgId });
	return byCompany.success;
}
