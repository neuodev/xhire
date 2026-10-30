import { route } from "@xhire/common";
import { type AssessmentSubmission, models } from "@xhire/db/worker";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { z } from "zod";

import { requireCandidate } from "@/auth/candidate";
import { SubmitForm } from "@/components/applications/assessment/submission";
import { labelOf, useLabels } from "@/components/assessments/labels";
import {
	Document,
	DocumentBody,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { workflows } from "@/server/workflows";

export async function generateMetadata(): Promise<Metadata> {
	const t = await getTranslations("application.stages.task");
	return { title: t("title") };
}

/**
 * The assessment of one of the candidate's applications, as its document: its title, its
 * instructions and the time it asks for, never what we grade; then the form to submit it. Its
 * first view is recorded (see open). Once submitted, it leads back to the application, where it
 * is in review. Someone else's application, or one not invited to its assessment, is not found.
 */
export default async function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
	const { userId } = await requireCandidate();
	const id = z.uuid().safeParse((await params).id);
	if (!id.success) notFound();
	const [application, assigned] = await Promise.all([
		models.applications.view(userId, id.data),
		models.assessments.submissions.ofCandidate({ userId, applicationId: id.data }),
	]);
	if (application === null || assigned === null) notFound();
	const { assessment, submission } = assigned;
	if (submission.submittedAt !== null) redirect(route("cApplication", { id: application.id }));
	await open(submission);

	const t = await getTranslations();
	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("applications.title"), href: route("cApplications") },
					{
						label: jobTitle(application.job.role, t("dashboard.untitled")),
						href: route("cApplication", { id: application.id }),
					},
					{ label: t("application.stages.task.title") },
				]}
			/>
			<Document properties={<Time minutes={assessment.durationMinutes} />}>
				<DocumentTitle value={assessment.title} />
				<Instructions instructions={assessment.instructions} />
				<section className="flex flex-col gap-4">
					<h2 className="text-section text-ink">{t("application.assessment.submission.title")}</h2>
					<SubmitForm applicationId={application.id} />
				</section>
			</Document>
		</>
	);
}

/**
 * Records the candidate's first view of the assessment, telling the workflow first, which stops
 * the reminders to start it: should either fail, the page throws and its reload records it again,
 * as the workflow ignores an opening it already had.
 */
async function open({ applicationId, openedAt }: AssessmentSubmission): Promise<void> {
	if (openedAt !== null) return;
	const now = Date.now();
	await workflows().application.signal(applicationId, {
		kind: "assessment-opened",
		openedAt: now,
	});
	await models.assessments.submissions.open({ applicationId, openedAt: now });
}

/** The assessment's instructions; none while it has none. */
function Instructions({ instructions }: { instructions: string | null }) {
	if (instructions === null) return null;
	return <DocumentBody value={instructions} />;
}

/** The time the assessment asks for, beside it: "6 h"; left out while unset. */
function Time({ minutes }: { minutes: number | null }) {
	const t = useTranslations("assessment");
	const shared = useTranslations("document");
	const labels = useLabels();
	return (
		<Properties label={t("properties")}>
			<PropertyCard title={shared("properties")}>
				<Property label={t("time")}>{labelOf(minutes, labels.duration)}</Property>
			</PropertyCard>
		</Properties>
	);
}
