import { type JobId, JobIdSchema, type OrgId, STAGES, type Stage } from "@xhire/common";
import { type ExpressionBuilder, sql } from "kysely";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { batch, db, type Tables } from "@/db";
import { byStage, type Caps, CapsSchema, type JobBudget, JobBudgetSchema } from "@/schemas/budgets";

/** How many rows a read counted. */
const CountSchema = z.number().int().nonnegative();

/**
 * The one row a job's budget is read as (`selectBudget`), its lists as JSON text:
 *   { caps: '[{"stage":"assessment","maxCandidates":15}]', applications: 3,
 *     charged: '[{"stage":"analysis","count":2}]' }
 */
export const BudgetRowSchema = z.strictObject({
	caps: jsonColumn(z.array(z.strictObject({ stage: z.enum(STAGES), maxCandidates: CountSchema }))),
	applications: CountSchema,
	charged: jsonColumn(
		z.array(z.strictObject({ stage: z.enum(STAGES).nullable(), count: CountSchema })),
	),
});

/** The one row a job's budget is read as, parsed. */
type BudgetRow = z.infer<typeof BudgetRowSchema>;

/** The columns of a job's budget, for a query from `jobs`. */
export function selectBudgetColumns() {
	return [
		sql<string>`(
			select json_group_array(json_object('stage', stage, 'maxCandidates', max_candidates))
			from job_budgets where job_id = jobs.id
		)`.as("caps"),
		sql<number>`(select count(*) from applications where job_id = jobs.id)`.as("applications"),
		sql<string>`(
			select json_group_array(json_object('stage', stage, 'count', count))
			from (
				select stage, count(*) as count from transactions
				where job_id = jobs.id and kind = 'charge' and status != 'cancelled'
				group by stage
			)
		)`.as("charged"),
	] as const;
}

/**
 * One query for a job's budget, from `jobs`, so a job that is not there gives no row: one trip to D1,
 * and one moment, so the counts agree with each other.
 */
function selectBudget(id: JobId) {
	return db.selectFrom("jobs").select(selectBudgetColumns()).where("jobs.id", "=", id);
}

/** The job's budget, from its parsed row. */
export function toBudget(id: JobId, budget: BudgetRow): JobBudget {
	return JobBudgetSchema.parse({
		jobId: id,
		capByStage: byStage((stage) => findCap(budget.caps, stage)),
		applications: budget.applications,
		chargedCountByStage: byStage((stage) => countOf(budget.charged, stage)),
	});
}

/**
 * Each job's budget (job_budgets): the most candidates the recruiter lets it take through each
 * stage (see migrations/0017_job_budgets.sql). Transactions.hold checks it through the guard below,
 * in the same statement that takes the charge. Applying is free, so a cap never stops anyone applying.
 */
export class Budgets {
	/** The organization's job's budget, and what it has taken; null when it has no such job. */
	async readOrgJobBudget(orgId: OrgId, jobId: JobId): Promise<JobBudget | null> {
		const id = JobIdSchema.parse(jobId);
		const row = await selectBudget(id).where("orgId", "=", orgId).executeTakeFirst();
		if (row === undefined) return null;
		return toBudget(id, BudgetRowSchema.parse(row));
	}

	/**
	 * Replaces the organization's job's caps, all at once, and gives its budget; null when it has
	 * no such job. A null cap lifts the stage's cap.
	 *   { analysis: 100, assessment: 15, others null } → two rows
	 */
	async replaceCaps({
		orgId,
		jobId,
		capByStage,
	}: {
		orgId: OrgId;
		jobId: JobId;
		capByStage: Caps;
	}): Promise<JobBudget | null> {
		const id = JobIdSchema.parse(jobId);
		const parsed = CapsSchema.parse(capByStage);
		const now = Date.now();
		const ownJob = db
			.selectFrom("jobs")
			.select("id")
			.where("id", "=", id)
			.where("orgId", "=", orgId);
		await batch([
			db
				.deleteFrom("jobBudgets")
				.where("jobId", "=", id)
				.where((eb) => eb.exists(ownJob)),
			...STAGES.flatMap((stage) => {
				const cap = parsed[stage];
				if (cap === null) return [];
				return [
					db
						.insertInto("jobBudgets")
						.columns(["jobId", "stage", "maxCandidates", "updatedAt"])
						.expression(
							ownJob
								.clearSelect()
								.select((eb) => [
									"jobs.id as jobId",
									eb.val(stage).as("stage"),
									eb.val(cap).as("maxCandidates"),
									eb.val(now).as("updatedAt"),
								]),
						),
				];
			}),
		]);
		return this.readOrgJobBudget(orgId, id);
	}

	/** Whether the job has charged as many candidates for the stage as its cap: the rest wait. */
	async isStageFull({ jobId, stage }: { jobId: JobId; stage: Stage }): Promise<boolean> {
		const full = await db
			.selectFrom("jobs")
			.select("id")
			.where("id", "=", JobIdSchema.parse(jobId))
			.where((eb) => eb.not(takesCandidates(eb, z.enum(STAGES).parse(stage))))
			.executeTakeFirst();
		return full !== undefined;
	}
}

/**
 * Whether the job (`jobs`, in the query using it) takes another candidate through the stage:
 * the stage has no cap, or fewer candidates charged for it (pending or settled) than it.
 *   assessment cap 15, 14 charged → true   15 charged → false   no cap → true
 */
export function takesCandidates(eb: ExpressionBuilder<Tables, "jobs">, stage: Stage) {
	return eb.not(
		eb.exists(
			eb
				.selectFrom("jobBudgets")
				.select("jobBudgets.jobId")
				.whereRef("jobBudgets.jobId", "=", "jobs.id")
				.where("jobBudgets.stage", "=", stage)
				.where((capped) =>
					capped(
						"jobBudgets.maxCandidates",
						"<=",
						capped
							.selectFrom("transactions as counted")
							.select((counted) => counted.fn.countAll<number>().as("count"))
							.whereRef("counted.jobId", "=", "jobs.id")
							.where("counted.stage", "=", stage)
							.where("counted.kind", "=", "charge")
							.where("counted.status", "!=", "cancelled"),
					),
				),
		),
	);
}

/** The stage's cap among the job's rows; a stage with no row has none. */
function findCap(
	rows: readonly { stage: Stage; maxCandidates: number }[],
	stage: Stage,
): number | null {
	const row = rows.find((each) => each.stage === stage);
	if (row === undefined) return null;
	return row.maxCandidates;
}

/**
 * A stage's count, from rows grouped by stage: the candidates charged for it, or the applicants at
 * it. A stage with none has no row, and 0.
 */
export function countOf(
	rows: readonly { stage: Stage | null; count: number }[],
	stage: Stage,
): number {
	const row = rows.find((each) => each.stage === stage);
	if (row === undefined) return 0;
	return row.count;
}
