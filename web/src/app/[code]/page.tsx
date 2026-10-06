import { auth } from "@clerk/nextjs/server";
import { route } from "@xhire/common";
import { models } from "@xhire/db";
import { JOB_CODE } from "@xhire/db/schemas";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { isCandidate } from "@/auth/candidate";
import { ButtonLink } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { jobTitle, Summary } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { Shell } from "@/components/shell";
import { CandidateSidebar } from "@/components/sidebar";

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
		<Page role={details.role}>
			<Closed show={job.status === "closed"} />
			<Summary job={details} />
			<Apply code={code} open={job.status === "open"} />
		</Page>
	);
}

// A candidate reads the job on their side, with their sidebar and menu, under the jobs they
// browse. Anyone else (signed out, or a recruiter) reads it on its own.
async function Page({ role, children }: { role: string | null; children: ReactNode }) {
	if (!(await isCandidate())) return <main className="flex min-h-dvh flex-col">{children}</main>;

	const t = await getTranslations();
	const crumbs = [
		{ label: t("openings.title"), href: route("cJobs") },
		{ label: jobTitle(role, t("dashboard.untitled")) },
	];
	return (
		<Shell sidebar={<CandidateSidebar />}>
			<Navbar crumbs={crumbs} />
			{children}
		</Shell>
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

// Applying starts with a candidate account: a signed-out visitor is asked to create one, and
// comes back here once it exists. The application form for signed-in candidates comes next.
async function Apply({ code, open }: { code: string; open: boolean }) {
	const t = await getTranslations("posting.apply");
	if (!open) return null;
	const { userId } = await auth();
	if (userId !== null) return null;

	// Summary's column, continuing below it: its bottom padding is the gap between sections.
	return (
		<div className="mx-auto w-full max-w-5xl px-8 pb-8">
			<Section title={t("title")}>
				<p className="text-body-md text-body">{t("description")}</p>
				<ButtonLink href={route("join", { code })} className="self-start">
					{t("signUp")}
				</ButtonLink>
			</Section>
		</div>
	);
}
