import type { FailedCheck, Tokens } from "@xhire/common";

/**
 * Asking Sonnet for an interview's plan, whichever interview's: an attempt, and what follows it. `P`
 * is the plan, in its own schema: the screening interview's (interview/plan.ts) or the assessment
 * review's (interview/technical/plan.ts). Pure, so the workflow decides with it.
 */

/**
 * What Sonnet is asked again with, when its plan broke a rule: that plan, and the rules it broke
 * with the reason for each. Null on the first attempt.
 *
 *   { plan: <the last plan>, failed: [{ key: "grounded", rationale: "The AI question is generic." }] }
 */
export type Feedback<P> = { plan: P; failed: FailedCheck[] } | null;

/**
 * Sonnet's answer, read: the plan, the rules it breaks (none for a plan to keep), and the tokens it
 * took. Asked again, Sonnet answers in the same schema: the broken rules are in the message
 * (interview/prompt.ts, `revision`), as a schema of its own per broken rule made the grammar Claude
 * compiles from it too large to accept.
 */
export type PlanAnswer<P> = { plan: P; failed: FailedCheck[]; tokens: Tokens };

/** What asking Sonnet for the plan did: answered at once (`direct`), or put it in a batch. */
export type Asked<P> =
	| { kind: "answered"; answer: PlanAnswer<P> }
	| { kind: "batched"; batchId: string };

/**
 * How many times Sonnet is asked for the plan before the candidate is not invited: once, then
 * once more with feedback (`chooseNextStep`).
 */
export const MAX_PLAN_ATTEMPTS = 2;

/** What follows an attempt at the plan: keep its plan, ask again with this feedback, or give up. */
export type NextStep<P> =
	| { kind: "keep"; plan: P }
	| { kind: "ask-again"; feedback: Feedback<P> }
	| { kind: "give-up" };

/**
 * What follows attempt number `attempt`, asked with `feedback`, which `answer`ed (null when its
 * batch ended unanswered):
 *
 *   attempt 1, a plan breaking no rule              → keep it
 *   attempt 1, a plan breaking "grounded"           → ask again, with that plan and that rule
 *   attempt 1, unanswered                           → ask again, with the same feedback (none)
 *   attempt 2, asked with feedback, unanswered      → give up: no attempt left
 *   attempt 2, a plan breaking a rule again         → give up
 *   attempt 2, a plan breaking no rule              → keep it
 */
export function chooseNextStep<P>({
	attempt,
	feedback,
	answer,
}: {
	attempt: number;
	feedback: Feedback<P>;
	answer: PlanAnswer<P> | null;
}): NextStep<P> {
	if (answer !== null && answer.failed.length === 0) return { kind: "keep", plan: answer.plan };
	if (attempt >= MAX_PLAN_ATTEMPTS) return { kind: "give-up" };
	if (answer === null) return { kind: "ask-again", feedback };
	return { kind: "ask-again", feedback: { plan: answer.plan, failed: answer.failed } };
}
