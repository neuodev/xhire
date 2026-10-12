import { OrganizationList } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { asUserId, route, type UserId } from "@xhire/common";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { isCandidate } from "@/auth/candidate";
import { firstOrganization } from "@/auth/recruiter";
import { Logo } from "@/components/logo";
import { OrganizationForm } from "@/components/organizations/form";

/**
 * Where a recruiter lands right after joining the waitlist: they tell us about their company,
 * and we create its workspace for them (see OrganizationForm). Then they go on to their jobs,
 * which until launch send everyone without early access to the coming-soon page.
 *
 * Who else can end up here, and where they go:
 *   signed out                              sign-in
 *   a candidate                             their jobs
 *   a recruiter with an active organization their jobs (or the coming-soon page)
 *   a recruiter who belongs to one that is
 *   not active in this browser (invited, or
 *   set up elsewhere)                       Clerk's list, to pick it
 */
export default async function OnboardingPage() {
	const { userId, orgId } = await auth.protect();
	if (await isCandidate()) redirect(route("cJobs"));
	if (orgId) redirect(route("rJobs"));
	const user = asUserId(userId);
	if (user === null) throw new Error(`Unexpected Clerk user ID: ${userId}`);
	const t = await getTranslations("onboarding");

	return (
		<main className="flex min-h-dvh flex-col items-center gap-8 px-6 py-12">
			<Link href={route("home")} data-track="home">
				<Logo className="text-2xl" />
			</Link>
			<header className="flex max-w-md flex-col gap-2 text-center">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<p className="text-body-md text-body">{t("description")}</p>
			</header>
			<Company userId={user} />
		</main>
	);
}

/** The form for a new company, or Clerk's list for a recruiter who already belongs to one. */
async function Company({ userId }: { userId: UserId }) {
	if ((await firstOrganization(userId)) === null) return <OrganizationForm />;
	return (
		<OrganizationList
			hidePersonal
			afterCreateOrganizationUrl={route("rJobs")}
			afterSelectOrganizationUrl={route("rJobs")}
		/>
	);
}
