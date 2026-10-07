import { auth } from "@clerk/nextjs/server";
import { asUserId, route } from "@xhire/common";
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

// Applying starts with a candidate account and profile: a signed-out visitor is asked to create
// the account, and a candidate who has not made their profile yet to make it; both come back
// here after. The application form for candidates with a profile comes next.
async function Apply({ code, open }: { code: string; open: boolean }) {
	const t = await getTranslations("posting.apply");
	if (!open) return null;
	const step = await nextStep(code);
	if (step === null) return null;

	// Summary's column, continuing below it: its bottom padding is the gap between sections.
	return (
		<div className="mx-auto w-full max-w-5xl px-8 pb-8">
			<Section title={t("title")}>
				<p className="text-body-md text-body">{t(`${step.name}.description`)}</p>
				<ButtonLink href={step.href} className="self-start">
					{t(`${step.name}.action`)}
				</ButtonLink>
			</Section>
		</div>
	);
}

type Step = { name: "signUp" | "onboard"; href: string };

// What the visitor has to do before they can apply here: sign up, or make their profile. Null
// when there is nothing (a candidate with a profile) or they cannot apply (a recruiter).
async function nextStep(code: string): Promise<Step | null> {
	const { userId } = await auth();
	if (userId === null) return { name: "signUp", href: route("join", { code }) };
	const user = asUserId(userId);
	if (user === null || !(await isCandidate())) return null;
	if ((await models.candidates.get(user)) !== null) return null;
	return { name: "onboard", href: route("cOnboarding", {}, { query: { job: code } }) };
}
