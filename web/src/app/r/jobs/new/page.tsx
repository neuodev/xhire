import { byStage } from "@xhire/db/schemas";

import { requireRecruiter } from "@/auth/recruiter";
import { toBudgetForm } from "@/components/budgets/schema";
import { JobDraft } from "@/components/jobs/draft";
import type { JobForm } from "@/components/jobs/schema";

/**
 * A new job: the draft's form with our agent beside it, all empty, and saved nowhere yet. The id
 * is drawn here but no job has it until something is written to it, by the recruiter's Save or
 * the agent's first save; the page then moves to the job's own (see JobDraft). Leaving before
 * that leaves nothing behind, and coming back draws a new id.
 */
export default async function NewJobPage() {
	await requireRecruiter();
	return <JobDraft jobId={crypto.randomUUID()} initial={EMPTY_JOB} isNew />;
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
