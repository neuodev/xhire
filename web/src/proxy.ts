import { type NextRequest, NextResponse } from "next/server";

/** The page asked for, its path and query: "/c/applications/0b6f…?tab=video". */
export const PATH_HEADER = "x-path";

/**
 * Next 16's proxy (formerly middleware). It runs on the Node.js runtime, which OpenNext's
 * Cloudflare build supports experimentally; `next build` warns about it on every build.
 *
 * It passes the page asked for to the server (PATH_HEADER), so protect() can bring someone
 * signed out back to it after sign-in. Access is checked where the resource is (each page,
 * layout, route and server action: see src/auth/session.ts), not by matching URLs here, which can
 * drift from how Next routes requests.
 */
export default function proxy(request: NextRequest) {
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
