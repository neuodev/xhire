import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * Next 16's proxy (formerly middleware). It runs on the Node.js runtime, which OpenNext's
 * Cloudflare build supports experimentally; `next build` warns about it on every build.
 *
 * Clerk's middleware only reads the session here, so auth() works everywhere. Access is
 * checked where the resource is (each page, layout, route and server action: see
 * src/auth/recruiter.ts), not by matching URLs here, which can drift from how Next routes
 * requests.
 */
export default clerkMiddleware();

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
