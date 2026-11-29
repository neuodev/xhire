import { models } from "@xhire/db/worker";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { findReturn, readBack } from "@/auth/back";
import { requireRecruiterAccount } from "@/auth/recruiter";
import { ChooseCompany } from "@/components/invitations/choice";
import { OrganizationForm } from "@/components/organizations/form";
import { NameForm } from "@/components/recruiters/name";
import { acceptInvitation, createOrganization } from "@/server/organizations";
import { saveName } from "@/server/recruiters";

/**
 * Where a recruiter lands right after signing up: their name, then their company, which we set up
 * with them as its admin, or, when companies invited their email, one of those to join instead.
 * Then they go on to the page they signed up from (?redirectUrl=<path>, auth/back.ts), or their
 * jobs, which until launch send a company we have not let in to the waitlist.
 *
 * Who else can end up here, and where they go:
 *   signed out                                  sign-in
 *   a candidate                                 their jobs
 *   a recruiter with no name yet                the name
 *   a recruiter in a company                    that page, or their jobs (or the waitlist)
 */
export default async function OnboardingPage({
	searchParams,
}: {
	/** The page's query: where they signed up from (?redirectUrl=/r/jobs/7c1d…). */
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	/** Their name comes first: until they give it, the page asks for it. */
	const signedIn = await requireRecruiterAccount();
	if (signedIn.user.firstName === null) return <NameForm saveName={saveName} />;

	/** Where they go once in a company: the page they signed up from, or their jobs. */
	const next = findReturn({ type: "recruiter", back: readBack((await searchParams).redirectUrl) });

	/**
	 * Their companies and the invitations waiting for them: one already in a company goes on; one
	 * invited picks one to join or makes their own; anyone else makes their own.
	 */
	const [companies, invitations] = await Promise.all([
		models.members.listForUser(signedIn.user.id),
		models.invitations.listForUser(signedIn.user.id),
	]);
	if (companies.length > 0) redirect(next);
	if (invitations.length > 0)
		return (
			<ChooseCompany
				invitations={invitations}
				next={next}
				acceptInvitation={acceptInvitation}
				createOrganization={createOrganization}
			/>
		);

	const t = await getTranslations("onboarding.company");
	return (
		<OrganizationForm
			title={t("title")}
			description={t("description")}
			submit={t("submit")}
			next={next}
			createOrganization={createOrganization}
		/>
	);
}
