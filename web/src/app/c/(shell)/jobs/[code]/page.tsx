import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { requireCandidateAccount } from "@/auth/candidate";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { JobPosting } from "@/components/postings/posting";
import { candidateStep, findPosting } from "@/server/postings";

/**
 * A published job as a signed-in candidate reads it, on their side under the jobs they browse:
 * the job, then where they are on the way to applying (see candidateStep). A candidate without
 * a profile yet reads it too, and is invited to make one.
 */
export default async function CandidateJobPage({ params }: { params: Promise<{ code: string }> }) {
	const { userId } = await requireCandidateAccount();
	const posting = await findPosting((await params).code);
	const step = await candidateStep(userId, posting);

	const t = await getTranslations();
	const crumbs = [
		{ label: t("openings.title"), href: route("cJobs") },
		{ label: jobTitle(posting.details.role, t("dashboard.untitled")) },
	];
	return (
		<>
			<Navbar crumbs={crumbs} />
			<JobPosting posting={posting} step={step} />
		</>
	);
}
