import { byStage } from "@xhire/db/schemas";
import { z } from "zod";

import { requireRecruiter } from "@/auth/recruiter";
import { toBudgetForm } from "@/components/budgets/schema";
import { JobDraft } from "@/components/jobs/draft";
import { DRAFT_TABS, type JobForm } from "@/components/jobs/schema";
import { solutionLanguage } from "@/server/questions/view";

/**
 * A new job: the draft's form, empty, and no job yet. The first save with something in it creates
 * the job, and the page moves to the job's own (see JobDraft); leaving before that leaves nothing
 * behind.
 */
export default async function NewJobPage({
	searchParams,
}: {
	searchParams: Promise<{ tab?: string }>;
}) {
	await requireRecruiter();
	const tab = z
		.enum(DRAFT_TABS)
		.catch("job")
		.parse((await searchParams).tab);
	return (
		<JobDraft
			jobId={null}
			initial={EMPTY_JOB}
			assessment={null}
			question={null}
			language={await solutionLanguage()}
			tab={tab}
		/>
	);
}

/** The form with nothing decided and no caps. */
const EMPTY_JOB: JobForm = {
	role: "",
	description: "",
	seniority: null,
	employmentType: null,
	workplace: null,
	location: { text: "", picked: null },
	skills: [],
	budget: toBudgetForm(byStage(() => null)),
};
