import type { Stage } from "@xhire/common";
import { byStage, type Caps } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * A job's budget as the job form asks for it while the job is a draft: the most candidates the
 * job may take through each stage, as the amount fields type them (see
 * migrations/0017_job_budgets.sql).
 */

/** What can be wrong with a field, as the key of its message (budget.errors.*). */
export const BUDGET_ERRORS = ["tooLarge"] as const;

export type BudgetError = (typeof BUDGET_ERRORS)[number];

/** The most candidates one stage may be capped at: past any real job, so a slip is caught. */
export const MAX_CAP = 10_000;

/**
 * A stage's field as typed: empty for no cap, or the digits of a count. "0" takes no one
 * through the stage; over MAX_CAP is "tooLarge".
 *   ""     → no cap   "100" → 100   "20000" → tooLarge
 */
const CapFieldSchema = z
	.string()
	.regex(/^\d*$/u)
	.refine((digits) => digits === "" || Number(digits) <= MAX_CAP, { message: "tooLarge" });

export const BudgetFormSchema = z.strictObject({
	"candidate-analysis": CapFieldSchema,
	"screening-interview": CapFieldSchema,
	assessment: CapFieldSchema,
	"technical-interview": CapFieldSchema,
});

export type BudgetForm = z.infer<typeof BudgetFormSchema>;

/** The form's fields for the job's caps: a capped stage's count, an uncapped one empty. */
export function toBudgetForm(caps: Caps): BudgetForm {
	return byStage((stage) => capField(caps[stage]));
}

/** The caps the form's fields set: an empty field lifts its stage's cap. */
export function toCaps(form: BudgetForm): Caps {
	return byStage((stage: Stage) => capOf(form[stage]));
}

/** A cap as its field shows it: 100 → "100", none → "". */
function capField(cap: number | null): string {
	if (cap === null) return "";
	return String(cap);
}

/** A field's cap: "100" → 100, "" → none. */
function capOf(field: string): number | null {
	if (field === "") return null;
	return Number(field);
}
