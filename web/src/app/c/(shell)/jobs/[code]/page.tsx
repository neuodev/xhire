import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { readCandidateAccount } from "@/auth/candidate";
import { jobTitle } from "@/components/jobs/overview";
import { JobPosting } from "@/components/postings/posting";
import {
	determineCandidateStep,
	determineSignUpStep,
	findPosting,
	type Posting,
	type Step,
} from "@/server/postings";

/**
 * A published job on the candidate's side, under the jobs they browse, open to anyone: the job, and
 * in its navbar where the reader is on the way to applying. A signed-out visitor is invited to create
 * their account, and a candidate without a profile yet to make it.
 */
export default async function CandidateJobPage({ params }: { params: Promise<{ code: string }> }) {
	const posting = await findPosting((await params).code);
	const step = await determineReaderStep(posting);

	const t = await getTranslations();
	const crumbs = [
		{ label: t("openings.title"), href: route("cJobs") },
		{ label: jobTitle(posting.details.role, t("dashboard.untitled")) },
	];
	return <JobPosting posting={posting} step={step} crumbs={crumbs} />;
}

/** The reader's step for the job: a signed-out visitor's, or the candidate's own. */
async function determineReaderStep(posting: Posting): Promise<Step | null> {
	const account = await readCandidateAccount();
	if (account === null) return determineSignUpStep(posting);
	return determineCandidateStep(account.userId, posting);
}
