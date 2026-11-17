import { clerkMiddleware } from "@clerk/nextjs/server";
import { asUserId, findDeploymentByOrigin, readOrigin, route } from "@xhire/common";
import { NextResponse } from "next/server";

import { isAllowedOnPreview } from "@/auth/preview";

/**
 * Next 16's proxy (formerly middleware). It runs on the Node.js runtime, which OpenNext's
 * Cloudflare build supports experimentally; `next build` warns about it on every build.
 *
 * Clerk's middleware reads the session here, so auth() works everywhere. Access to a resource is
 * checked where the resource is (each page, layout, route and server action: see
 * src/auth/recruiter.ts), not by matching URLs here, which can drift from how Next routes
 * requests. The one check here is the preview deployment's, as it covers every request alike:
 * p.xhire.net shares production's Clerk, so anyone can sign up there, and a signed-in account
 * not on its allowlist (deployment/allowlist.ts) goes to /private, whatever it asked for.
 *   p.xhire.net, signed out                 → as asked (sign-in, the landing)
 *   p.xhire.net, me@ahmedghait.com          → as asked
 *   p.xhire.net, galal@example.com          → /private
 *   xhire.net, anyone                       → as asked
 */
export default clerkMiddleware(async (auth, request) => {
	/** Only preview is held to the allowlist, and /private itself is open to whoever is sent there. */
	const deployment = findDeploymentByOrigin(readOrigin(request));
	if (deployment !== "preview") return;
	if (request.nextUrl.pathname === route("privatePreview")) return;

	/** A signed-out visitor may sign in; a signed-in one not on the allowlist goes to /private. */
	const session = await auth();
	if (session.userId === null) return;
	const allowed = await isAllowedOnPreview(asUserId(session.userId));
	if (allowed) return;
	return NextResponse.redirect(new URL(route("privatePreview"), request.url));
});

export const config = {
	matcher: [
		// Every route except Next internals and static files, unless found in search params.
		"/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
		// Always for API routes.
		"/(api|trpc)(.*)",
		// Our questions' images, which end in a file's extension yet are served only to recruiters,
		// and to a candidate whose job's question shows them.
		"/r/questions/(.*)",
		"/c/applications/(.*)/question/(.*)",
	],
};
