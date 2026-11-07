import { log, ParentClosePolicy, startChild } from "@temporalio/workflow";
import { safe, storage } from "@xhire/common";

import type { SummaryAnswer } from "@/summary/shared";
import { SUMMARIES, type SummaryArgs } from "@/summary/subjects";
import {
	askForSummary,
	collectSummary,
	loadApplication,
	readSummarySources,
	saveSummary,
	storeSummaryPrompt,
} from "@/workflows/application/activities";
import { draft } from "@/workflows/application/drafting";

/**
 * A stage's summary, written in a run of its own (`summary`), which the application starts and never
 * waits for: a batch can take up to 24 hours, and nothing the application does next needs it. The run
 * outlives the application's (ParentClosePolicy.ABANDON), through continue-as-new and termination.
 */

/** One run per application and subject: summary-0b6f2c9e-…-cv. */
function summaryWorkflowId({ applicationId, subject }: SummaryArgs): string {
	return `summary-${applicationId}-${subject}`;
}

/**
 * Starts writing the summary, without waiting for it. One that cannot start, such as while an earlier
 * run of the same summary still writes (development's rewinds), is logged, and the application goes on.
 */
export async function startSummary(args: SummaryArgs): Promise<void> {
	const started = await safe(
		startChild(summary, {
			workflowId: summaryWorkflowId(args),
			args: [args],
			parentClosePolicy: ParentClosePolicy.ABANDON,
		}),
	);
	if (started.errored())
		log.warn("Could not start the summary", { ...args, error: started.error() });
}

/**
 * Writes the summary, in three steps:
 *
 *   1. read what it is written from, and keep the text Sonnet reads in the bucket;
 *   2. draft: ask Sonnet, and again with feedback while it breaks a rule (drafting.ts);
 *   3. save it, and Sonnet's whole answer beside the text it read.
 *
 * Nothing to summarise (a source not read, an interview not evaluated), or no answer that keeps every rule, saves nothing.
 */
export async function summary(args: SummaryArgs): Promise<void> {
	/** Step 1: what Sonnet reads, kept before it is sent. */
	const message = await readSummarySources(args);
	if (message === null) return;
	const applicant = await loadApplication(args.applicationId);
	const request = storage.applications.summaries.prompts.subject;
	const prompt = request.prompt(args.applicationId, args.subject);
	await storeSummaryPrompt({
		prompt,
		schema: request.schema(args.applicationId, args.subject),
		subject: args.subject,
		text: message,
	});

	/** Step 2: the answer, or null once no attempt kept every rule. */
	const answer = await draft<SummaryAnswer>(
		{
			applicant,
			prompt,
			request: (attempt) => request.attempt({ ...args, attempt }),
			usage: SUMMARIES[args.subject].usage,
			ask: (asking) => askForSummary({ ...asking, ...args, message }),
			collect: (batchId) => collectSummary({ subject: args.subject, batchId }),
		},
		{ attempt: 1, feedback: null },
	);
	if (answer === null) return;

	/** Step 3: saved, on the workflow's clock, which replays the same. */
	await saveSummary({ ...args, answer, createdAt: Date.now() });
}
