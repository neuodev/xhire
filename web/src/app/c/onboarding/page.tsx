import { route } from "@xhire/common";
import { JOB_CODE } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { requireCandidateAccount } from "@/auth/candidate";
import { readIdentity } from "@/auth/identity";
import { OnboardingForm } from "@/components/candidates/onboarding";
import { toNewProfileForm } from "@/components/candidates/schema";
import { Logo } from "@/components/logo";

/**
 * Where a new candidate lands right after signing up: their profile and first CV, before any
 * application. ?job=<code> is the job they signed up from, which they return to once it is
 * saved. A candidate who already has a profile goes straight on.
 */
export default async function CandidateOnboardingPage({
	searchParams,
}: {
	searchParams: Promise<{ job?: string | string[] }>;
}) {
	const { userId } = await requireCandidateAccount();
	const job = jobCode((await searchParams).job);
	if ((await models.candidates.get(userId)) !== null) redirect(returnTo(job));
	const t = await getTranslations("candidateOnboarding");
	const defaults = toNewProfileForm(await readIdentity(userId));

	return (
		<main className="flex min-h-dvh flex-col items-center gap-8 px-6 py-12">
			<Link href={route("home")} data-track="home">
				<Logo className="text-2xl" />
			</Link>
			<header className="flex max-w-2xl flex-col gap-2 text-center">
				<h1 className="text-heading-lg text-ink">{t("title")}</h1>
				<p className="text-body-md text-body">{t("description")}</p>
			</header>
			<OnboardingForm job={job} defaults={defaults} />
		</main>
	);
}

/** The job code in the query, when it is one; empty otherwise. */
function jobCode(value: string | string[] | undefined): string {
	if (typeof value !== "string" || !JOB_CODE.test(value)) return "";
	return value;
}

function returnTo(job: string): string {
	if (job === "") return route("cJobs");
	return route("posting", { code: job });
}
