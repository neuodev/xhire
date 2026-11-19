import { route } from "@xhire/common";
import { type NextRequest, NextResponse } from "next/server";

import { isKeptOffPreview } from "@/auth/preview";
import { PATH_HEADER } from "@/auth/session";

/**
 * Next 16's proxy (formerly middleware). It runs on the Node.js runtime, which OpenNext's
 * Cloudflare build supports experimentally; `next build` warns about it on every build.
 *
 * It passes the page asked for to the server (PATH_HEADER), so protect() can bring someone
 * signed out back to it after sign-in. Access is checked where the resource is (each page,
 * layout, route and server action: see src/auth/session.ts), not by matching URLs here, which can
 * drift from how Next routes requests. The one check here is the preview deployment's, as it
 * covers every request alike: anyone can sign up on p.xhire.net, and a signed-in account not on
 * its allowlist goes to /private, whatever it asked for (isKeptOffPreview).
 */
export default async function proxy(request: NextRequest) {
	const keptOff = await isKeptOffPreview(request);
	if (keptOff) return NextResponse.redirect(new URL(route("privatePreview"), request.url));

	const headers = new Headers(request.headers);
	headers.set(PATH_HEADER, request.nextUrl.pathname + request.nextUrl.search);
	return NextResponse.next({ request: { headers } });
}

export const config = {
	/** Every route but Next's own and files (a URL ending in a file's extension), as only pages are returned to. */
	matcher: [
		"/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
	],
};
