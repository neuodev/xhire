import { MAX_CAP, STAGES, type Stage } from "@xhire/common";
import { byStage, type Caps } from "@xhire/db/schemas";
import { z } from "zod";

import { MOST_APPLICANTS, START } from "@/components/landing/prices";

/**
 * A job's budget as the job form asks for it while the job is a draft: the most candidates the
 * job may take through each stage, as the amount fields type them (see
 * migrations/0017_job_budgets.sql).
 */

/** What can be wrong with a field, as the key of its message (budget.errors.*). */
export const BUDGET_ERRORS = ["tooLarge"] as const;

export type BudgetError = (typeof BUDGET_ERRORS)[number];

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

/** A budget with no cap on any stage: only the organization's credit limits the job. */
export const NO_BUDGET: BudgetForm = byStage(() => "");

/** Whether a budget is on: some stage has a cap. */
export function isBudgetOn(form: BudgetForm): boolean {
	return STAGES.some((stage) => form[stage] !== "");
}

/** A turned-on budget, as counts: the most candidates each stage takes. */
export type Counts = Record<Stage, number>;

/**
 * Where a budget starts when it is turned on: the landing calculator's typical job
 * (landing/prices.ts, START), 150 applicants, 45 screened, 20 assessed, 10 interviewed.
 */
export const START_COUNTS: Counts = {
	"candidate-analysis": START.applied,
	"screening-interview": START.call,
	assessment: START.task,
	"technical-interview": START.interview,
};

/** The fewest applicants a budget takes, as the landing calculator's. */
const FEWEST_APPLICANTS = 20;

/** The stage before this one; null for candidate analysis, the first. */
function stageBefore(stage: Stage): Stage | null {
	const index = STAGES.indexOf(stage);
	if (index === 0) return null;
	const before = STAGES.at(index - 1);
	if (before === undefined) return null;
	return before;
}

/**
 * What each stage's stepper and slider allow, as the landing calculator's: candidate analysis
 * from 20 to 500 applicants, each later stage from 1 to the count of the stage before it.
 *
 *   limits({ candidate-analysis: 150, screening-interview: 45, assessment: 20, … })
 *   → candidate-analysis { min: 20, max: 500 }, screening-interview { min: 1, max: 150 },
 *     assessment { min: 1, max: 45 }, technical-interview { min: 1, max: 20 }
 */
export function budgetLimits(counts: Counts): Record<Stage, { min: number; max: number }> {
	return byStage((stage) => {
		const before = stageBefore(stage);
		if (before === null) return { min: FEWEST_APPLICANTS, max: MOST_APPLICANTS };
		return { min: 1, max: counts[before] };
	});
}

/**
 * The counts after one changed, as the landing calculator settles them: each stage cut down to
 * the smallest of itself and every stage before it, so a drop carries all the way down.
 *
 *   settleBudget({ candidate-analysis: 150, screening-interview: 8, assessment: 20, … })
 *   → { …, screening-interview: 8, assessment: 8, technical-interview: 8 }
 */
export function settleBudget(counts: Counts): Counts {
	return byStage((stage) => {
		const upToStage = STAGES.slice(0, STAGES.indexOf(stage) + 1);
		return Math.min(...upToStage.map((each) => counts[each]));
	});
}

/**
 * A turned-on budget's counts from its fields: each capped stage its cap; an uncapped one, as the
 * agent may leave one, the most it can take: the stage before's count (500 for candidate
 * analysis). Settled, so they read as the calculator's always do.
 *
 *   { candidate-analysis: "150", screening-interview: "", assessment: "20", … }
 *   → { candidate-analysis: 150, screening-interview: 150, assessment: 20, … }
 */
export function budgetCounts(form: BudgetForm): Counts {
	const counts = STAGES.reduce<Counts>(
		(known, stage) => {
			const cap = capOf(form[stage]);
			const before = stageBefore(stage);
			const most = before === null ? MOST_APPLICANTS : known[before];
			known[stage] = cap === null ? most : cap;
			return known;
		},
		{ ...START_COUNTS },
	);
	return settleBudget(counts);
}

/** The budget's fields for these counts: every stage capped. */
export function budgetForm(counts: Counts): BudgetForm {
	return byStage((stage) => String(counts[stage]));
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
