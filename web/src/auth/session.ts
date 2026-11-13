import "server-only";

import { isDev, msOf, safe } from "@xhire/common";
import type { Session, SignedIn } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { routeBack } from "@/auth/back";
import { describeDevice } from "@/auth/device";
import { PATH_HEADER } from "@/proxy";

/** The session cookie: its value is the session's token (models/sessions.ts). */
const SESSION_COOKIE = "session";

/**
 * How long the browser keeps the cookie, in seconds: the most browsers allow, 400 days. The
 * session's own expiry, in D1, decides when it ends.
 */
const COOKIE_MAX_AGE_S = msOf("400d") / 1000;

/**
 * Options for a cookie only the server reads, kept `maxAge` seconds: hidden from scripts, and sent
 * over HTTPS only, but under `next dev`.
 */
export function serverCookie(maxAge: number) {
	return { httpOnly: true, secure: !isDev(), sameSite: "lax", path: "/", maxAge } as const;
}

/**
 * Signs the user in on this browser, in their organization (null for none): starts their session
 * and sets its cookie. For a server action.
 */
export async function startSession({
	userId,
	orgId,
}: Pick<Session, "userId" | "orgId">): Promise<void> {
	const device = describeDevice((await headers()).get("user-agent"));
	const token = await models.sessions.start({ userId, orgId, device });
	(await cookies()).set(SESSION_COOKIE, token, serverCookie(COOKIE_MAX_AGE_S));
}

/** Signs out on this browser: ends its session and clears its cookie. For a server action. */
export async function endSession(): Promise<void> {
	const jar = await cookies();
	const token = jar.get(SESSION_COOKIE)?.value;
	if (token === undefined) return;
	await models.sessions.end(token);
	jar.delete(SESSION_COOKIE);
}

/**
 * Who is signed in, from the session cookie: their session and their user, in one query, or null:
 *   → { session: { id: "9b1e…", orgId: "7c1d…", … }, user: { id: "3f9a…", type: "recruiter" } }
 * Read once per request (React's cache), however many guards ask, so no guard reads D1 to tell a
 * candidate, a recruiter or staff apart.
 */
export const auth = cache(async (): Promise<SignedIn | null> => {
	const token = (await cookies()).get(SESSION_COOKIE)?.value;
	if (token === undefined) return null;
	return models.sessions.read(token);
});

/**
 * Who views a page that only offers the signed-in more (analytics, a blog post's Edit): as auth(),
 * with a failure to tell read as signed out, so a D1 outage costs that extra, never the page.
 * Guards use auth() and protect(), which fail, as they cannot let anyone in unchecked.
 *   signed in → their session and user;  signed out, or D1 down → null
 */
export async function readViewer(): Promise<SignedIn | null> {
	const signedIn = await safe(auth());
	if (signedIn.errored()) return null;
	return signedIn.unwrap();
}

/**
 * Who is signed in; anyone signed out goes to sign-in, then back to the page they asked for:
 *   /c/applications/0b6f… → /sign-in?redirectUrl=%2Fc%2Fapplications%2F0b6f…
 */
export async function protect(): Promise<SignedIn> {
	const signedIn = await auth();
	if (signedIn !== null) return signedIn;
	redirect(routeBack("signIn", await readRequestedPage()));
}

/**
 * The page asked for, its path and query, as the proxy passes it (PATH_HEADER), for a guard that
 * sends someone elsewhere first (sign-in, onboarding) to send them back to after; null when there
 * is none: "/c/applications/0b6f…?tab=video".
 */
export async function readRequestedPage(): Promise<string | null> {
	return (await headers()).get(PATH_HEADER);
}
