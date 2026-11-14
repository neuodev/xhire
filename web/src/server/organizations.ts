"use server";

import { InvitationIdSchema, OrgIdSchema, orNull } from "@xhire/common";
import { COMPANY_SIZES } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { requireAdmin, requireRecruiterAccount } from "@/auth/recruiter";
import type { AcceptResult } from "@/components/invitations/schema";
import { OrganizationFormSchema } from "@/components/organizations/schema";

/**
 * A recruiter's server actions on their companies. Every export of a "use server" file is a public
 * endpoint the browser can call, so each re-checks who is calling, and nothing else is exported
 * from here.
 */

/**
 * Sets up a company with the signed-in recruiter as its admin, from onboarding or New company, and
 * moves this browser into it. The form checks the values before sending them, so values that do
 * not check out here came from elsewhere, and are an error. The website is saved as null when left
 * empty: { website: "", size: "11-50" } saves { website: null, size: "11-50" }.
 */
export async function createOrganization(form: unknown): Promise<void> {
	const signedIn = await requireRecruiterAccount();
	const details = OrganizationFormSchema.parse(form);
	if (details.size === null) throw new Error("OrganizationFormSchema let an empty size through");

	const orgId = await models.organizations.create({
		admin: signedIn.user.id,
		details: { name: details.name, website: orNull(details.website), size: details.size },
	});
	await models.sessions.setOrg({ id: signedIn.session.id, userId: signedIn.user.id, orgId });
}

/**
 * One of a company's details as settings saves it, checked as its form checks it. An empty
 * website is saved as null:
 *   { name: " Xhire " } → { name: "Xhire" };  { website: "xhire.net" } → { website: "https://xhire.net" }
 *   { website: "" } → { website: null };  { size: "11-50" } → { size: "11-50" }
 */
const DetailSchema = z.union([
	OrganizationFormSchema.pick({ name: true }),
	OrganizationFormSchema.pick({ website: true }).transform(({ website }) => ({
		website: orNull(website),
	})),
	z.strictObject({ size: z.enum(COMPANY_SIZES) }),
]);

/**
 * Saves one of the company's details, for its admins, from settings. The field checks its value
 * before sending it, so a value that does not check out here came from elsewhere, and is an error.
 */
export async function updateOrganization(detail: unknown): Promise<void> {
	const admin = await requireAdmin();
	await models.organizations.update(admin.orgId, DetailSchema.parse(detail));
}

/**
 * Accepts an invitation to the recruiter's email and moves this browser into its company; gone,
 * as it expired or was cancelled meanwhile, changes nothing.
 */
export async function acceptInvitation(id: string): Promise<AcceptResult> {
	const signedIn = await requireRecruiterAccount();
	const orgId = await models.invitations.accept({
		id: InvitationIdSchema.parse(id),
		userId: signedIn.user.id,
	});
	if (orgId === null) return "gone";
	await models.sessions.setOrg({ id: signedIn.session.id, userId: signedIn.user.id, orgId });
	return "joined";
}

/** Declines an invitation to the recruiter's email. */
export async function declineInvitation(id: string): Promise<void> {
	const signedIn = await requireRecruiterAccount();
	await models.invitations.decline({ id: InvitationIdSchema.parse(id), userId: signedIn.user.id });
}

/** Moves this browser into another of the recruiter's companies, from the sidebar's switcher. */
export async function switchOrganization(id: string): Promise<void> {
	const signedIn = await requireRecruiterAccount();
	const moved = await models.sessions.setOrg({
		id: signedIn.session.id,
		userId: signedIn.user.id,
		orgId: OrgIdSchema.parse(id),
	});
	if (!moved) throw new Error("Not a member of that company");
}
