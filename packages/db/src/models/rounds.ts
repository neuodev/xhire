import { type Egp, egp, type JobId, JobIdSchema } from "@xhire/common";
import { sql } from "kysely";
import { z } from "zod";

import { batch, db } from "@/db";
import { BudgetRowSchema, selectBudgetColumns, toBudget } from "@/models/budgets";
import type { Caps } from "@/schemas/budgets";
import { JOB_STATUSES } from "@/schemas/jobs";
import { type StageScore, StageScoreRowSchema } from "@/schemas/scores";
import { AmountSchema } from "@/schemas/transactions";

/**
 * What one round of a job's gates reads from D1, across jobs, budgets, the ledger and scores: a model of
 * its own, as it belongs to no one of them.
 */

/** Everything D1 holds that a round is decided from. */
export type RoundData = {
	status: (typeof JOB_STATUSES)[number];
	/** The caps the recruiter set. */
	capByStage: Caps;
	/** The candidates charged at each stage, pending or settled. */
	chargedCountByStage: ReturnType<typeof toBudget>["chargedCountByStage"];
	/** The organisation's credit not held by pending charges. */
	available: Egp;
	/** Every score saved for the job's applications. */
	scores: StageScore[];
};

/** The one row a round reads of its job: its budget, status, and what its organisation's ledger adds up to. */
const RoundRowSchema = BudgetRowSchema.extend({
	status: z.enum(JOB_STATUSES),
	settled: AmountSchema,
	held: AmountSchema,
});

/**
 * The job's row, from `jobs`, so a job that is not there gives no row. The ledger is added up as
 * Transactions.readBalance adds it up: settled amounts, and what pending charges hold (a charge's amount
 * is negative, so what it holds is the same, positive).
 */
function selectRoundRow(id: JobId) {
	return db
		.selectFrom("jobs")
		.select([
			...selectBudgetColumns(),
			"jobs.status",
			sql<number>`(
				select coalesce(sum(case when status = 'settled' then amount else 0 end), 0)
				from transactions where org_id = jobs.org_id
			)`.as("settled"),
			sql<number>`(
				select coalesce(sum(case when status = 'pending' and kind = 'charge' then -amount else 0 end), 0)
				from transactions where org_id = jobs.org_id
			)`.as("held"),
		])
		.where("jobs.id", "=", id);
}

/** Every score saved for the job's applications, as ordinary rows. */
function selectJobScores(id: JobId) {
	return db
		.selectFrom("stageScores")
		.innerJoin("applications", "applications.id", "stageScores.applicationId")
		.selectAll("stageScores")
		.where("applications.jobId", "=", id);
}

export class Rounds {
	/**
	 * Everything a round of the job's gates is decided from; null for no such job. One batch: one trip to
	 * D1, and one moment, so the charges, the credit and the scores agree. The scores are rows of their
	 * own rather than a JSON column, as one job's could pass the most D1 holds in a single value.
	 *   a job with 300 EGP settled and 8 EGP held → available 292 EGP
	 */
	async readRoundData(jobId: JobId): Promise<RoundData | null> {
		const id = JobIdSchema.parse(jobId);
		const [job, scores] = await batch([selectRoundRow(id), selectJobScores(id)]);
		const row = job?.rows.at(0);
		if (row === undefined) return null;
		const round = RoundRowSchema.parse(row);
		const budget = toBudget(id, round);
		return {
			status: round.status,
			capByStage: budget.capByStage,
			chargedCountByStage: budget.chargedCountByStage,
			available: egp.of(round.settled).minus(egp.of(round.held)).units,
			scores: z.array(StageScoreRowSchema).parse(scores?.rows),
		};
	}
}
