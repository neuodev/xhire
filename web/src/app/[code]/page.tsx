import { auth } from "@clerk/nextjs/server";
import { route } from "@xhire/common";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { isCandidate } from "@/auth/candidate";
import { jobTitle } from "@/components/jobs/overview";
import { JobPosting } from "@/components/postings/posting";
import { findPosting } from "@/server/postings";

/**
 * A published job's short link, the one its recruiter shares (xhire.net/<code>). A visitor or a
 * candidate reads the job on the candidate's side (/c/jobs/<code>), beside its sidebar, where they
 * apply; only a recruiter stays here, reading it alone under a navbar naming the job.
 */
export default async function PostingPage({ params }: { params: Promise<{ code: string }> }) {
	const { code } = await params;
	const { userId } = await auth();
	if (userId === null) redirect(route("cJob", { code }));
	const candidate = await isCandidate();
	if (candidate) redirect(route("cJob", { code }));

	const posting = await findPosting(code);
	const t = await getTranslations("dashboard");
	const crumbs = [{ label: jobTitle(posting.details.role, t("untitled")) }];
	return (
		<main className="flex min-h-dvh flex-col">
			<JobPosting posting={posting} step={null} crumbs={crumbs} />
		</main>
	);
}
