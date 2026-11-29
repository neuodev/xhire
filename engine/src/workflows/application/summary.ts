/**
 * Starting a stage's summaries for the recruiter, the moment the stage's results are recorded: each in a
 * workflow of its own (workflows/summary), a child the run starts and goes on without. In production a
 * summary is answered in a batch, in minutes to a day, so waiting on it would hold the candidate there:
 * the job could not move them on, and would hear late of what the stage found.
 *
 * Each child is abandoned: it outlives the run, which continues as new or is terminated while it is
 * written, and cancelling the run leaves it be. It has one id per application and subject
 * (summaryWorkflowId), so a start that finds it already running is the same summary, and is ignored. The
 * run starts each once, as each stage's results are recorded once: a replay starts nothing, and a fresh
 * run rebuilt from D1 picks up past the step that started it (rebuild.ts). Only a stage done again, as
 * development's rewinds do once they delete its summary, starts its summary again, once the last has ended.
 */
import { WorkflowExecutionAlreadyStartedError } from "@temporalio/common";
import {
	ChildWorkflowCancellationType,
	log,
	ParentClosePolicy,
	startChild,
	WorkflowIdReusePolicy,
	workflowInfo,
} from "@temporalio/workflow";
import { type ApplicationId, type Deployment, safe } from "@xhire/common";
import { ANALYSIS_SOURCES } from "@xhire/db/schemas";
import { buildDeploymentWorkflowId, findDeploymentByWorkflowId } from "@xhire/workflows";

import {
	SUMMARY_WORKFLOW,
	type SummaryArgs,
	type SummarySubject,
	type summary,
} from "@/workflows/summary";

/**
 * The id of an application's summary of one subject, on the deployment of the run that starts it
 * (@xhire/workflows, buildDeploymentWorkflowId), which its activities read theirs from (deployment.ts).
 * One id per application and subject, so a start that finds one running is the same summary:
 *   main,    0b6f2c9e-…, cv        → main:summary-0b6f2c9e-…-cv
 *   preview, 0b6f2c9e-…, screening → preview:summary-0b6f2c9e-…-screening
 */
export function summaryWorkflowId({
	deployment,
	applicationId,
	subject,
}: {
	/** The deployment of the application's run. */
	deployment: Deployment;
	/** The application summarised. */
	applicationId: ApplicationId;
	/** What of it is summarised. */
	subject: SummarySubject;
}): string {
	return buildDeploymentWorkflowId(deployment, `${SUMMARY_WORKFLOW}-${applicationId}-${subject}`);
}

/**
 * Starts the summary's workflow, and gives once it has started, whatever comes of it. One already
 * running is left to write it; any other failure to start is logged, and the candidate goes on without
 * it, as with a summary that cannot be written:
 *   never started           → started
 *   started, still running  → left running, "The summary is already being written"
 *   started, ended          → started again: the stage was done again
 */
export async function startSummary(args: SummaryArgs): Promise<void> {
	const started = await safe(startChildSummary(args));
	if (started.succeeded()) return;
	const error = started.error();
	if (error instanceof WorkflowExecutionAlreadyStartedError)
		return log.info("The summary is already being written", { ...args });
	log.error("Could not start a summary", { ...args, error });
}

/**
 * Starts the child on the deployment of the run starting it, read off the run's own id, as preview's
 * runs and their summaries are told apart by it alone; throws when it cannot:
 *   run main:application-0b6f2c9e-…, cv → child main:summary-0b6f2c9e-…-cv
 */
async function startChildSummary(args: SummaryArgs): Promise<void> {
	const deployment = findDeploymentByWorkflowId(workflowInfo().workflowId);
	await startChild<typeof summary>(SUMMARY_WORKFLOW, {
		workflowId: summaryWorkflowId({ deployment, ...args }),
		args: [args],
		parentClosePolicy: ParentClosePolicy.ABANDON,
		cancellationType: ChildWorkflowCancellationType.ABANDON,
		workflowIdReusePolicy: WorkflowIdReusePolicy.ALLOW_DUPLICATE,
	});
}

/** Starts the summary of each source analysis read, side by side: the LinkedIn, the CV and the GitHub. */
export async function startAnalysisSummaries(applicationId: ApplicationId): Promise<void> {
	await Promise.all(ANALYSIS_SOURCES.map((subject) => startSummary({ applicationId, subject })));
}
