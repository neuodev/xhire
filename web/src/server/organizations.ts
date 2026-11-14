"use server";

import { OrgIdSchema, orNull } from "@xhire/common";
import { models } from "@xhire/db/worker";

import { requireRecruiterAccount } from "@/auth/recruiter";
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
