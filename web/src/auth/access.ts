import { clerkClient } from "@clerk/nextjs/server";
import type { UserId } from "@xhire/common";
import { z } from "zod";

import { isDev } from "@/env";

/**
 * Until launch, only users with early access can use the platform. Everyone else who signs up
 * sets up their company at onboarding and then waits on the coming-soon page: every recruiter
 * page, server action and MCP tool sends them there instead. The checks are in
 * requireRecruiter (auth/recruiter.ts), the coming-soon page (app/coming-soon/page.tsx) and
 * listTools (mcp/server.ts); launching is deleting this file and those three checks.
 *
 * We give a user early access with { "hasEarlyAccess": true } in their Clerk account's private
 * metadata: Clerk's dashboard → Users → the user → Metadata → Private. Private metadata never
 * reaches the browser, so a user cannot give it to themselves.
 *
 * Loose rather than strict: the private metadata is the account's, and may hold other keys
 * besides ours.
 *   {}                                  no early access
 *   { "hasEarlyAccess": false }         no early access
 *   { "hasEarlyAccess": "true" }        no early access (a string, not the boolean)
 *   { "hasEarlyAccess": true }          early access
 *   { "hasEarlyAccess": true, "x": 1 }  early access
 */
const EarlyAccessMetadataSchema = z.looseObject({ hasEarlyAccess: z.literal(true) });

/**
 * Whether the user can use the platform before launch:
 *   build                 flag   access
 *   next dev              any    yes   (we build and test it locally; Clerk is not asked)
 *   production, previews  no     no    (the coming-soon page)
 *   production, previews  yes    yes
 */
export async function hasEarlyAccess(userId: UserId): Promise<boolean> {
	if (isDev()) return true;
	return hasEarlyAccessFlag(userId);
}

/**
 * Read from Clerk, since the session's token does not carry the account's metadata: one call
 * to Clerk per recruiter request.
 */
async function hasEarlyAccessFlag(userId: UserId): Promise<boolean> {
	const user = await (await clerkClient()).users.getUser(userId);
	return EarlyAccessMetadataSchema.safeParse(user.privateMetadata).success;
}
