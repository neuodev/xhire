import { OrganizationList } from "@clerk/nextjs";
import { route, type UserId } from "@xhire/common";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { findReturn, readBack } from "@/auth/back";
import { firstOrganization } from "@/auth/recruiter";
import { protect } from "@/auth/session";
import { Logo } from "@/components/logo";
import { OrganizationForm } from "@/components/organizations/form";

/**
 * Where a recruiter lands right after signing up: they tell us about their company, and we
 * create its workspace for them (see OrganizationForm). Then they go on to the page they signed up
 * from (?redirectUrl=<path>, auth/back.ts), or their jobs, which until launch send everyone
 * without early access to the waitlist.
 *
 * Who else can end up here, and where they go:
 *   signed out                              sign-in
 *   a candidate                             their jobs
 *   a recruiter with an active organization that page, or their jobs (or the waitlist)
 *   a recruiter who belongs to one that is
 *   not active in this browser (invited, or
 *   set up elsewhere)                       Clerk's list, to pick it
 */
export default async function OnboardingPage({
	searchParams,
}: {
	searchParams: Promise<{ redirectUrl?: string | string[] }>;
}) {
	const signedIn = await protect();
	if (signedIn.user.type === "candidate") redirect(route("cJobs"));
	const next = findReturn({
		type: "recruiter",
		back: readBack((await searchParams).redirectUrl),
	});
	if (signedIn.session.orgId !== null) redirect(next);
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
			<Company userId={signedIn.user.id} next={next} />
		</main>
	);
}

/** The form for a new company, or Clerk's list for a recruiter who already belongs to one. */
async function Company({ userId, next }: { userId: UserId; next: string }) {
	if ((await firstOrganization(userId)) === null) return <OrganizationForm next={next} />;
	return (
		<OrganizationList
			hidePersonal
			afterCreateOrganizationUrl={next}
			afterSelectOrganizationUrl={next}
		/>
	);
}
