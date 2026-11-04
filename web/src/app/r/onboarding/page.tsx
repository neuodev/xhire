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
 * Where a recruiter lands right after signing up: they tell us about their company, and we
 * create its workspace for them (see OrganizationForm). Then they go on to their jobs, which
 * until launch send everyone without early access to the waitlist.
 *
 * Who else can end up here, and where they go:
 *   signed out                              sign-in
 *   a candidate                             their jobs
 *   a recruiter with an active organization their jobs (or the waitlist)
 *   a recruiter who belongs to one that is
 *   not active in this browser (invited, or
 *   set up elsewhere)                       Clerk's list, to pick it
 */
export default async function OnboardingPage() {
	const { userId, orgId } = await auth.protect();
	if (await isCandidate()) redirect(route("cJobs"));
	if (orgId) redirect(route("rJobs"));
	const user = asUserId(userId);
	const t = await getTranslations("onboarding");

	return (
		<main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-panel px-6 py-12">
			<Link href={route("home")} data-track="home">
				<Logo className="text-lg" />
			</Link>
			<header className="flex max-w-md flex-col gap-1 text-center">
				<h1 className="text-title text-ink">{t("title")}</h1>
				<p className="text-menu text-body">{t("description")}</p>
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
