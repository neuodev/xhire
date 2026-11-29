"use server";

import { type UserId, UserIdSchema } from "@xhire/common";
import { CursorSchema, MEMBER_ROLES, type Member, type Page } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { type Recruiter, requireAdmin, requireRecruiter } from "@/auth/recruiter";

/**
 * A recruiter's server actions on their company's members. Every export of a "use server" file is
 * a public endpoint the browser can call, so each re-checks who is calling, and nothing else is
 * exported from here.
 */

/**
 * What an action that could leave the company without an admin answers: "done", or "needs-admin"
 * with nothing changed, as when two admins make each other members at once.
 */
type Outcome = "done" | "needs-admin";

/** Makes another member an admin or a member, for the company's admins. */
export async function setRole({
	userId,
	role,
}: {
	userId: string;
	role: string;
}): Promise<Outcome> {
	const admin = await requireAdmin();
	const changed = await models.members.setRole({
		orgId: admin.orgId,
		userId: readOther(admin, userId),
		role: z.enum(MEMBER_ROLES).parse(role),
	});
	return changed ? "done" : "needs-admin";
}

/**
 * Takes another member out of the company, for its admins, which moves the member's browsers in it
 * to their next company, or none (models/members.ts). The admin calling stays, so the company keeps
 * an admin; a member already gone leaves nothing to do.
 */
export async function removeMember(userId: string): Promise<void> {
	const admin = await requireAdmin();
	await models.members.remove({ orgId: admin.orgId, userId: readOther(admin, userId) });
}

/**
 * Takes the recruiter out of their session's company, which moves their sessions there to their
 * next company, or none, which onboarding then asks for (models/members.ts).
 */
export async function leaveOrganization(): Promise<Outcome> {
	const recruiter = await requireRecruiter();
	const left = await models.members.remove({ orgId: recruiter.orgId, userId: recruiter.userId });
	return left ? "done" : "needs-admin";
}

/** How many members a page of the settings' team list holds: about two screens of its rows. */
const MEMBERS_PER_PAGE = 50;

/**
 * A page of the recruiter's company's members, the earliest to join first: the first with `after`
 * null, then each after the cursor the page before gave (Page, scrolled on with usePages).
 */
export async function loadMembers(after: string | null): Promise<Page<Member>> {
	const recruiter = await requireRecruiter();
	return models.members.listForOrg({
		orgId: recruiter.orgId,
		limit: MEMBERS_PER_PAGE,
		after: CursorSchema.nullable().parse(after),
	});
}

/**
 * The member an admin acts on, never the admin themselves: settings offers no way to, so such a
 * call came from elsewhere, and is an error.
 */
function readOther(admin: Recruiter, userId: string): UserId {
	const other = UserIdSchema.parse(userId);
	if (other === admin.userId) throw new Error("Admins can't change or remove themselves");
	return other;
}
