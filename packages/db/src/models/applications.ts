import { type OrgId, type UserId, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { db } from "@/db";
import { takesApplications } from "@/models/budgets";
import { listedSkills } from "@/models/candidates";
import {
	type Applicant,
	type ApplicantDetails,
	ApplicantDetailsSchema,
	ApplicantSchema,
	type ApplicantSort,
	type Application,
	ApplicationSchema,
	type ApplicationView,
	ApplicationViewSchema,
	type Salary,
	SalarySchema,
} from "@/schemas/applications";
import { type Cv, CvSchema } from "@/schemas/cvs";
import { json, NameSchema } from "@/schemas/names";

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

/**
 * Applications to the organization's jobs, with their candidate's profile and place. Every
 * recruiter read starts here: matching the job's organization keeps other organizations out,
 * whatever id is asked for.
 */
function selectApplicants(orgId: OrgId) {
	return db
		.selectFrom("applications")
		.innerJoin("jobs", "jobs.id", "applications.jobId")
		.innerJoin("candidates", "candidates.userId", "applications.userId")
		.innerJoin("locations", "locations.id", "candidates.locationId")
		.leftJoin("locations as parent", "parent.id", "locations.parentId")
		.where("jobs.orgId", "=", orgId)
		.select([
			"applications.id",
			"applications.jobId",
			"applications.userId",
			"applications.salaryMin",
			"applications.salaryMax",
			"applications.createdAt",
			"candidates.experienceYears",
			"locations.id as locationId",
			"locations.name as locationName",
			"parent.name as parentName",
		]);
}

type ApplicantQuery = ReturnType<typeof selectApplicants>;

/** An application as a recruiter's URL names it: within an organization's job. */
type ApplicationRef = { orgId: OrgId; jobId: string; id: string };

/** The place columns as a ChosenLocation ("Maadi" with its parent "Cairo"). Names are JSON text. */
const PlaceSchema = z
	.strictObject({
		locationId: z.uuid(),
		locationName: json(NameSchema),
		parentName: json(NameSchema).nullable(),
	})
	.transform(({ locationId, locationName, parentName }) => ({
		id: locationId,
		name: locationName,
		parent: parentName === null ? null : { name: parentName },
	}));

/** A row with its place columns gathered into `location`. */
function withLocation<Row extends z.input<typeof PlaceSchema>>(row: Row) {
	const { locationId, locationName, parentName, ...rest } = row;
	return { ...rest, location: PlaceSchema.parse({ locationId, locationName, parentName }) };
}

/**
 * The recruiter's chosen order; ties fall to the latest application (see listForJob).
 * With A (5 years, asks 20,000), B (2 years, 12,000) and C (no years, 30,000):
 *   experience: A, B, C (no years last)
 *   salary: B, A, C (lowest minimum, then lowest maximum)
 */
function sortedBy(query: ApplicantQuery, sort: ApplicantSort): ApplicantQuery {
	switch (sort) {
		case "newest":
			return query;
		case "experience":
			return query.orderBy("candidates.experienceYears", (order) => order.desc().nullsLast());
		case "salary":
			return query.orderBy("applications.salaryMin").orderBy("applications.salaryMax");
	}
}

export class Applications {
	/**
	 * The applicants to one of the organization's jobs, in the order asked for. None for another
	 * organization's job.
	 */
	async listForJob({
		orgId,
		jobId,
		sort,
	}: {
		orgId: OrgId;
		jobId: string;
		sort: ApplicantSort;
	}): Promise<Applicant[]> {
		const query = selectApplicants(orgId).where("applications.jobId", "=", jobId);
		const rows = await sortedBy(query, sort)
			.orderBy("applications.createdAt", "desc")
			.orderBy("applications.id")
			.execute();
		return rows.map((row) => ApplicantSchema.parse(withLocation(row)));
	}

	/**
	 * How many applied to one of the organization's jobs, for its tab. 0 for another
	 * organization's job.
	 */
	async countForJob(orgId: OrgId, jobId: string): Promise<number> {
		const row = await db
			.selectFrom("applications")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.select((eb) => eb.fn.countAll<number>().as("count"))
			.where("jobs.orgId", "=", orgId)
			.where("applications.jobId", "=", jobId)
			.executeTakeFirstOrThrow();
		return z.number().int().parse(row.count);
	}

	/**
	 * One applicant to one of the organization's jobs, with everything their page shows. Null for
	 * an unknown id, another job, or another organization's job.
	 */
	async viewForOrg({ orgId, jobId, id }: ApplicationRef): Promise<ApplicantDetails | null> {
		const row = await selectApplicants(orgId)
			.where("applications.jobId", "=", jobId)
			.innerJoin("cvs", "cvs.id", "applications.cvId")
			.select([
				"candidates.phone",
				"candidates.github",
				"candidates.linkedin",
				"candidates.portfolio",
				"cvs.id as cvId",
				"cvs.name as cvName",
			])
			.where("applications.id", "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;
		const skills = await listedSkills(UserIdSchema.parse(row.userId));
		return ApplicantDetailsSchema.parse({ ...withLocation(row), skills });
	}

	/**
	 * The CV sent with an application to one of the organization's jobs, even one the candidate
	 * later removed. Null for an unknown id, another job, or another organization's job.
	 */
	async cvForOrg({ orgId, jobId, id }: ApplicationRef): Promise<Cv | null> {
		const row = await db
			.selectFrom("applications")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("cvs", "cvs.id", "applications.cvId")
			.selectAll("cvs")
			.where("jobs.orgId", "=", orgId)
			.where("applications.jobId", "=", jobId)
			.where("applications.id", "=", id)
			.executeTakeFirst();
		return row === undefined ? null : CvSchema.parse(row);
	}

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
	 * for. Anything else (a draft, a closed job, a job with all the applications its budget allows,
	 * someone else's CV) gives null; an invalid salary throws (see SalarySchema). Applying again
	 * changes nothing and gives the first application, even once the job is full.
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
					.where("jobs.status", "=", "open")
					.where((eb) => takesApplications(eb)),
			)
			.onConflict((conflict) => conflict.columns(["jobId", "userId"]).doNothing())
			.execute();
		return this.get(userId, jobId);
	}
}
