import type { Stage } from "@xhire/common";
import { z } from "zod";

/**
 * A job's budget (the job_budgets table): the most candidates it may take through each stage,
 * and how many it has. The rules are in migrations/0017_job_budgets.sql.
 */

/** A stage's cap, in candidates; null for no cap. */
const CapSchema = z.number().int().nonnegative().nullable();

/** Every stage's cap: { "candidate-analysis": 100, assessment: 15, … }, null where uncapped. */
export const CapsSchema = z.strictObject({
	"candidate-analysis": CapSchema,
	"screening-interview": CapSchema,
	assessment: CapSchema,
	"technical-interview": CapSchema,
});

export type Caps = z.infer<typeof CapsSchema>;

/** A job with no cap on any stage: only the credit limits it. */
export const NO_CAPS: Caps = {
	"candidate-analysis": null,
	"screening-interview": null,
	assessment: null,
	"technical-interview": null,
};

/**
 * The job's budget, and what it has taken of it: its applications, and the candidates charged
 * for each stage (pending or settled).
 *   { caps: { "candidate-analysis": 100, … }, applications: 42,
 *     charged: { "candidate-analysis": 40, "screening-interview": 0, … } }
 */
export const JobBudgetSchema = z.strictObject({
	jobId: z.uuid(),
	caps: CapsSchema,
	applications: z.number().int().nonnegative(),
	charged: z.strictObject({
		"candidate-analysis": z.number().int().nonnegative(),
		"screening-interview": z.number().int().nonnegative(),
		assessment: z.number().int().nonnegative(),
		"technical-interview": z.number().int().nonnegative(),
	}),
});

export type JobBudget = z.infer<typeof JobBudgetSchema>;

/** Every stage, valued by `valueFor`, in order: { "candidate-analysis": …, … }. */
export function byStage<T>(valueFor: (stage: Stage) => T): Record<Stage, T> {
	return {
		"candidate-analysis": valueFor("candidate-analysis"),
		"screening-interview": valueFor("screening-interview"),
		assessment: valueFor("assessment"),
		"technical-interview": valueFor("technical-interview"),
	};
}
