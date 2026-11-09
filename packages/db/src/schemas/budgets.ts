import { JobIdSchema, type Stage } from "@xhire/common";
import { z } from "zod";

/**
 * A job's budget (the job_budgets table): the most candidates it may take through each stage,
 * and how many it has. What a stage's cap means is in migrations/0017_job_budgets.sql, and what it
 * may be is here (CapSchema), as the table holds no CHECK.
 */

/** A stage's cap, in candidates; null for no cap. */
const CapSchema = z.number().int().nonnegative().nullable();

/** Every stage's cap: { analysis: 100, assessment: 15, … }, null where uncapped. */
export const CapsSchema = z.strictObject({
	analysis: CapSchema,
	screening: CapSchema,
	assessment: CapSchema,
	technical: CapSchema,
});

export type Caps = z.infer<typeof CapsSchema>;

/** A job with no cap on any stage: only the credit limits it. */
export const NO_CAPS: Caps = {
	analysis: null,
	screening: null,
	assessment: null,
	technical: null,
};

/**
 * The job's budget, and what it has taken of it: its applications, and the candidates charged
 * for each stage (pending or settled).
 *   { capByStage: { analysis: 100, … }, applications: 42, chargedCountByStage: { analysis: 40, screening: 0, … } }
 */
export const JobBudgetSchema = z.strictObject({
	jobId: JobIdSchema,
	capByStage: CapsSchema,
	applications: z.number().int().nonnegative(),
	chargedCountByStage: z.strictObject({
		analysis: z.number().int().nonnegative(),
		screening: z.number().int().nonnegative(),
		assessment: z.number().int().nonnegative(),
		technical: z.number().int().nonnegative(),
	}),
});

export type JobBudget = z.infer<typeof JobBudgetSchema>;

/** Every stage, valued by `valueFor`, in order: { analysis: …, screening: …, … }. */
export function byStage<T>(valueFor: (stage: Stage) => T): Record<Stage, T> {
	return {
		analysis: valueFor("analysis"),
		screening: valueFor("screening"),
		assessment: valueFor("assessment"),
		technical: valueFor("technical"),
	};
}
