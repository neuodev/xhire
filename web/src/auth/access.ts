import { isDev } from "@xhire/common";
import type { SignedInMember } from "@xhire/db/schemas";

import { readCurrentDeployment } from "@/deployment/current";

/**
 * Until launch, only the companies we let in from the waitlist use the platform. Everyone who sets
 * one up waits on the waitlist (/join) until we let it in from its page in /admin, which lets in
 * its whole team (organizations.early_access). The checks are in requireRecruiter
 * (auth/recruiter.ts), the waitlist's page (app/join/page.tsx) and the MCP tools' companies
 * (mcp/organizations.ts); launching is deleting this file and those three checks.
 */

/**
 * Whether the member's company uses the platform before launch, read with their session:
 *   build                  company let in   access
 *   next dev               either           yes   (we build and test it locally)
 *   production, preview    either           yes   (our team: auth/preview.ts)
 *   production, xhire.net  no               no    (the waitlist)
 *   production, xhire.net  yes              yes
 * Preview lets no one but its allowlist past its proxy (auth/preview.ts), so its allowlist is its
 * early access.
 */
export function hasEarlyAccess(member: SignedInMember): boolean {
	if (isDev()) return true;
	if (readCurrentDeployment() === "preview") return true;
	return member.earlyAccess;
}
