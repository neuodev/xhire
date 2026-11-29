import { ApplicationIdSchema, route } from "@xhire/common";
import { type ApplicationView, models, type Salary } from "@xhire/db/worker";
import { notFound } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";

import { type Journey, readJourney } from "@/applications/progress";
import { requireCandidate } from "@/auth/candidate";
import { CvValue } from "@/components/applicants/cv";
import { useSalaryText } from "@/components/applications/salary";
import { Timeline } from "@/components/applications/timeline";
import { ButtonLink } from "@/components/common/button";
import {
	Document,
	DocumentTitle,
	Properties,
	Property,
	PropertyCard,
} from "@/components/common/document";
import { jobTitle } from "@/components/jobs/overview";
import { JobStatusValue } from "@/components/jobs/row";
import { Navbar } from "@/components/navbar";

/**
 * One of the candidate's applications, as a Linear issue page (common/document.tsx): the job it
 * is for as the document's title, and under it where the application stands, the screening
 * call's, the assessment's and the technical interview's invitations with it; beside it the
 * application's properties (the job's status and basics, the salary asked for, when it was sent
 * and with which CV); the way to the job's page in the navbar, a 24px button (sm). In development,
 * the command palette's (⌘K) commands on the application are the layout's, on each of its pages
 * (dev/inspector.tsx, dev/candidate.tsx). Someone else's application, or an id that names none, is
 * not found.
 */
export default async function ApplicationPage({
	params,
}: {
	/** The address's application id: /c/applications/0b6f… → "0b6f…". */
	params: Promise<{ id: string }>;
}) {
	const { userId } = await requireCandidate();
	/** The candidate's application; an id of another shape, or someone else's, is not found. */
	const id = ApplicationIdSchema.safeParse((await params).id);
	if (!id.success) notFound();
	const application = await models.applications.view(userId, id.data);
	if (application === null) notFound();

	/** Its interviews and its submission, and where it stands from them, at this moment. */
	const [screening, submission, technical] = await Promise.all([
		models.interviews.readByKind({ applicationId: application.id, kind: "screening" }),
		models.assessments.submissions.readSubmission(application.id),
		models.interviews.readByKind({ applicationId: application.id, kind: "technical" }),
	]);
	const journey = readJourney({
		application: { id: application.id, screening, submission, technical },
		now: Date.now(),
	});

	const t = await getTranslations();
	/** The job's role, the document's title and the navbar's last crumb: "Untitled" for none. */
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
					size="sm"
					track="view-job"
				>
					{t("application.viewJob")}
				</ButtonLink>
			</Navbar>
			<Document properties={<ApplicationProperties application={application} />}>
				<DocumentTitle value={title} />
				<Closed show={application.job.status === "closed"} />
				<Progress application={application} journey={journey} />
			</Document>
		</>
	);
}

/** The job has stopped taking applications; the ones it took still go on. */
async function Closed({
	show,
}: {
	/** Whether the job is closed. */
	show: boolean;
}) {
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
	journey,
}: {
	/** The application, for when and with which CV it was sent. */
	application: ApplicationView;
	/** Where each of its stages stands. */
	journey: Journey;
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
				{...journey}
			/>
		</section>
	);
}

/**
 * The application's properties beside the document, in one card as Linear's: the job's status,
 * its seniority, employment type and workplace (each left out while the job has none), the
 * salary asked for, the day it was sent, and the CV sent with it, opening the PDF.
 */
function ApplicationProperties({
	application,
}: {
	/** The application shown. */
	application: ApplicationView;
}) {
	const t = useTranslations();
	const format = useFormatter();
	const { job } = application;
	/** The day it was sent, in the page's language: "Oct 17, 2026". */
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
	/** The job's value: "senior"; null when it was never set. */
	value: T | null,
	/** Names the value in the page's language: "senior" → "Senior". */
	label: (value: T) => string,
): string | null {
	if (value === null) return null;
	return label(value);
}

/** The salary asked for, as a property's value: "20,000–30,000 EGP / month". */
function SalaryValue({
	salary,
}: {
	/** The salary asked for, its least and most. */
	salary: Salary;
}) {
	const text = useSalaryText(salary);
	return <span className="truncate px-2 text-body-md text-ink">{text}</span>;
}
