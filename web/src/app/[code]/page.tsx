import { route } from "@xhire/common";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { isCandidate } from "@/auth/candidate";
import { auth } from "@/auth/session";
import { jobTitle } from "@/components/jobs/overview";
import { JobPosting } from "@/components/postings/posting";
import { findPosting } from "@/server/postings";

/**
 * A published job's short link, the one its recruiter shares (xhire.net/<code>). A visitor or a
 * candidate reads the job on the candidate's side (/c/jobs/<code>), beside its sidebar, where they
 * apply; only a recruiter stays here, reading it alone under a navbar naming the job. A path that
 * is no job's code is a 404 here, where it was typed: /log-in stays /log-in.
 */
export default async function PostingPage({
	params,
}: {
	/** The address's code: xhire.net/so6qEt0 → "so6qEt0". */
	params: Promise<{ code: string }>;
}) {
	const { code } = await params;
	const posting = await findPosting(code);

	/** A visitor or a candidate reads the job on the candidate's side instead. */
	const session = await auth();
	if (session === null) redirect(route("cJob", { code }));
	const candidate = await isCandidate();
	if (candidate) redirect(route("cJob", { code }));

	const t = await getTranslations("dashboard");
	/** The navbar's one crumb, the job's role: "Senior Software Engineer", "Untitled" for none. */
	const crumbs = [{ label: jobTitle(posting.details.role, t("untitled")) }];
	return (
		<main className="flex min-h-dvh flex-col">
			<JobPosting posting={posting} step={null} crumbs={crumbs} />
		</main>
	);
}
