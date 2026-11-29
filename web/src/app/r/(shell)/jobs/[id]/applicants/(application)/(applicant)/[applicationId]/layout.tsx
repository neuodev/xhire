import { type ApplicationId, type JobId, route } from "@xhire/common";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { ApplicationIds } from "@/components/applicants/application/address";
import { ApplicationTabs } from "@/components/applicants/application/tabs";
import { displayName } from "@/components/applicants/person";
import { AdvanceCommand } from "@/components/dev/advance";
import { AssessmentCommand, RewindAssessmentCommand } from "@/components/dev/assessment";
import { Inspector } from "@/components/dev/inspector";
import { SideCommand } from "@/components/dev/side";
import {
	MoveToTechnicalInterviewCommand,
	RewindPreTechnicalPlanCommand,
} from "@/components/dev/technical";
import { jobTitle } from "@/components/jobs/overview";
import { Navbar } from "@/components/navbar";
import { readApplicant, readPerson } from "@/server/applicant";
import { requireParams } from "@/server/params";

/**
 * What an application's tabs share: the navbar, its breadcrumb leading back to each level above
 * (Jobs, the job, Applicants, then the applicant's name) and the pager on to the applicants around
 * them (`pager`, @pager/page.tsx, as it follows the list's filters in the query, which a layout is
 * not given), and the tabs under it. A layout, so moving between its tabs keeps all this and reads
 * the application only once, and only the open tab shows its skeleton (page.tsx). An application
 * to another job, or another organization's, is not found. In development, the command palette
 * (⌘K) inspects the application, moves it on to the assessment and rewinds it there
 * (dev/assessment.tsx), moves it on to the technical interview and rewinds its plan
 * (dev/technical.tsx), and switches to the candidate's account on it.
 */
export default async function ApplicationLayout({
	children,
	pager,
	params,
}: {
	children: ReactNode;
	pager: ReactNode;
	params: Promise<{ id: string; applicationId: string }>;
}) {
	const ids = await requireParams("rApplicant", params);
	const [{ job, applicant }, t] = await Promise.all([
		readApplicant(ids.id, ids.applicationId),
		getTranslations(),
	]);
	const person = await readPerson(applicant.userId);

	return (
		<>
			<Navbar
				crumbs={[
					{ label: t("sidebar.jobs"), href: route("rJobs") },
					{
						label: jobTitle(job.role, t("dashboard.untitled")),
						href: route("rJob", { id: job.id }),
					},
					{ label: t("applicants.tabs.applicants"), href: route("rApplicants", { id: job.id }) },
					{ label: displayName(person, t("applicants.unnamed")) },
				]}
			>
				{pager}
			</Navbar>
			<ApplicationTabs jobId={job.id} applicationId={ids.applicationId} states={applicant.states} />
			{children}
			<DevCommands ids={ids} />
		</>
	);
}

/** An application the development tools act on, from the recruiter's side. */
type RecruiterTarget = { side: "recruiter"; jobId: JobId; applicationId: ApplicationId };

/**
 * The development tools' commands on the application, from the recruiter's side; each registers
 * nothing outside `next dev`.
 */
function DevCommands({ ids }: { ids: ApplicationIds }) {
	const target: RecruiterTarget = {
		side: "recruiter",
		jobId: ids.id,
		applicationId: ids.applicationId,
	};
	return (
		<>
			<Inspector target={target} />
			<SideCommand target={target} />
			<AdvanceCommand target={target} />
			<AssessmentCommand target={target} />
			<RewindAssessmentCommand target={target} />
			<MoveToTechnicalInterviewCommand target={target} />
			<RewindPreTechnicalPlanCommand target={target} />
		</>
	);
}
