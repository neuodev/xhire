import { auth } from "@clerk/nextjs/server";
import { asUserId, kebab, route } from "@xhire/common";
import { JOB_CODE } from "@xhire/db/schemas";
import { type Cv, models } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { isCandidate } from "@/auth/candidate";
import { ApplyForm } from "@/components/applications/form";
import { ButtonLink } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { jobTitle, Summary } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { Shell } from "@/components/shell";
import { CandidateSidebar } from "@/components/sidebar";

/**
 * A published job's public page, at the short link its recruiter shares (xhire.net/<code>).
 * Anyone can open it, signed in or not. A draft is not public yet, so its code finds nothing;
 * a closed job still shows, saying it no longer takes applications, and so does an open one with
 * all the applications its budget allows (see Budgets).
 */
export default async function PostingPage({ params }: { params: Promise<{ code: string }> }) {
	const { code } = await params;
	if (!JOB_CODE.test(code)) notFound();

	const job = await models.jobs.getPublished(code);
	if (job === null) notFound();
	const [details, full] = await Promise.all([
		models.jobs.details(job.orgId, job.id),
		models.budgets.isFull(job.id),
	]);
	if (details === null) notFound();
	// A job with all the applications its budget allows takes no more, as if closed.
	const open = job.status === "open" && !full;

	return (
		<Page role={details.role}>
			<Closed show={!open} />
			<Summary job={details} />
			<Apply job={{ code, id: job.id, open }} />
		</Page>
	);
}

/**
 * A candidate reads the job on their side, with their sidebar and menu, under the jobs they
 * browse. Anyone else (signed out, or a recruiter) reads it on its own.
 */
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

type JobRef = { code: string; id: string; open: boolean };

/**
 * The application, below the job: where the visitor is on the way to applying (see applyStep),
 * or, once they applied, the way to their application's page. Nothing for a recruiter.
 */
async function Apply({ job }: { job: JobRef }) {
	const t = await getTranslations();
	const step = await applyStep(job);
	if (step === null) return null;

	// Summary's column, continuing below it: its bottom padding is the gap between sections.
	return (
		<div className="mx-auto w-full max-w-5xl px-8 pb-8">
			<Section title={t(sectionTitle(step))}>
				<StepBody step={step} code={job.code} />
			</Section>
		</div>
	);
}

/**
 * The visitor's step on the way to an application:
 *   - "signUp": signed out; they create a candidate account, and come back here after;
 *   - "onboard": a candidate without a profile yet; they make it, and come back here after;
 *   - "apply": a candidate with a profile; they pick the CV to send, from their list;
 *   - "applied": they applied; when, and the link to where their application stands.
 */
type Step =
	| { name: "signUp" | "onboard"; href: string }
	| { name: "apply"; cvs: Cv[] }
	| { name: "applied"; id: string; appliedAt: number };

/**
 * The visitor's step for this job. A closed job takes no new applications, so only "applied"
 * shows on it: a candidate who applied still follows their application there. Null for a
 * recruiter, or for a closed job they did not apply to.
 */
async function applyStep(job: JobRef): Promise<Step | null> {
	const { userId } = await auth();
	if (userId === null)
		return whileOpen(job, { name: "signUp", href: route("join", { code: job.code }) });
	const user = asUserId(userId);
	if (user === null || !(await isCandidate())) return null;
	if ((await models.candidates.get(user)) === null) {
		const href = route("cOnboarding", {}, { query: { job: job.code } });
		return whileOpen(job, { name: "onboard", href });
	}
	const application = await models.applications.get(user, job.id);
	if (application !== null) {
		return { name: "applied", id: application.id, appliedAt: application.createdAt };
	}
	return whileOpen(job, { name: "apply", cvs: await models.cvs.list(user) });
}

/** The step, while the job takes applications; none once it is closed. */
function whileOpen(job: JobRef, step: Step): Step | null {
	if (!job.open) return null;
	return step;
}

function sectionTitle(step: Step): "application.title" | "posting.apply.title" {
	if (step.name === "applied") return "application.title";
	return "posting.apply.title";
}

function StepBody({ step, code }: { step: Step; code: string }) {
	if (step.name === "applied") return <Applied id={step.id} appliedAt={step.appliedAt} />;
	if (step.name === "apply") return <ApplyForm code={code} cvs={step.cvs} />;
	return <Invite step={step} />;
}

/** That the candidate applied, and when, with the way to their application's page. */
async function Applied({ id, appliedAt }: { id: string; appliedAt: number }) {
	const t = await getTranslations("posting.applied");
	const format = await getFormatter();
	return (
		<>
			<p className="text-body-md text-body">
				{t("description", { date: format.dateTime(appliedAt, { dateStyle: "medium" }) })}
			</p>
			<ButtonLink
				href={route("cApplication", { id })}
				track="open-application"
				className="self-start"
			>
				{t("action")}
			</ButtonLink>
		</>
	);
}

/** What a visitor does before they can apply: create their account, or make their profile. */
async function Invite({ step }: { step: { name: "signUp" | "onboard"; href: string } }) {
	const t = await getTranslations("posting.apply");
	return (
		<>
			<p className="text-body-md text-body">{t(`${step.name}.description`)}</p>
			<ButtonLink href={step.href} track={`apply-${kebab(step.name)}`} className="self-start">
				{t(`${step.name}.action`)}
			</ButtonLink>
		</>
	);
}
