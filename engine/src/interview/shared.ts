/**
 * What both interviews' plans share (screening/plan.ts, technical/plan.ts): the model that writes
 * them, how its requests are recorded, the most minutes a question may take, what names a call's rows,
 * and what Sonnet reads when it is asked again. How asking again goes is in workflows/application/drafting.ts.
 */
import {
	type FailedCheck,
	type InterviewQuestionId,
	type Model,
	prompt,
	render,
	type SectionId,
	section,
} from "@xhire/common";

import type { AttemptUsage } from "@/shared/attempts";

/** The model that writes a plan. */
export const PLAN_MODEL: Model = "claude-sonnet-5-5";

/** What each request for a plan is recorded as, in model_usage. */
export const PLAN_USAGE: AttemptUsage = {
	model: PLAN_MODEL,
	phase: "interview",
	task: "interview-plan",
};

/** The most minutes one question may take, so no question eats the call: 5 of screening's 13. */
export const MAX_QUESTION_MINUTES = 5;

/** What names a call's rows: the workflow's own, which replay the same (workflows/ids.ts). */
export type CallIds = {
	/** A new section's id. */
	section: () => SectionId;
	/** A new question's id. */
	question: () => InterviewQuestionId;
};

/** A broken rule, as a bullet: "- grounded: The AI question is generic." */
function formatBrokenRule({ key, rationale }: FailedCheck): string {
	return `- ${key}: ${rationale}`;
}

/**
 * The message that asks Sonnet again, after its last plan: the rules that plan broke, and why. Its
 * words fit either interview's plan.
 *
 *   revision.render({ failed: [{ key: "grounded", rationale: "The AI question is generic." }] })
 *   → # Your last plan broke these rules
 *     - grounded: The AI question is generic.
 *     Write the whole plan again. …
 */
export const revision = prompt(
	section({
		title: "Your last plan broke these rules",
		body: `
			{failed}

			Write the whole plan again. Keep what was right in the last one, and change only what
			each rule above needs: when a rule is about time, share the must minutes out again first
			(mustMinutes), then make the must questions fit, moving the rest to if-time.
		`,
		variables: { failed: render.array(formatBrokenRule) },
	}),
);
