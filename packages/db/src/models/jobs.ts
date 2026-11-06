import {
	type AssessmentId,
	type JobId,
	JobIdSchema,
	type LocationId,
	newAssessmentId,
	newJobId,
	newQuestionId,
	type OrgId,
	type QuestionId,
	type SkillId,
	type UserId,
} from "@xhire/common";
import {
	type Compilable,
	type ExpressionBuilder,
	type SqlBool,
	sql,
	type UnknownRow,
} from "kysely";
import { z } from "zod";

import { jsonColumn } from "@/columns";
import { among, batch, db, rowid, type Tables } from "@/db";
import { selectFullStateColumns } from "@/models/applications";
import { listedTo, visibleTo } from "@/models/assessments";
import { copyAssessment } from "@/models/assessments/edits";
import { availableTo as locationAvailableTo } from "@/models/locations";
import { listedTo as questionListedTo, visibleTo as questionVisibleTo } from "@/models/questions";
import { copyQuestion } from "@/models/questions/edits";
import { selectSkills, availableTo as skillAvailableTo } from "@/models/skills";
import { JobApplicationStateSchema } from "@/schemas/applications";
import { ASSESSMENT_KINDS } from "@/schemas/assessments";
import {
	type Draft,
	type Job,
	type JobDetails,
	type JobFullState,
	type JobPage,
	type JobPatch,
	JobSchema,
	type Missing,
	type OpeningFilters,
	OpeningFiltersSchema,
	PUBLISH_FIELDS,
	type PublishResult,
} from "@/schemas/jobs";
import { LocationSchema } from "@/schemas/locations";
import { json } from "@/schemas/names";
import { type ChosenSkill, chosenSkill, SkillSchema } from "@/schemas/skills";

/** A job's assessment as its details read it: what it tests. */
/**
 * What `selectJobDetails` reads beyond the job's own columns, its lists as JSON text:
 *   { skills: '[{"id":"…","name":"…",…}]', location: null, assessmentFocus: "React" }
 */
const JobDetailsPartsSchema = z.strictObject({
	skills: jsonColumn(z.array(SkillSchema)),
	location: jsonColumn(LocationSchema).nullable(),
	assessmentFocus: z.string().nullable(),
});

/**
 * The organization's job and everything it is drafted from, in one query: its skills in the order the
 * recruiter listed them, its location with its parent's name, and its assessment's focus. Each stays
 * null or empty when the job has none, and a job the organization does not have gives no row.
 */
function selectJobDetails(orgId: OrgId, id: JobId) {
	return db
		.selectFrom("jobs")
		.selectAll("jobs")
		.select((eb) => [
			sql<string>`(
				select json_group_array(json_object(
					'id', id, 'kind', kind, 'orgId', org_id, 'name', name, 'aliases', aliases, 'iconUrl', icon_url
				))
				from (
					select skills.* from skills
					inner join job_skills on job_skills.skill_id = skills.id
					where job_skills.job_id = jobs.id
					order by job_skills.position
				)
			)`.as("skills"),
			sql<string | null>`(
				select json_object(
					'id', locations.id, 'kind', locations.kind, 'orgId', locations.org_id,
					'name', locations.name, 'aliases', locations.aliases, 'parentId', locations.parent_id,
					'parentName', parent.name, 'latitude', locations.latitude, 'longitude', locations.longitude
				)
				from locations
				left join locations as parent on parent.id = locations.parent_id
				where locations.id = jobs.location_id
			)`.as("location"),
			eb
				.selectFrom("assessments")
				.select("focus")
				.whereRef("assessments.id", "=", "jobs.assessmentId")
				.where(visibleTo(orgId))
				.as("assessmentFocus"),
		])
		.where("jobs.id", "=", id)
		.where("jobs.orgId", "=", orgId);
}

/** A job's assessment as publishing reads it: its kind and its checks. */
const GradingSchema = z.strictObject({
	kind: z.enum(ASSESSMENT_KINDS),
	rubric: json(z.array(z.string())),
});

/** How many checks a job's assessment grades against, and whether it is curated. */
type Grading = { checks: number; curated: boolean };

/** A skill row with the job it belongs to, as a page of jobs reads them. */
const JobSkillSchema = SkillSchema.extend({ jobId: JobIdSchema });

/**
 * The organization's jobs from `from` on, in list order (newest first, then by insertion):
 * those at or after it. Every job when from is null.
 */
function startingAt(orgId: OrgId, from: JobId | null) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (from === null) return eb.lit(true);
		return sql<boolean>`(jobs.created_at, jobs.rowid) <= (
			SELECT start.created_at, start.rowid FROM jobs AS start
			WHERE start.id = ${from} AND start.org_id = ${orgId}
		)`;
	};
}

/**
 * The open jobs from `from` on, in the openings' order (latest published first, then by
 * insertion): those at or after it. Every open job when from is null. A `from` that has closed
 * since keeps its place, so the next page still follows on.
 */
function publishedFrom(from: JobId | null) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (from === null) return eb.lit(true);
		return sql<boolean>`(jobs.published_at, jobs.rowid) <= (
			SELECT start.published_at, start.rowid FROM jobs AS start WHERE start.id = ${from}
		)`;
	};
}

/**
 * The open jobs a candidate's filters keep (see OpeningFiltersSchema): a job has one of the
 * values chosen in each filter set, and an empty filter adds no condition, so NO_FILTERS keeps
 * every job. Each set binds one value (among), however many it holds, as a candidate's address can
 * repeat a choice: `?seniority=junior` 150 times binds 1 parameter, not 150.
 */
function matching(filters: OpeningFilters) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		const { seniorities, employmentTypes, workplaces, locationIds, skillIds } = filters;
		const conditions = [
			seniorities.length === 0 ? null : eb("jobs.seniority", "in", among(seniorities)),
			employmentTypes.length === 0 ? null : eb("jobs.employmentType", "in", among(employmentTypes)),
			workplaces.length === 0 ? null : eb("jobs.workplace", "in", among(workplaces)),
			locationIds.length === 0 ? null : inAnyPlace(eb, locationIds),
			skillIds.length === 0 ? null : asksForAny(eb, skillIds),
		];
		return eb.and(conditions.filter((condition) => condition !== null));
	};
}

/** Whether the job is at one of these places, or in a district of one that is a governorate. */
function inAnyPlace(eb: ExpressionBuilder<Tables, "jobs">, locationIds: readonly LocationId[]) {
	return eb.or([
		eb("jobs.locationId", "in", among(locationIds)),
		eb.exists(
			eb
				.selectFrom("locations")
				.select("locations.id")
				.whereRef("locations.id", "=", "jobs.locationId")
				.where("locations.parentId", "in", among(locationIds)),
		),
	]);
}

/** Whether the job asks for at least one of these skills. */
function asksForAny(eb: ExpressionBuilder<Tables, "jobs">, skillIds: readonly SkillId[]) {
	return eb.exists(
		eb
			.selectFrom("jobSkills")
			.select("jobSkills.jobId")
			.whereRef("jobSkills.jobId", "=", "jobs.id")
			.where("jobSkills.skillId", "in", among(skillIds)),
	);
}

/** One organization's job. */
type Scope = { orgId: OrgId; id: JobId };

/** The organization's draft with this id. */
function isOwnDraft(scope: Scope) {
	return (eb: ExpressionBuilder<Tables, "jobs">) =>
		eb.and({ id: scope.id, orgId: scope.orgId, status: "draft" });
}

/**
 * Guards every statement of a batch that writes to a draft: the job exists, belongs to the
 * organization, and is still a draft. `where((eb) => eb.exists(ownDraft(scope)))`.
 */
function ownDraft(scope: Scope) {
	return db.selectFrom("jobs").select("id").where(isOwnDraft(scope));
}

/**
 * The job's row, on its first write, with a public code no job has yet. An id taken by
 * another organization's job stays theirs.
 */
async function insertJob(scope: Scope, createdBy: UserId, now: number) {
	const code = await freeCode();
	return db
		.insertInto("jobs")
		.values({ ...scope, code, createdBy, createdAt: now, updatedAt: now })
		.onConflict((conflict) => conflict.column("id").doNothing());
}

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/**
 * Seven random base62 characters: about 3.5 trillion codes. `byte % 62` favours the first
 * few characters slightly, which is fine for a link that is no secret.
 */
function randomCode(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(7));
	return Array.from(bytes, (byte) => BASE62.charAt(byte % 62)).join("");
}

/**
 * A random code no job has, drawn again while it is taken. D1 cannot hold a transaction
 * across the check and the insert, so the unique index on jobs.code stays the guarantee; the
 * check makes the insert all but never hit it.
 */
async function freeCode(): Promise<string> {
	const code = randomCode();
	const taken = await db
		.selectFrom("jobs")
		.select("id")
		.where("code", "=", code)
		.executeTakeFirst();
	if (taken === undefined) return code;
	return freeCode();
}

/**
 * The statements replacing a draft's skills, in order, each guarded by ownDraft. A skill the
 * organization cannot use is left out.
 */
function replaceSkills(scope: Scope, skillIds: readonly SkillId[]): Compilable[] {
	return [
		db
			.deleteFrom("jobSkills")
			.where("jobId", "=", scope.id)
			.where((eb) => eb.exists(ownDraft(scope))),
		...skillIds.map((skillId, position) =>
			db
				.insertInto("jobSkills")
				.columns(["jobId", "skillId", "position"])
				.expression(
					db
						.selectFrom("skills")
						.select((eb) => [
							eb.val(scope.id).as("jobId"),
							"skills.id",
							eb.val(position).as("position"),
						])
						.where("skills.id", "=", skillId)
						.where(skillAvailableTo(scope.orgId))
						.where((eb) => eb.exists(ownDraft(scope))),
				)
				// The same skill twice keeps its first place.
				.onConflict((conflict) => conflict.columns(["jobId", "skillId"]).doNothing()),
		),
	];
}

export class Jobs {
	/** An empty draft, which our agent then fills in with the recruiter. */
	async create(orgId: OrgId, createdBy: UserId): Promise<Job> {
		const insert = await insertJob({ orgId, id: newJobId() }, createdBy, Date.now());
		const row = await insert.returningAll().executeTakeFirst();
		return JobSchema.parse(row);
	}

	/**
	 * Makes sure the organization has a draft with this id, creating it empty when there is no
	 * job with this id yet. A job exists only once something is written to it, so the first
	 * write calls this. False when the id is taken by another organization's job, or by a job
	 * that is no longer a draft.
	 */
	async ensure(orgId: OrgId, createdBy: UserId, id: JobId): Promise<boolean> {
		const scope = { orgId, id };
		const insert = await insertJob(scope, createdBy, Date.now());
		await insert.execute();
		return (await ownDraft(scope).executeTakeFirst()) !== undefined;
	}

	/** The organization's job; null when it has no such job. */
	async readOrgJob(orgId: OrgId, id: JobId): Promise<Job | null> {
		const row = await db
			.selectFrom("jobs")
			.selectAll()
			.where("id", "=", id)
			.where("orgId", "=", orgId)
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	/**
	 * Any organization's job, by its id, for code acting for no organization (the engine
	 * screening an application to it). Null for an unknown id.
	 */
	async readJob(id: JobId): Promise<Job | null> {
		const row = await db
			.selectFrom("jobs")
			.selectAll()
			.where("id", "=", JobIdSchema.parse(id))
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	/** The ids of the organization's open jobs, whose workflows care when its credit changes. */
	async listOpenIds(orgId: OrgId): Promise<JobId[]> {
		const rows = await db
			.selectFrom("jobs")
			.select("id")
			.where("orgId", "=", orgId)
			.where("status", "=", "open")
			.execute();
		return rows.map((row) => JobIdSchema.parse(row.id));
	}

	/**
	 * Used only to rebuild the job workflow's Temporal state: a run started with no state handed on
	 * (the last one was terminated) reads this and picks up from where that one was. One query, so a
	 * restart costs one read and sees one moment. Joined from the job, so a job with no applications
	 * gives one row with no application, and an unknown id none, which is null. Oldest application
	 * first, the order they are read in.
	 */
	async readFullState(id: JobId): Promise<JobFullState | null> {
		const rows = await db
			.selectFrom("jobs")
			.leftJoin("applications", "applications.jobId", "jobs.id")
			.leftJoin("applicationSync", "applicationSync.applicationId", "applications.id")
			.select((eb) => [
				"applications.id as applicationId",
				"applications.jobId",
				...selectFullStateColumns(eb),
				sql<number>`coalesce(application_sync.version, 0)`.as("version"),
				"applicationSync.advance",
			])
			.where("jobs.id", "=", JobIdSchema.parse(id))
			.orderBy("applications.createdAt")
			.execute();
		if (rows.length === 0) return null;

		/**
		 * The left join gives a job with no applications one row, with a null application id, so that row
		 * is dropped here, while an unknown job has no row at all:
		 *   job with 2 applications → 2 rows, 2 applied
		 *   job with no applications → 1 row with applicationId null, 0 applied
		 *   unknown job → 0 rows, null above
		 */
		const applied = rows.filter((row) => row.applicationId !== null);
		return { applications: applied.map((row) => JobApplicationStateSchema.parse(row)) };
	}

	/**
	 * The organization's job with its skills, location and assessment focus. Null when the
	 * organization has no job with this id.
	 */
	async readOrgJobDetails(orgId: OrgId, id: JobId): Promise<JobDetails | null> {
		const row = await selectJobDetails(orgId, id).executeTakeFirst();
		if (row === undefined) return null;
		const { skills, location, assessmentFocus, ...job } = row;
		const details = JobDetailsPartsSchema.parse({ skills, location, assessmentFocus });
		return {
			...JobSchema.parse(job),
			skills: details.skills.map(chosenSkill),
			location: details.location,
			assessmentFocus: details.assessmentFocus,
		};
	}

	/**
	 * The published job (open or closed) with this public code, from any organization: what its
	 * public page shows. Null for a draft, which candidates cannot see yet.
	 */
	async readPublishedJob(code: string): Promise<Job | null> {
		const row = await db
			.selectFrom("jobs")
			.selectAll()
			.where("code", "=", code)
			.where("status", "<>", "draft")
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	/**
	 * A page of the organization's jobs, newest first, each with its skills: `limit` jobs
	 * starting at the job `from` (the first page when null), and where the next page starts,
	 * null after the last. Paging by a job rather than an offset keeps pages steady while jobs
	 * are created; a `from` the organization has no job with gives an empty page.
	 */
	async list({
		orgId,
		from,
		limit,
	}: {
		orgId: OrgId;
		from: JobId | null;
		limit: number;
	}): Promise<JobPage> {
		const rows = await db
			.selectFrom("jobs")
			.selectAll()
			.where("orgId", "=", orgId)
			.where(startingAt(orgId, from))
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.limit(limit + 1)
			.execute();
		return this.toPage(z.array(JobSchema).parse(rows), limit);
	}

	/**
	 * A page of the jobs open to candidates, from every organization, latest published first,
	 * each with its skills: what candidates browse to apply, narrowed by their filters. Paged
	 * like list(), with the same filters for every page; a `from` that was never published gives
	 * an empty page.
	 */
	async listOpen({
		from,
		limit,
		filters,
	}: {
		from: JobId | null;
		limit: number;
		filters: OpeningFilters;
	}): Promise<JobPage> {
		const rows = await db
			.selectFrom("jobs")
			.selectAll()
			.where("status", "=", "open")
			.where(matching(OpeningFiltersSchema.parse(filters)))
			.where(publishedFrom(from))
			.orderBy("publishedAt", "desc")
			.orderBy(rowid, "desc")
			.limit(limit + 1)
			.execute();
		return this.toPage(z.array(JobSchema).parse(rows), limit);
	}

	/**
	 * The first `limit` of the jobs read for a page, with their skills, and the job the next
	 * page starts at: the one read past the limit, if any.
	 */
	private async toPage(jobs: Job[], limit: number): Promise<JobPage> {
		const page = jobs.slice(0, limit);
		const skills = await this.readSkillsOfJobs(page.map((job) => job.id));
		const next = jobs.at(limit);

		return {
			jobs: page.map((job) => ({
				...job,
				skills: skills.filter((skill) => skill.jobId === job.id).map(chosenSkill),
			})),
			next: next === undefined ? null : next.id,
		};
	}

	/**
	 * The skills of a page of jobs, each job's in order, in one query binding the ids as one value
	 * (among), however long the page.
	 */
	private async readSkillsOfJobs(jobIds: JobId[]) {
		if (jobIds.length === 0) return [];
		const rows = await selectSkills()
			.innerJoin("jobSkills", "jobSkills.skillId", "skills.id")
			.select("jobSkills.jobId")
			.where("jobSkills.jobId", "in", among(jobIds))
			.orderBy("jobSkills.position")
			.execute();
		return z.array(JobSkillSchema).parse(rows);
	}

	/**
	 * Changes a draft's fields; fields the patch leaves out are kept. Null when the
	 * organization has no draft with this id, or the location, assessment or question is not one
	 * it can use.
	 */
	async update(orgId: OrgId, id: JobId, patch: JobPatch): Promise<Job | null> {
		const { locationId, assessmentId, questionId } = patch;
		const row = await db
			.updateTable("jobs")
			.set({
				role: patch.role,
				description: patch.description,
				seniority: patch.seniority,
				employmentType: patch.employmentType,
				workplace: patch.workplace,
				locationId,
				assessmentId,
				questionId,
				updatedAt: Date.now(),
			})
			.where(isOwnDraft({ orgId, id }))
			.where(canUseLocation(orgId, locationId))
			.where(canUseAssessment(orgId, assessmentId))
			.where(canUseQuestion(orgId, questionId))
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	/**
	 * A job's skills, in the order the recruiter listed them. Takes only the job's id: the
	 * caller has already loaded the job through readOrgJob() or readPublishedJob(), which scope it.
	 */
	async readSkills(jobId: JobId): Promise<ChosenSkill[]> {
		const rows = await selectSkills()
			.innerJoin("jobSkills", "jobSkills.skillId", "skills.id")
			.where("jobSkills.jobId", "=", jobId)
			.orderBy("jobSkills.position")
			.execute();
		return z.array(SkillSchema).parse(rows).map(chosenSkill);
	}

	/**
	 * Replaces a draft's skills, in order. False when the organization has no draft with this
	 * id; the skills of a published job are frozen.
	 */
	async setSkills(orgId: OrgId, id: JobId, skillIds: readonly SkillId[]): Promise<boolean> {
		const scope = { orgId, id };
		const [touched] = await batch([
			db.updateTable("jobs").set({ updatedAt: Date.now() }).where(isOwnDraft(scope)),
			...replaceSkills(scope, skillIds),
		]);
		// Every statement is guarded by ownDraft, so the touch's row count says which case it was.
		return touched?.changes === 1;
	}

	/**
	 * Saves a whole draft in one atomic batch, creating the job if this is its first save: all
	 * of it or, for anything but the organization's draft, none of it. False in that case. The
	 * draft's assessment is left as it is.
	 */
	async saveDraft({
		orgId,
		createdBy,
		id,
		draft,
	}: {
		orgId: OrgId;
		createdBy: UserId;
		id: JobId;
		draft: Draft;
	}): Promise<boolean> {
		const now = Date.now();
		const scope = { orgId, id };

		const update = db
			.updateTable("jobs")
			.set({
				role: draft.role,
				description: draft.description,
				seniority: draft.seniority,
				employmentType: draft.employmentType,
				workplace: draft.workplace,
				locationId: usableLocation(orgId, draft.locationId),
				updatedAt: now,
			})
			.where(isOwnDraft(scope));

		const queries: Compilable[] = [
			await insertJob(scope, createdBy, now),
			update,
			...replaceSkills(scope, draft.skillIds),
		];
		const results = await batch(queries);
		// The job update says whether this was the organization's draft.
		return results.at(queries.indexOf(update))?.changes === 1;
	}

	/**
	 * Opens a complete draft to candidates. Null when the organization has no draft with
	 * this id; otherwise either the published job or what the draft still lacks.
	 */
	async publish(orgId: OrgId, id: JobId): Promise<PublishResult | null> {
		const job = await this.readOrgJob(orgId, id);
		if (job === null || job.status !== "draft") return null;

		const [skills, grading, ourQuestion] = await Promise.all([
			this.readSkills(id),
			this.readGrading(orgId, job.assessmentId),
			this.isOurQuestion(orgId, job.questionId),
		]);
		// A remote job open anywhere has no location.
		const missing: Missing[] = PUBLISH_FIELDS.filter(
			(key) => job[key] === null && !(key === "locationId" && job.workplace === "remote"),
		);
		if (skills.length === 0) missing.push("skills");
		if (grading?.checks === 0) missing.push("rubric");
		if (missing.length > 0) return { published: false, missing };

		const row = await this.open(job, {
			assessment: grading?.curated === true,
			question: ourQuestion,
		});
		// A concurrent call published it, or changed its assessment or question, since the read.
		if (row === undefined) return null;
		return { published: true, job: JobSchema.parse(row) };
	}

	/**
	 * Opens the draft as read; undefined if it changed since. Its assessment when curated, and its
	 * question when ours, are first copied into the company's own, which the job then uses, so our
	 * edits never reach its candidates. One batch: the copies, then the job opened on them.
	 */
	private async open(
		job: Job,
		ours: { assessment: boolean; question: boolean },
	): Promise<UnknownRow | undefined> {
		const now = Date.now();
		const made = { scope: { orgId: job.orgId, jobId: job.id }, createdBy: job.createdBy, now };
		const assessment = copyOfOurs({
			ours: ours.assessment,
			source: job.assessmentId,
			newId: newAssessmentId,
		});
		const question = copyOfOurs({
			ours: ours.question,
			source: job.questionId,
			newId: newQuestionId,
		});
		const copies = [
			...(assessment === null ? [] : [copyAssessment({ ...made, ...assessment })]),
			...(question === null ? [] : [copyQuestion({ ...made, ...question })]),
		];
		const open = db
			.updateTable("jobs")
			.set({
				status: "open",
				publishedAt: now,
				updatedAt: now,
				assessmentId: assessment?.id,
				questionId: question?.id,
			})
			.where(isOwnDraft({ orgId: job.orgId, id: job.id }))
			.where(sql<SqlBool>`assessment_id IS ${job.assessmentId}`)
			.where(sql<SqlBool>`question_id IS ${job.questionId}`)
			.returningAll();
		const results = await batch([...copies, open]);
		return results.at(-1)?.rows.at(0);
	}

	/** Whether the job's question is one of ours, which publishing copies; false for none. */
	private async isOurQuestion(orgId: OrgId, id: QuestionId | null): Promise<boolean> {
		if (id === null) return false;
		const row = await db
			.selectFrom("questions")
			.select("orgId")
			.where("id", "=", id)
			.where(questionVisibleTo(orgId))
			.executeTakeFirst();
		return row !== undefined && row.orgId === null;
	}

	/**
	 * Stops an open job from taking applications. Null when the organization has no open job
	 * with this id.
	 */
	async close(orgId: OrgId, id: JobId): Promise<Job | null> {
		const now = Date.now();
		const row = await db
			.updateTable("jobs")
			.set({ status: "closed", closedAt: now, updatedAt: now })
			.where("id", "=", id)
			.where("orgId", "=", orgId)
			.where("status", "=", "open")
			.returningAll()
			.executeTakeFirst();
		return row === undefined ? null : JobSchema.parse(row);
	}

	/** The job's assessment's checks, and whether it is curated; null for none. */
	private async readGrading(orgId: OrgId, id: AssessmentId | null): Promise<Grading | null> {
		if (id === null) return null;
		const row = await db
			.selectFrom("assessments")
			.select(["kind", "rubric"])
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		const { kind, rubric } = GradingSchema.parse(row);
		return { checks: rubric.length, curated: kind === "curated" };
	}
}

/** The locations an organization can use with this id: one, or none. */
function locationsAvailable(orgId: OrgId, locationId: LocationId) {
	return db
		.selectFrom("locations")
		.select("locations.id")
		.where("locations.id", "=", locationId)
		.where(locationAvailableTo(orgId));
}

/** A job may point only at a location its organization can use: ours, or its own. */
function canUseLocation(orgId: OrgId, locationId: LocationId | null | undefined) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (typeof locationId !== "string") return eb.lit(true);
		return eb.exists(locationsAvailable(orgId, locationId));
	};
}

/** The location a save links: the one given if the organization can use it, otherwise none. */
function usableLocation(orgId: OrgId, locationId: LocationId | null) {
	if (locationId === null) return null;
	return locationsAvailable(orgId, locationId);
}

/**
 * The copy publishing makes of one of ours: its source, which it is based on, and its id; null
 * when the job keeps what it has.
 */
function copyOfOurs<Id extends AssessmentId | QuestionId>({
	ours,
	source,
	newId,
}: {
	ours: boolean;
	source: Id | null;
	newId: () => Id;
}) {
	if (!ours || source === null) return null;
	return { source, basedOn: source, id: newId() };
}

/**
 * A job may be given only a question its organization can choose: one of our published ones, or
 * its own copy (see listedTo).
 */
function canUseQuestion(orgId: OrgId, questionId: QuestionId | null | undefined) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (typeof questionId !== "string") return eb.lit(true);
		return eb.exists(
			db
				.selectFrom("questions")
				.select("id")
				.where("id", "=", questionId)
				.where(questionListedTo(orgId)),
		);
	};
}

/** A job may be given only an assessment its organization can choose (see listedTo). */
function canUseAssessment(orgId: OrgId, assessmentId: AssessmentId | null | undefined) {
	return (eb: ExpressionBuilder<Tables, "jobs">) => {
		if (typeof assessmentId !== "string") return eb.lit(true);
		return eb.exists(
			db
				.selectFrom("assessments")
				.select("id")
				.where("id", "=", assessmentId)
				.where(listedTo(orgId)),
		);
	};
}
