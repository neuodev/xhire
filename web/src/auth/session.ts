/**
 * Who is signed in on this browser, and the cookies that say so: the session's (its token,
 * models/sessions.ts), the device's (a browser confirmed once, models/devices.ts), and those the
 * sign-in flows keep for a while (an emailed code's id, a trip to Google). Every page and guard
 * reads who is signed in through auth(), once a request.
 */
import "server-only";

import { isDev, type OrgId, safe, secondsOf, type UserId } from "@xhire/common";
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
 * What a signing-in cookie's name starts with outside `next dev`: a browser takes a __Host- cookie
 * only when it is Secure, for the whole site (Path=/) and for this host alone (no Domain), so no
 * other host under xhire.net (p.xhire.net, the preview) can plant one that xhire.net then reads.
 */
const HOST_PREFIX = "__Host-";

/**
 * A signing-in cookie's name as the browser keeps it: __Host- prefixed (HOST_PREFIX), but under
 * `next dev`, which serves http, where a browser refuses the Secure that __Host- needs, so there
 * the cookie is plain and not Secure (serverOptions decides both on isDev alike):
 *   "session" → "__Host-session";  under `next dev` → "session"
 */
function hostCookie(name: string): string {
	if (isDev()) return name;
	return `${HOST_PREFIX}${name}`;
}

/**
 * The session cookie: its value is the session's token (models/sessions.ts). The proxy reads it
 * too, on preview (auth/preview.ts).
 */
export const SESSION_COOKIE = hostCookie("session");

/**
 * The device cookie: its value is the browser's token (models/devices.ts), which signing out
 * keeps, so a browser confirmed once needs no code again.
 */
const DEVICE_COOKIE = hostCookie("device");

/** The cookie holding the pending emailed code's id (auth/codes.ts). */
export const CODE_COOKIE = hostCookie("email-code");

/** The cookie that keeps what the trip to Google needs back (auth/google.ts). */
export const GOOGLE_COOKIE = hostCookie("google");

/** The cookie that holds the token of who Google signed in, while they pick the type (auth/google.ts). */
export const SIGNUP_COOKIE = hostCookie("google-signup");

/**
 * How long the browser keeps either cookie, in seconds: the most browsers allow, 400 days, from
 * the last sign-in. The session's own expiry, in D1, decides when it ends.
 */
const COOKIE_MAX_AGE_S = secondsOf("400d");

/**
 * What every cookie only the server reads is set with: hidden from scripts, for the whole site, and
 * sent over HTTPS only, but under `next dev`, as its name is prefixed only then (hostCookie).
 */
function serverOptions() {
	return { httpOnly: true, secure: !isDev(), sameSite: "lax", path: "/" } as const;
}

/**
 * Options for a cookie only the server reads, kept `maxAge` seconds (serverOptions):
 *   serverCookie(600) → { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 }
 */
export function serverCookie(maxAge: number) {
	return { ...serverOptions(), maxAge } as const;
}

/**
 * The cookie to clear, for `cookies().delete()`, with the options it was set with: a browser
 * ignores clearing a __Host- cookie without Secure and Path=/, which Next's delete(name) leaves out.
 *   jar.delete(clearedCookie(SESSION_COOKIE)) → Set-Cookie: __Host-session=; Path=/; Secure; …
 */
export function clearedCookie(name: string) {
	return { name, ...serverOptions() };
}

/**
 * Signs the user in on this browser, in their organization (null for none): starts their session,
 * confirms the browser for them, and sets both cookies. Every session starts after a proof (an
 * emailed code, Google, or a browser confirmed before), so it confirms the browser too. One a
 * reset code starts (`reset`) may set a new password, once (canReset). For a server action.
 */
export async function startSession({
	userId,
	orgId,
	reset,
}: Pick<Session, "userId" | "orgId"> & {
	/** Whether a reset code starts it, which grants it a new password. */
	reset?: boolean;
}): Promise<void> {
	const jar = await cookies();
	/** The browser and system, from its user agent, as the session lists them (auth/device.ts). */
	const device = describeDevice((await headers()).get("user-agent"));
	/**
	 * The session started and the browser confirmed at once, then both tokens set as cookies for
	 * 400 days; the browser's token is the one it had, when it was confirmed before.
	 */
	const [sessionToken, deviceToken] = await Promise.all([
		models.sessions.start({ userId, orgId, device, reset }),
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
 * Whether the session holds a live reset grant, as one a reset code started does for 10 minutes
 * until it is used (models/sessions.ts): only such a session may set a new password without the
 * old one, so any other session, stolen or left open, cannot, however recently it signed in. For a
 * page to show the form; saving uses the grant up in the same batch (Sessions.resetPassword).
 *   a reset code's, 3 minutes on → true;  12 minutes on, or used → false;  a password's → false
 */
export function canReset(session: Pick<Session, "resetExpiresAt">): boolean {
	if (session.resetExpiresAt === null) return false;
	return session.resetExpiresAt > Date.now();
}

/** Signs out on this browser: ends its session and clears its cookie. For a server action. */
export async function endSession(): Promise<void> {
	const jar = await cookies();
	const token = jar.get(SESSION_COOKIE)?.value;
	if (token === undefined) return;
	/** The session ended first, so a failure leaves the cookie for signing out again. */
	await models.sessions.end(token);
	jar.delete(clearedCookie(SESSION_COOKIE));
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
