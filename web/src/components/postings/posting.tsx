/**
 * A published job, as both its pages show it (the public one and the candidate's): its navbar,
 * whose end holds the visitor's step on the way to applying as one button, as an application's
 * page holds "View the job"; then its document.
 *
 *   Open jobs › Backend engineer                         (Apply)                → the dialog
 *   Open jobs › Backend engineer          (View your application)                applied
 *   Backend engineer                  (Create an account to apply)               signUp / onboard
 */

import { kebab, route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { ApplyDialog } from "@/components/applications/form";
import { ButtonLink } from "@/components/common/button";
import { JobView, jobTitle } from "@/components/jobs/overview";
import { type Crumb, Navbar } from "@/components/navbar";
import type { Posting, Step } from "@/server/postings";

/**
 * The job: its navbar (`crumbs`, then the visitor's step, see Step; none for a recruiter, or a
 * closed job they did not apply to), whether it still takes applications, then its document.
 */
export function JobPosting({
	posting,
	step,
	crumbs,
}: {
	/** The published job. */
	posting: Posting;
	/** The visitor's step on the way to applying; null for a recruiter, or a closed job. */
	step: Step | null;
	/** The navbar's crumbs before the step: "Open jobs › Backend engineer". */
	crumbs: readonly Crumb[];
}) {
	return (
		<>
			<Navbar crumbs={crumbs}>
				<StepAction step={step} posting={posting} />
			</Navbar>
			<Closed show={!posting.open} />
			<JobView job={posting.details} />
		</>
	);
}

/** That the job no longer takes applications, across the top of the page; nothing while it does. */
async function Closed({
	show,
}: {
	/** Whether the job is closed. */
	show: boolean;
}) {
	const t = await getTranslations("posting");
	if (!show) return null;
	return (
		<p
			role="status"
			className="border-b-[0.5px] border-panel-edge bg-panel px-8 py-3 text-body-md text-body"
		>
			{t("closed")}
		</p>
	);
}

/**
 * The step's button, at the header's size (sm, 24px): the way to the application made, the one
 * opening the form, or the way to get there; nothing without a step.
 */
async function StepAction({
	step,
	posting,
}: {
	/** The visitor's step; null for none. */
	step: Step | null;
	/** The job it is a step towards. */
	posting: Posting;
}) {
	const t = await getTranslations();
	if (step === null) return null;
	if (step.name === "applied")
		return (
			<ButtonLink
				href={route("cApplication", { id: step.id })}
				variant="secondary"
				size="sm"
				track="open-application"
			>
				{t("posting.applied.action")}
			</ButtonLink>
		);
	if (step.name === "apply")
		return (
			<ApplyDialog
				code={posting.code}
				title={jobTitle(posting.details.role, t("dashboard.untitled"))}
				cvs={step.cvs}
			/>
		);
	return (
		<ButtonLink href={step.href} size="sm" track={`apply-${kebab(step.name)}`}>
			{t(`posting.apply.${step.name}.action`)}
		</ButtonLink>
	);
}
