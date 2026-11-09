import type { USAGE_TASKS } from "@xhire/db/schemas";
import type { ModelRequest } from "@/shared/judge";

/**
 * What analyzing a source spends on models, as the workflow gathers it to record (the
 * model_usage table): each request a judging activity made, and what it was for. Plain, for
 * the workflow.
 */

/** What a request was for, within analysis: cv, github-pick, … */
export type Task = (typeof USAGE_TASKS)[number];

/** A request, and what it was for. */
export type TaskRequest = ModelRequest & { task: Task };

/** A source analyzed: its report, and the requests to models it took, which go beside it. */
export type AnalyzedSource<R> = { report: R; requests: TaskRequest[] };

/**
 * The request a judgement made, as spent on `task`; none when it asked nothing.
 *   spentOn("cv", judgement) → [{ task: "cv", model: "clef", inputTokens: 4526, … }]
 */
export function spentOn(task: Task, { request }: { request: ModelRequest | null }): TaskRequest[] {
	if (request === null) return [];
	return [{ ...request, task }];
}
