/**
 * Which organization an MCP tool acts in. Clerk's OAuth tokens name the user, not an
 * organization, so every tool that reads or changes an organization's data resolves it here from
 * the recruiter's memberships, which live in Clerk: the only one they have, or the one the model
 * names, checked against them.
 */
import "server-only";

import { clerkClient } from "@clerk/nextjs/server";
import { isOrgId, type OrgId, type UserId } from "@xhire/common";
import { z } from "zod";

/** The most memberships one request reads: far more companies than one recruiter works for. */
const MEMBERSHIPS_LIMIT = 100;

/** A company the recruiter belongs to, and their role in it (Clerk's: "org:admin"). */
export type Organization = { id: OrgId; name: string; role: string };

/**
 * The companies the recruiter belongs to, from Clerk. A membership whose id is not an
 * organization's (org_…) is left out.
 *   memberships of Acme (admin) → [{ id: "org_2Z…", name: "Acme", role: "org:admin" }]
 */
export async function listOrganizations(userId: UserId): Promise<Organization[]> {
	const clerk = await clerkClient();
	const memberships = await clerk.users.getOrganizationMembershipList({
		userId,
		limit: MEMBERSHIPS_LIMIT,
	});
	return memberships.data.flatMap((membership) => {
		const id = membership.organization.id;
		if (!isOrgId(id)) return [];
		return [{ id, name: membership.organization.name, role: membership.role }];
	});
}

/**
 * The organization a tool acts in. Most recruiters belong to one, which is then implied; with
 * several, the model must say which, and the choice is checked against the memberships:
 *   member of Acme alone, none asked          → Acme
 *   member of Acme and Globex, none asked     → refused: pass one
 *   member of Acme, Globex asked              → refused: not a member
 */
export async function resolveOrganization(
	userId: UserId,
	requested: string | undefined,
): Promise<OrgId> {
	const memberships = await listOrganizations(userId);
	if (requested !== undefined) {
		const match = memberships.find((membership) => membership.id === requested);
		if (match === undefined) throw new Error("You are not a member of that organization.");
		return match.id;
	}
	const [only, ...others] = memberships;
	if (only === undefined) throw new Error("You are not a member of any organization yet.");
	if (others.length > 0)
		throw new Error("You belong to several organizations: call list-organizations and pass one.");
	return only.id;
}

/** The organization a tool's input may name, for a recruiter in several. */
export const OrganizationInput = z
	.string()
	.optional()
	.describe("The organization's id from list-organizations; only needed if you belong to several.");
