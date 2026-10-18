import { z } from "zod";

/**
 * Attentive Reasoning Queries (ARQ): we control what a model answers by the shape of the JSON
 * it must fill, not by a longer prompt. The schema asks its questions in the order a careful
 * person would answer them, and each question lives in its field's description:
 *
 * 1. Recap: the model restates what it read in its own words (`jobInMyOwnWords`), before it
 *    decides anything.
 * 2. Evidence: what the sources say, each with where it comes from.
 * 3. The answer, with one required key for each part that must be there, so none is skipped.
 * 4. Checks: one `check` per rule, each with its rationale written before its verdict.
 *
 * Constrained decoding makes the model fill every field, but it cannot make a verdict true:
 * the code reads the checks back (`failedChecks`) and asks again when one fails, and it
 * measures what a model cannot be trusted to measure itself (a sum of minutes, a count).
 *
 *   const PlanSchema = z.strictObject({
 *     candidateInMyOwnWords: z.string().describe("Who the candidate is, in two sentences."),
 *     question: z.string(),
 *     checks: z.strictObject({
 *       open: check("Is the question open-ended, not answerable with yes or no?"),
 *     }),
 *   });
 *   failedChecks(plan.checks)
 *     → [{ key: "open", rationale: "It asks whether they used React: a yes or no." }]
 */

/** One rule, checked: why it holds or breaks, then whether it does. */
const checkShape = {
	rationale: z
		.string()
		.describe("Briefly, where the answer above shows that this holds or breaks. Write this first."),
	isSatisfied: z.boolean().describe("Whether it holds, as the rationale shows."),
};

export type Check = z.infer<z.ZodObject<typeof checkShape>>;

/**
 * A check for one rule, phrased as a yes-or-no question the model answers about what it just
 * wrote: `check("Is every question open-ended?")`.
 *
 * A fresh object each time, never one shared schema described again: a JSON Schema built with
 * shared definitions (`z.toJSONSchema(…, { reused: "ref" })`, as Anthropic's SDK builds it)
 * would point every check at the one definition, and the question, its description, would be
 * lost.
 */
export function check(question: string) {
	return z.strictObject(checkShape).describe(question);
}

/** A check the model said fails: its key in the checks, and the model's own reason. */
export type FailedCheck = { key: string; rationale: string };

/**
 * The checks that fail, in the order the schema asks them; none when all hold.
 *
 *   failedChecks({
 *     open: { rationale: "Each asks how or why.", isSatisfied: true },
 *     timed: { rationale: "17 of 15 minutes.", isSatisfied: false },
 *   })
 *   → [{ key: "timed", rationale: "17 of 15 minutes." }]
 */
export function failedChecks(checks: Record<string, Check>): FailedCheck[] {
	return Object.entries(checks)
		.filter(([, { isSatisfied }]) => !isSatisfied)
		.map(([key, { rationale }]) => ({ key, rationale }));
}
