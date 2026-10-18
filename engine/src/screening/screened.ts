import type { Model, RequestMode, Tokens } from "@xhire/common";
import type { USAGE_TASKS } from "@xhire/db/schemas";

/**
 * What screening a source spends on models, as the workflow gathers it to record (the
 * model_usage table): each request a judging activity made, and what it was for. Plain, for
 * the workflow.
 */

/**
 * A request to a model, as an activity made it: the model, how it was sent, its tokens, the
 * text it read.
 */
export type ModelRequest = Tokens & {
	model: Model;
	/** `batch` through Anthropic's Batch API, at half the cost; Clef is always `direct`. */
	mode: RequestMode;
	/** The key, in the bucket, of the text the model read. */
	prompt: string;
};

/** What a request was for, within screening: cv, github-pick, … */
export type Task = (typeof USAGE_TASKS)[number];

/** A request, and what it was for. */
export type Spent = ModelRequest & { task: Task };

/** A source screened: its report, and the requests to models it took, which go beside it. */
export type Screened<R> = { report: R; spent: Spent[] };

/**
 * The request a judgement made, as spent on `task`; none when it asked nothing.
 *   spentOn("cv", judgement) → [{ task: "cv", model: "clef", inputTokens: 4526, … }]
 */
export function spentOn(task: Task, { request }: { request: ModelRequest | null }): Spent[] {
	if (request === null) return [];
	return [{ ...request, task }];
}
