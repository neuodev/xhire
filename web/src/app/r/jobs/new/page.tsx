import { byStage } from "@xhire/db/schemas";

import { requireRecruiter } from "@/auth/recruiter";
import { toBudgetForm } from "@/components/budgets/schema";
import { JobDraft } from "@/components/jobs/draft";
import type { JobForm } from "@/components/jobs/schema";

/**
 * A new job: the draft's form, empty, and no job yet. The first save with something in it creates
 * the job, and the page moves to the job's own (see JobDraft); leaving before that leaves nothing
 * behind.
 */
export default async function NewJobPage() {
	await requireRecruiter();
	return <JobDraft jobId={null} initial={EMPTY_JOB} />;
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
