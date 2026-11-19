/**
 * Who may use the preview deployment, and who gets the development tools (the command palette,
 * the inspector, account switching): everyone under `next dev`; on preview, the accounts whose
 * email is on the allowlist (deployment/allowlist.ts); on the product, nobody. Every email in D1
 * was proven with a code or Google before its account could sign in, so the session's email is
 * the account's own.
 *
 *   build      deployment  account          dev tools
 *   next dev   main        anyone           yes
 *   production preview     allowlisted      yes
 *   production preview     anyone else      no (the proxy sends them to /private)
 *   production main        anyone           no
 */
import "server-only";

import { isDev, route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import type { NextRequest } from "next/server";

import { readViewer, SESSION_COOKIE } from "@/auth/session";
import { isPreviewEmail } from "@/deployment/allowlist";
import { readCurrentDeployment } from "@/deployment/current";

/**
 * Whether the proxy sends the request to /private: on preview, from a browser signed in as an
 * account not on its allowlist, whatever page it asked for but /private itself. Signed out, a
 * visitor may still sign in; on the product, nobody is sent there.
 *   p.xhire.net, signed out                   → false (sign-in, the landing)
 *   p.xhire.net, me@ahmedghait.com            → false
 *   p.xhire.net, galal@xhire.net, /r/jobs     → true
 *   p.xhire.net, galal@xhire.net, /private    → false
 *   xhire.net, anyone                         → false
 */
export async function isKeptOffPreview(request: NextRequest): Promise<boolean> {
	if (readCurrentDeployment() !== "preview") return false;
	if (request.nextUrl.pathname === route("privatePreview")) return false;

	/** The browser's session, read from its cookie as auth() does, which the proxy cannot call. */
	const token = request.cookies.get(SESSION_COOKIE)?.value;
	if (token === undefined) return false;
	const signedIn = await models.sessions.read(token);
	if (signedIn === null) return false;
	return !isPreviewEmail(signedIn.user.email);
}

/**
 * Whether whoever sends this request gets the development tools: always under `next dev`; on
 * preview, a signed-in allowlisted account; never on the product, where no session is read. A
 * session D1 fails to read gets none, so the page still renders.
 */
export async function hasDevTools(): Promise<boolean> {
	if (isDev()) return true;
	if (readCurrentDeployment() !== "preview") return false;
	const viewer = await readViewer();
	if (viewer === null) return false;
	return isPreviewEmail(viewer.user.email);
}

/**
 * Throws outside the development tools' reach (hasDevTools): every server action behind the
 * command palette calls it first, as a server action is a public endpoint anyone can call.
 */
export async function requireDevTools(): Promise<void> {
	const allowed = await hasDevTools();
	if (!allowed) throw new Error("This is for development and the preview's team only");
}
