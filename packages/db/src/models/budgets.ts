import { type JobId, JobIdSchema, type OrgId, STAGES, type Stage } from "@xhire/common";
import type { ExpressionBuilder } from "kysely";
import { z } from "zod";

import { batch, db, type Tables } from "@/db";
import { byStage, type Caps, CapsSchema, type JobBudget, JobBudgetSchema } from "@/schemas/budgets";

/**
 * Each job's budget (job_budgets): the most candidates the recruiter lets it take through each
 * stage (see migrations/0017_job_budgets.sql). Applications.apply and Transactions.hold check it
 * through the guards below, in the same statement that takes the application or the charge.
 */
export class Budgets {
	/** The organization's job's budget, and what it has taken; null when it has no such job. */
	async get(orgId: OrgId, jobId: JobId): Promise<JobBudget | null> {
		const id = JobIdSchema.parse(jobId);
		const job = await db
			.selectFrom("jobs")
			.select("id")
			.where("id", "=", id)
			.where("orgId", "=", orgId)
			.executeTakeFirst();
		if (job === undefined) return null;
		const [caps, applications, charged] = await Promise.all([
			db
				.selectFrom("jobBudgets")
				.select(["stage", "maxCandidates"])
				.where("jobId", "=", id)
				.execute(),
			db
				.selectFrom("applications")
				.select((eb) => eb.fn.countAll<number>().as("count"))
				.where("jobId", "=", id)
				.executeTakeFirstOrThrow(),
			db
				.selectFrom("transactions")
				.select((eb) => ["stage", eb.fn.countAll<number>().as("count")])
				.where("jobId", "=", id)
				.where("kind", "=", "charge")
				.where("status", "!=", "cancelled")
				.groupBy("stage")
				.execute(),
		]);
		return JobBudgetSchema.parse({
			jobId: id,
			caps: byStage((stage) => capOf(caps, stage)),
			applications: applications.count,
			charged: byStage((stage) => countOf(charged, stage)),
		});
	}

	/**
	 * Replaces the organization's job's caps, all at once, and gives its budget; null when it has
	 * no such job. A null cap lifts the stage's cap.
	 *   { analysis: 100, assessment: 15, others null } → two rows
	 */
	async set({
		orgId,
		jobId,
		caps,
	}: {
		orgId: OrgId;
		jobId: JobId;
		caps: Caps;
	}): Promise<JobBudget | null> {
		const id = JobIdSchema.parse(jobId);
		const parsed = CapsSchema.parse(caps);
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
		return this.get(orgId, id);
	}

	/** Whether the job has as many applications as its candidate analysis's cap: it takes no more. */
	async isFull(jobId: JobId): Promise<boolean> {
		const full = await db
			.selectFrom("jobs")
			.select("id")
			.where("id", "=", JobIdSchema.parse(jobId))
			.where((eb) => eb.not(takesApplications(eb)))
			.executeTakeFirst();
		return full !== undefined;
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
 * Whether the job (`jobs`, in the query using it) takes another application: its candidate
 * analysis has no cap, or fewer applications than it.
 *   cap 100, 99 applications → true   cap 100, 100 applications → false   no cap → true
 */
export function takesApplications(eb: ExpressionBuilder<Tables, "jobs">) {
	return eb.not(
		eb.exists(
			eb
				.selectFrom("jobBudgets")
				.select("jobBudgets.jobId")
				.whereRef("jobBudgets.jobId", "=", "jobs.id")
				.where("jobBudgets.stage", "=", "analysis")
				.where((capped) =>
					capped(
						"jobBudgets.maxCandidates",
						"<=",
						capped
							.selectFrom("applications as taken")
							.select((taken) => taken.fn.countAll<number>().as("count"))
							.whereRef("taken.jobId", "=", "jobs.id"),
					),
				),
		),
	);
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
function capOf(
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
