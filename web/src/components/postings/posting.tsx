import { kebab, route } from "@xhire/common";
import { getFormatter, getTranslations } from "next-intl/server";

import { ApplyForm } from "@/components/applications/form";
import { ButtonLink } from "@/components/common/button";
import { Section } from "@/components/common/section";
import { JobView } from "@/components/jobs/overview";
import type { Posting, Step } from "@/server/postings";

/**
 * A published job, as both its pages show it (the public one and the candidate's): whether it
 * still takes applications, then its document, with the visitor's step on the way to applying
 * under its description (see Step); none for a recruiter, or a closed job they did not apply to.
 */
export function JobPosting({ posting, step }: { posting: Posting; step: Step | null }) {
	return (
		<>
			<Closed show={!posting.open} />
			<JobView job={posting.details}>
				<Apply step={step} code={posting.code} />
			</JobView>
		</>
	);
}

/** That the job no longer takes applications, across the top of the page; nothing while it does. */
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

/** The application, under the job's description: the visitor's step; nothing without one. */
async function Apply({ step, code }: { step: Step | null; code: string }) {
	const t = await getTranslations();
	if (step === null) return null;
	return (
		<Section title={t(sectionTitle(step))}>
			<StepBody step={step} code={code} />
		</Section>
	);
}

/** The step's title: the application once made, else the way to apply. */
function sectionTitle(step: Step): "application.title" | "posting.apply.title" {
	if (step.name === "applied") return "application.title";
	return "posting.apply.title";
}

/** What the step holds: the application made, the form to apply, or the way to get there. */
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
