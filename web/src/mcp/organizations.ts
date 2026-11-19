/**
 * Which organization an MCP tool acts in. The caller names a user, not an organization, so every
 * tool that reads or changes an organization's data resolves it here from the recruiter's
 * memberships, kept in D1: the only one they have, or the one the model names, checked against
 * them. Until launch, only the companies we let in from the waitlist (auth/access.ts) count, as on
 * the dashboard.
 */
import "server-only";

import type { OrgId, UserId } from "@xhire/common";
import type { MemberRole } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { hasEarlyAccess } from "@/auth/access";

/** A company the recruiter works in, as the model sees it: its id, its name, their role. */
export type Organization = { id: OrgId; name: string; role: MemberRole };

/**
 * The companies the recruiter works in on Xhire, the earliest joined first: those they belong to
 * that we let in (hasEarlyAccess).
 *   member of Acme (admin, let in) and Globex (waiting) → [{ id: "7c1d…", name: "Acme", role: "admin" }]
 */
export async function listOrganizations(userId: UserId): Promise<Organization[]> {
	const memberships = await models.members.listForUser(userId);
	return memberships.filter(hasEarlyAccess).map((membership) => ({
		id: membership.orgId,
		name: membership.orgName,
		role: membership.role,
	}));
}

/**
 * The organization a tool acts in. Most recruiters work in one, which is then implied; with
 * several, the model must say which, and the choice is checked against theirs:
 *   in Acme alone, none asked                 → Acme
 *   in Acme and Globex, none asked            → refused: pass one
 *   in Acme, Globex asked                     → refused: not theirs, or still waiting
 *   in none, or only one still on the waitlist → refused
 */
export async function resolveOrganization(
	userId: UserId,
	requested: string | undefined,
): Promise<OrgId> {
	const organizations = await listOrganizations(userId);
	if (requested !== undefined) return findOrganization(organizations, requested);
	const [only, ...others] = organizations;
	if (only === undefined)
		throw new Error("You have no organization on Xhire yet, or yours is still on the waitlist.");
	if (others.length > 0)
		throw new Error("You belong to several organizations: call list-organizations and pass one.");
	return only.id;
}

/** The recruiter's company the model named; throws for any other. */
function findOrganization(organizations: readonly Organization[], requested: string): OrgId {
	const match = organizations.find((organization) => organization.id === requested);
	if (match === undefined)
		throw new Error("That organization isn't yours, or it is still on Xhire's waitlist.");
	return match.id;
}

/** The organization a tool's input may name, for a recruiter in several. */
export const OrganizationInput = z
	.string()
	.optional()
	.describe("The organization's id from list-organizations; only needed if you belong to several.");
