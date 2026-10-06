import { models } from "@xhire/db";
import { JOB_CODE } from "@xhire/db/schemas";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { Summary } from "@/components/jobs/overview";

// A published job's public page, at the short link its recruiter shares (xhire.net/<code>).
// Anyone can open it, signed in or not. A draft is not public yet, so its code finds nothing;
// a closed job still shows, saying it no longer takes applications.
export default async function PostingPage({ params }: { params: Promise<{ code: string }> }) {
	const { code } = await params;
	if (!JOB_CODE.test(code)) notFound();

	const job = await models.jobs.getPublished(code);
	if (job === null) notFound();
	const details = await models.jobs.details(job.orgId, job.id);
	if (details === null) notFound();

	return (
		<main className="flex min-h-dvh flex-col">
			<Closed show={job.status === "closed"} />
			<Summary job={details} />
		</main>
	);
}

async function Closed({ show }: { show: boolean }) {
	const t = await getTranslations("posting");
	if (!show) return null;
	return (
		<p
			role="status"
			className="border-b border-hairline bg-canvas-elevated px-8 py-3 text-body-md text-body"
		>
			{t("closed")}
		</p>
	);
}
