import "server-only";

import { CODE_LIFETIME_MS, isDev, msOf, type OrgId, safe, type UserId } from "@xhire/common";
import type { Session, SignedIn } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { routeBack } from "@/auth/back";
import { describeDevice } from "@/auth/device";

/** The page asked for, its path and query, as the proxy passes it: "/c/applications/0b6f…?tab=video". */
export const PATH_HEADER = "x-path";

/**
 * The session cookie: its value is the session's token (models/sessions.ts). The proxy reads it
 * too, on preview (auth/preview.ts).
 */
export const SESSION_COOKIE = "session";

/**
 * The device cookie: its value is the browser's token (models/devices.ts), which signing out
 * keeps, so a browser confirmed once needs no code again.
 */
const DEVICE_COOKIE = "device";

/**
 * How long the browser keeps either cookie, in seconds: the most browsers allow, 400 days, from
 * the last sign-in. The session's own expiry, in D1, decides when it ends.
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
 * Signs the user in on this browser, in their organization (null for none): starts their session,
 * confirms the browser for them, and sets both cookies. Every session starts after a proof (an
 * emailed code, Google, or a browser confirmed before), so it confirms the browser too. For a
 * server action.
 */
export async function startSession({
	userId,
	orgId,
}: Pick<Session, "userId" | "orgId">): Promise<void> {
	const jar = await cookies();
	const device = describeDevice((await headers()).get("user-agent"));
	const [sessionToken, deviceToken] = await Promise.all([
		models.sessions.start({ userId, orgId, device }),
		models.devices.confirm({ userId, token: jar.get(DEVICE_COOKIE)?.value }),
	]);
	jar.set(SESSION_COOKIE, sessionToken, serverCookie(COOKIE_MAX_AGE_S));
	jar.set(DEVICE_COOKIE, deviceToken, serverCookie(COOKIE_MAX_AGE_S));
}

/** Whether the user confirmed this browser, so their password alone signs them in here. */
export async function isConfirmedBrowser(userId: UserId): Promise<boolean> {
	const token = (await cookies()).get(DEVICE_COOKIE)?.value;
	if (token === undefined) return false;
	return models.devices.isConfirmed({ userId, token });
}

/**
 * The company the user joined first, which signing in starts their session in; none for a
 * candidate, or a recruiter yet to set one up.
 */
export async function readFirstCompany(userId: UserId): Promise<OrgId | null> {
	const first = (await models.members.listForUser(userId)).at(0);
	if (first === undefined) return null;
	return first.orgId;
}

/**
 * Whether the session was signed in within a code's lifetime, as one a reset code just started is:
 * only such a session may set a new password without the old one, so an old session, stolen or
 * left open, cannot. Extending a session never changes when it started.
 *   started 3 minutes ago → true;  12 minutes ago → false
 */
export function isRecentSignIn(session: Pick<Session, "createdAt">): boolean {
	return Date.now() - session.createdAt < CODE_LIFETIME_MS;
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
