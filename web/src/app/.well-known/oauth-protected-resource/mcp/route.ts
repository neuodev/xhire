import { metadataCorsOptionsRequestHandler } from "@clerk/mcp-tools/next";
import { corsHeaders, generateClerkProtectedResourceMetadata } from "@clerk/mcp-tools/server";
import { route } from "@xhire/common";
import { getPublicOrigin } from "mcp-handler";
import { z } from "zod";

/**
 * RFC 9728 metadata for /mcp: tells an MCP client (Claude, ChatGPT) that Clerk is the
 * authorization server to sign recruiters in with. Public, and readable cross-origin.
 *
 * Built here rather than with Clerk's protectedResourceHandlerClerk, which names the site's
 * origin as the resource; the protected resource is /mcp, and clients check that the two
 * match.
 */
export function GET(request: Request): Response {
	const metadata = generateClerkProtectedResourceMetadata({
		publishableKey: z.string().min(1).parse(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY),
		resourceUrl: route("mcp", {}, { origin: getPublicOrigin(request) }),
		properties: { scopes_supported: ["profile", "email"] },
	});
	return Response.json(metadata, { headers: { ...corsHeaders, "Cache-Control": "max-age=3600" } });
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
