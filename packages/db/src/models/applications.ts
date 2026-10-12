import type { UserId } from "@xhire/common";
import { z } from "zod";

import { db } from "@/db";
import {
	type Application,
	ApplicationSchema,
	type ApplicationView,
	ApplicationViewSchema,
	type Salary,
	SalarySchema,
} from "@/schemas/applications";

/**
 * Applications with their job and the name of the CV sent, as ApplicationViewSchema reads them
 * once toView() has gathered the job's columns.
 */
function selectViews() {
	return db
		.selectFrom("applications")
		.innerJoin("jobs", "jobs.id", "applications.jobId")
		.innerJoin("cvs", "cvs.id", "applications.cvId")
		.select([
			"applications.id",
			"applications.jobId",
			"applications.userId",
			"applications.cvId",
			"applications.salaryMin",
			"applications.salaryMax",
			"applications.createdAt",
			"cvs.name as cvName",
			"jobs.code as jobCode",
			"jobs.status as jobStatus",
			"jobs.role as jobRole",
			"jobs.seniority as jobSeniority",
			"jobs.employmentType as jobEmploymentType",
			"jobs.workplace as jobWorkplace",
		]);
}

type ViewRow = Awaited<ReturnType<ReturnType<typeof selectViews>["executeTakeFirstOrThrow"]>>;

/** A row of selectViews() as an ApplicationView: the job's columns gathered into `job`. */
function toView(row: ViewRow): ApplicationView {
	const { jobCode, jobStatus, jobRole, jobSeniority, jobEmploymentType, jobWorkplace, ...rest } =
		row;
	return ApplicationViewSchema.parse({
		...rest,
		job: {
			id: row.jobId,
			code: jobCode,
			status: jobStatus,
			role: jobRole,
			seniority: jobSeniority,
			employmentType: jobEmploymentType,
			workplace: jobWorkplace,
		},
	});
}

export class Applications {
	/** The candidate's applications with their jobs, latest first: their applications page. */
	async list(userId: UserId): Promise<ApplicationView[]> {
		const rows = await selectViews()
			.where("applications.userId", "=", userId)
			.orderBy("applications.createdAt", "desc")
			.orderBy("applications.id")
			.execute();
		return rows.map(toView);
	}

	/**
	 * One of the candidate's applications with its job: its own page. Null for an unknown id or
	 * someone else's.
	 */
	async view(userId: UserId, id: string): Promise<ApplicationView | null> {
		const row = await selectViews()
			.where("applications.id", "=", id)
			.where("applications.userId", "=", userId)
			.executeTakeFirst();
		return row === undefined ? null : toView(row);
	}

	/**
	 * Any application, by its id, for code acting for no user (the engine screening it). Null for
	 * an unknown id.
	 */
	async byId(id: string): Promise<Application | null> {
		const row = await db
			.selectFrom("applications")
			.selectAll()
			.where("id", "=", z.uuid().parse(id))
			.executeTakeFirst();
		return row === undefined ? null : ApplicationSchema.parse(row);
	}

	/** The candidate's application to the job; null while they have not applied. */
	async get(userId: UserId, jobId: string): Promise<Application | null> {
		const row = await db
			.selectFrom("applications")
			.selectAll()
			.where("userId", "=", userId)
			.where("jobId", "=", jobId)
			.executeTakeFirst();
		return row === undefined ? null : ApplicationSchema.parse(row);
	}

	/**
	 * Applies the candidate to an open job with a CV still on their list and the salary they ask
	 * for. Anything else (a draft, a closed job, someone else's CV) gives null; an invalid salary
	 * throws (see SalarySchema). Applying again changes nothing and gives the first application.
	 */
	async apply({
		userId,
		jobId,
		cvId,
		salary,
	}: {
		userId: UserId;
		jobId: string;
		cvId: string;
		salary: Salary;
	}): Promise<Application | null> {
		const { salaryMin, salaryMax } = SalarySchema.parse(salary);
		await db
			.insertInto("applications")
			.columns(["id", "jobId", "userId", "cvId", "salaryMin", "salaryMax", "createdAt"])
			.expression(
				db
					.selectFrom("jobs")
					.innerJoin("cvs", (join) =>
						join
							.on("cvs.id", "=", z.uuid().parse(cvId))
							.on("cvs.userId", "=", userId)
							.on("cvs.removedAt", "is", null),
					)
					.select((eb) => [
						eb.val(crypto.randomUUID()).as("id"),
						"jobs.id as jobId",
						eb.val(userId).as("userId"),
						"cvs.id as cvId",
						eb.val(salaryMin).as("salaryMin"),
						eb.val(salaryMax).as("salaryMax"),
						eb.val(Date.now()).as("createdAt"),
					])
					.where("jobs.id", "=", z.uuid().parse(jobId))
					.where("jobs.status", "=", "open"),
			)
			.onConflict((conflict) => conflict.columns(["jobId", "userId"]).doNothing())
			.execute();
		return this.get(userId, jobId);
	}
}
