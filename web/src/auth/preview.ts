/**
 * Who may use the preview deployment, and who gets the development tools (the command palette,
 * the inspector, account switching): everyone under `next dev`; on preview, the accounts whose
 * verified email is on the allowlist (deployment/allowlist.ts); on the product, nobody.
 *
 *   build      deployment  account          dev tools
 *   next dev   main        anyone           yes
 *   production preview     allowlisted      yes
 *   production preview     anyone else      no (the proxy sends them to /private)
 *   production main        anyone           no
 */
import "server-only";

import { auth, clerkClient, type User } from "@clerk/nextjs/server";
import { asUserId, type Deployment, isDev, type UserId } from "@xhire/common";

import { isPreviewEmail } from "@/deployment/allowlist";
import { readCurrentDeployment } from "@/deployment/current";

/**
 * How long a user's preview access is cached in this Worker's memory, in milliseconds: the proxy
 * checks it on every request to preview, and Clerk takes some 0.5 s to answer, so Clerk is asked
 * once a user every 5 minutes: 5 × 60 × 1000 = 300,000 ms. An email changed in Clerk counts
 * within that.
 */
const ACCESS_CACHE_MS = 5 * 60 * 1000;

/** A user's cached preview access, and when it expires (ms since the epoch). */
type CachedAccess = { allowed: Promise<boolean>; expiresAt: number };

/** Each user's cached preview access, by user id. */
const cachedAccessByUser = new Map<UserId, CachedAccess>();

/**
 * Whether the account may use preview: one of its verified emails is on the allowlist. Asks Clerk
 * once a user every ACCESS_CACHE_MS; a failed ask is not cached, so the next request asks again.
 *   me@ahmedghait.com, verified   → true
 *   me@ahmedghait.com, unverified → false
 *   galal@example.com             → false
 */
export async function isAllowedOnPreview(userId: UserId): Promise<boolean> {
	/** The cached access, while it has not expired. */
	const now = Date.now();
	const cachedAccess = cachedAccessByUser.get(userId);
	if (cachedAccess !== undefined && now < cachedAccess.expiresAt) return cachedAccess.allowed;

	/** Clerk asked again, the access cached, and dropped from the cache if the ask fails. */
	const allowed = readUser(userId).then(hasPreviewEmail);
	cachedAccessByUser.set(userId, { allowed, expiresAt: now + ACCESS_CACHE_MS });
	allowed.catch(() => cachedAccessByUser.delete(userId));
	return allowed;
}

/** The account, from Clerk. */
async function readUser(userId: UserId): Promise<User> {
	const clerk = await clerkClient();
	return clerk.users.getUser(userId);
}

/**
 * Whether one of the account's verified emails is on the allowlist:
 *   [me@ahmedghait.com verified] → true;  [me@ahmedghait.com unverified] → false
 */
export function hasPreviewEmail(user: User): boolean {
	return user.emailAddresses.some(
		(email) => email.verification?.status === "verified" && isPreviewEmail(email.emailAddress),
	);
}

/**
 * Whether whoever sends this request gets the development tools: always under `next dev`; on
 * preview, a signed-in allowlisted account; never on the product, where Clerk is not asked.
 */
export async function hasDevTools(): Promise<boolean> {
	if (isDev()) return true;
	return isSignedInOnPreviewAllowlist(readCurrentDeployment());
}

/** Whether the deployment is preview and whoever is signed in is on its allowlist. */
async function isSignedInOnPreviewAllowlist(deployment: Deployment): Promise<boolean> {
	if (deployment !== "preview") return false;
	const session = await auth();
	if (session.userId === null) return false;
	return isAllowedOnPreview(asUserId(session.userId));
}

/**
 * Throws outside the development tools' reach (hasDevTools): every server action behind the
 * command palette calls it first, as a server action is a public endpoint anyone can call.
 */
export async function requireDevTools(): Promise<void> {
	const allowed = await hasDevTools();
	if (!allowed) throw new Error("This is for development and the preview's team only");
}
