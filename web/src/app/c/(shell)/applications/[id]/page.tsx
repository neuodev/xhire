import { ApplicationIdSchema, route } from "@xhire/common";
import { type ApplicationView, models, type Salary } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { requireCandidate } from "@/auth/candidate";
import { CvValue } from "@/components/applicants/cv";
import { SubmittedDialog } from "@/components/applications/assessment/submitted";
import { useSalaryText } from "@/components/applications/salary";
import {
	type CallProgress,
	callProgress,
	type TaskProgress,
	Timeline,
	taskProgress,
} from "@/components/applications/timeline";
import { ButtonLink } from "@/components/common/button";
import {
	Document,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { RewindAssessmentCommand } from "@/components/dev/assessment";
import { SideCommand } from "@/components/dev/side";
import {
	MoveToTechnicalInterviewCommand,
	RewindPostTechnicalInterviewInvitationCommand,
	RewindPreTechnicalInterviewCommand,
} from "@/components/dev/technical";
import { jobTitle } from "@/components/jobs/overview";
import { JobStatusValue } from "@/components/jobs/row";
import { Navbar } from "@/components/navbar";

/**
 * One of the candidate's applications, as a Linear issue page (common/document.tsx): the job it
 * is for as the document's title, and under it where the application stands, the screening
 * call's, the assessment's and the technical interview's invitations with it; beside it the
 * application's properties (the job's status and basics, the salary asked for, when it was sent
 * and with which CV); the way to the job's page in the navbar. Right after the assessment is submitted, a dialog says it is in
 * review (assessment/submitted.tsx). In development, the command palette (⌘K) inspects and
 * rewinds it here too, to its assessment as well, as on the recruiter's applicant page
 * (dev/inspector.tsx, mounted by the layout, and dev/assessment.tsx), switches to the recruiter's
 * account on it (dev/side.tsx), and rewinds it to the technical interview, here alone
 * (dev/technical.tsx). Someone else's application, or an id that names none, is not found.
 */
export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
	const { userId } = await requireCandidate();
	const id = ApplicationIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const application = await models.applications.view(userId, id.data);
	if (application === null) notFound();
	const [screening, submission, technical] = await Promise.all([
		models.interviews.ofApplication({ applicationId: application.id, kind: "screening" }),
		models.assessments.submissions.get(application.id),
		models.interviews.ofApplication({ applicationId: application.id, kind: "technical" }),
	]);
	const call = callProgress(
		screening,
		Date.now(),
		route("cScreeningInterview", { id: application.id }),
	);
	const task = taskProgress(submission, route("cAssessment", { id: application.id }));
	const interview = callProgress(
		technical,
		Date.now(),
		route("cTechnicalInterview", { id: application.id }),
	);

	const t = await getTranslations();
	const title = jobTitle(application.job.role, t("dashboard.untitled"));

	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("applications.title"), href: route("cApplications") },
					{ label: title },
				]}
			>
				<ButtonLink
					href={route("cJob", { code: application.job.code })}
					variant="secondary"
					track="view-job"
				>
					{t("application.viewJob")}
				</ButtonLink>
			</Navbar>
			<Document properties={<ApplicationProperties application={application} />}>
				<DocumentTitle value={title} />
				<Closed show={application.job.status === "closed"} />
				<Progress application={application} call={call} task={task} interview={interview} />
			</Document>
			<SubmittedDialog />
			<SideCommand target={{ side: "candidate", applicationId: application.id }} />
			<RewindAssessmentCommand target={{ side: "candidate", applicationId: application.id }} />
			<MoveToTechnicalInterviewCommand
				target={{ side: "candidate", applicationId: application.id }}
			/>
			<RewindPreTechnicalInterviewCommand
				target={{ side: "candidate", applicationId: application.id }}
			/>
			<RewindPostTechnicalInterviewInvitationCommand applicationId={application.id} />
		</>
	);
}

/** The job has stopped taking applications; the ones it took still go on. */
async function Closed({ show }: { show: boolean }) {
	const t = await getTranslations("posting");
	if (!show) return null;
	return <p className="-mt-3 text-body-md text-mute">{t("closed")}</p>;
}

/**
 * Where the application stands, under its section's heading: its stages, one after another, the
 * ones done checked and the current one under way (Timeline).
 */
async function Progress({
	application,
	call,
	task,
	interview,
}: {
	application: ApplicationView;
	call: CallProgress;
	task: TaskProgress;
	interview: CallProgress;
}) {
	const t = await getTranslations("application");
	return (
		<section className="flex flex-col gap-4">
			<h2 className="text-section text-ink">{t("where")}</h2>
			<Timeline
				sent={{
					appliedAt: application.createdAt,
					cvId: application.cvId,
					cvName: application.cvName,
				}}
				call={call}
				task={task}
				interview={interview}
			/>
		</section>
	);
}

/**
 * The application's properties beside the document, in one card as Linear's: the job's status,
 * its seniority, employment type and workplace (each left out while the job has none), the
 * salary asked for, the day it was sent, and the CV sent with it, opening the PDF.
 */
function ApplicationProperties({ application }: { application: ApplicationView }) {
	const t = useTranslations();
	const format = useFormatter();
	const { job } = application;
	const applied = format.dateTime(application.createdAt, { dateStyle: "medium" });
	return (
		<Properties label={t("application.title")}>
			<PropertyCard title={t("document.properties")}>
				<Property label={t("application.properties.status")}>
					<JobStatusValue status={job.status} />
				</Property>
				<Property label={t("job.form.seniority")}>
					{choiceLabel(job.seniority, (value) => t(`job.form.seniorities.${value}`))}
				</Property>
				<Property label={t("job.form.employmentType")}>
					{choiceLabel(job.employmentType, (value) => t(`job.form.employmentTypes.${value}`))}
				</Property>
				<Property label={t("job.form.workplace")}>
					{choiceLabel(job.workplace, (value) => t(`job.form.workplaces.${value}`))}
				</Property>
				<Property label={t("application.properties.salary")}>
					<SalaryValue
						salary={{ salaryMin: application.salaryMin, salaryMax: application.salaryMax }}
					/>
				</Property>
				<Property label={t("application.properties.applied")}>{applied}</Property>
				<Property label={t("application.properties.cv")}>
					<CvValue cv={{ src: route("cCv", { id: application.cvId }), name: application.cvName }} />
				</Property>
			</PropertyCard>
		</Properties>
	);
}

/** A job's fixed-set value's label, or null, leaving its property out, when it was never set. */
function choiceLabel<T extends string>(
	value: T | null,
	label: (value: T) => string,
): string | null {
	if (value === null) return null;
	return label(value);
}

/** The salary asked for, as a property's value: "20,000–30,000 EGP / month". */
function SalaryValue({ salary }: { salary: Salary }) {
	const text = useSalaryText(salary);
	return <span className="truncate px-2 text-body-md text-ink">{text}</span>;
}
