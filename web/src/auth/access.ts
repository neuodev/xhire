import { isDev } from "@xhire/common";
import type { SignedInMember } from "@xhire/db/schemas";

/**
 * Until launch, only the companies we let in from the waitlist use the platform. Everyone who sets
 * one up waits on the waitlist (/join) until we let it in from its page in /admin, which lets in
 * its whole team (organizations.early_access). The checks are in requireRecruiter
 * (auth/recruiter.ts) and the waitlist's page (app/join/page.tsx); launching is deleting this file
 * and those two checks.
 */

/**
 * Whether the member's company uses the platform before launch, read with their session:
 *   build                 company let in   access
 *   next dev              either           yes   (we build and test it locally)
 *   production, previews  no               no    (the waitlist)
 *   production, previews  yes              yes
 */
export function hasEarlyAccess(member: SignedInMember): boolean {
	if (isDev()) return true;
	return member.earlyAccess;
}
