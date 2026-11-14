/**
 * Which organization an MCP tool acts in. The caller names a user, not an organization, so every
 * tool that reads or changes an organization's data resolves it here from the recruiter's
 * memberships, kept in D1: the only one they have, or the one the model names, checked against
 * them.
 */
import "server-only";

import type { OrgId, UserId } from "@xhire/common";
import type { MemberRole } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

/** A company the recruiter belongs to, as the model sees it: its id, its name, their role. */
export type Organization = { id: OrgId; name: string; role: MemberRole };

/**
 * The companies the recruiter belongs to, the earliest joined first:
 *   member of Acme (admin) → [{ id: "7c1d…", name: "Acme", role: "admin" }]
 */
export async function listOrganizations(userId: UserId): Promise<Organization[]> {
	const memberships = await models.members.listForUser(userId);
	return memberships.map((membership) => ({
		id: membership.orgId,
		name: membership.orgName,
		role: membership.role,
	}));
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
