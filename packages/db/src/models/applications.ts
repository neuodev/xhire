import {
	type ApplicationId,
	ApplicationIdSchema,
	type CvId,
	CvIdSchema,
	type InterviewKind,
	type JobId,
	JobIdSchema,
	LocationIdSchema,
	newApplicationId,
	type OrgId,
	STAGES,
	type Stage,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import { type ExpressionBuilder, sql } from "kysely";
import { jsonArrayFrom, jsonObjectFrom } from "kysely/helpers/sqlite";
import { omit, pick } from "remeda";
import { z } from "zod";

import {
	CursorError,
	cutPage,
	decodeCursor,
	filterAfter,
	filterBefore,
	type OrderKeys,
	sortBackBy,
	sortBy,
} from "@/cursor";
import { batch, db, rowid, type Tables } from "@/db";
import { countOf } from "@/models/budgets";
import { listedSkills } from "@/models/candidates";
import {
	type Applicant,
	ApplicantDetailsSchema,
	type ApplicantFilters,
	type ApplicantPlace,
	ApplicantPlaceSchema,
	ApplicantSchema,
	type ApplicantSort,
	type Application,
	type ApplicationFullState,
	ApplicationFullStateSchema,
	ApplicationSchema,
	type ApplicationView,
	ApplicationViewSchema,
	BOUNDS_BY_EXPERIENCE,
	BOUNDS_BY_SALARY,
	type Bounds,
	type ListedApplication,
	ListedApplicationSchema,
	type ReservedAdvance,
	ReservedAdvanceSchema,
	type Salary,
	SalarySchema,
} from "@/schemas/applications";
import { byStage } from "@/schemas/budgets";
import { type Cv, CvSchema } from "@/schemas/cvs";
import { json, NameSchema } from "@/schemas/names";
import { CursorSchema, type Page } from "@/schemas/page";
import {
	APPLICANT_STATES,
	type ApplicantNeighbours,
	ApplicantNeighboursSchema,
	ApplicantProgressSchema,
	type ApplicantStanding,
	ApplicantStandingSchema,
	type ApplicantState,
	type ApplicantStatus,
	type ListedApplicant,
	STATUS_BY_STATE,
	type StageStates,
	StageStatesSchema,
	type ViewedApplicant,
} from "@/schemas/progress";

/** An expression on `applications`, in the query using it. */
type OnApplication = ExpressionBuilder<Tables, "applications">;

/** Whether the analysis flagged the application: its score holds a flag. */
function isFlagged(eb: OnApplication) {
	return eb.exists(
		eb
			.selectFrom("stageScores")
			.select("stageScores.applicationId")
			.whereRef("stageScores.applicationId", "=", "applications.id")
			.where("stageScores.stage", "=", "analysis")
			.where((score) =>
				score(score.fn("json_array_length", ["stageScores.flags"]), ">", score.lit(0)),
			),
	);
}

/** Whether the application's assessment was evaluated. */
function isEvaluated(eb: OnApplication) {
	return eb.exists(
		eb
			.selectFrom("assessmentEvaluations")
			.select("assessmentEvaluations.applicationId")
			.whereRef("assessmentEvaluations.applicationId", "=", "applications.id"),
	);
}

/**
 * The application's interview of this kind, as a JSON object, for getFullState; null before an
 * invitation.
 */
function selectStoredInterview(eb: OnApplication, kind: InterviewKind) {
	return jsonObjectFrom(
		eb
			.selectFrom("interviews")
			.select([
				"interviews.id",
				"interviews.status",
				"interviews.invitedAt",
				"interviews.startedAt",
				"interviews.leftAt",
				"interviews.endReason",
				"interviews.video",
			])
			.whereRef("interviews.applicationId", "=", "applications.id")
			.where("interviews.kind", "=", kind),
	);
}

/**
 * Whether the application's interview of this kind was evaluated, for getFullState: it has a report, and
 * the report was not skipped:
 *   a report, skipped null             → 1
 *   a report, skipped "no-transcript"  → 0
 *   no report                          → 0
 */
function selectInterviewEvaluated(eb: OnApplication, kind: InterviewKind) {
	return eb.exists(
		eb
			.selectFrom("interviewEvaluations")
			.innerJoin("interviews", "interviews.id", "interviewEvaluations.interviewId")
			.select("interviews.id")
			.whereRef("interviews.applicationId", "=", "applications.id")
			.where("interviews.kind", "=", kind)
			.where(
				(evaluation) =>
					evaluation.fn("json_extract", ["interviewEvaluations.report", sql.lit("$.skipped")]),
				"is",
				null,
			),
	);
}

/**
 * The application's interview of this kind, whole, as JSON in InterviewSchema's fields, for the
 * candidate's list (Applications.list); null before an invitation.
 */
function selectInterview(kind: InterviewKind) {
	return sql<string | null>`(
		select json_object(
			'id', id, 'applicationId', application_id, 'kind', kind, 'status', status, 'plan', plan,
			'invitedAt', invited_at, 'expiresAt', expires_at, 'openedAt', opened_at,
			'joinedAt', joined_at, 'rejoinedAt', rejoined_at, 'startedAt', started_at,
			'leftAt', left_at, 'endedAt', ended_at, 'endReason', end_reason, 'video', video
		)
		from interviews where application_id = applications.id and kind = ${kind}
	)`;
}

/**
 * The application's assessment submission, as JSON in AssessmentSubmissionSchema's fields, for
 * getFullState and the candidate's list; null before the assessment is assigned.
 */
function selectSubmission() {
	return sql<string | null>`(
		select json_object(
			'applicationId', application_id, 'assignedAt', assigned_at, 'openedAt', opened_at,
			'submittedAt', submitted_at, 'repositoryUrl', repository_url, 'dormantAt', dormant_at
		)
		from assessment_submissions where application_id = applications.id
	)`;
}

/**
 * What a workflow rebuilds an application's Temporal state from, as columns of a query on
 * `applications`, shared by Applications.getFullState and Jobs.readFullState: its charges in the
 * order they were held, its interviews and assessment submission as JSON, whether its assessment
 * and its interviews were evaluated (a skipped report not counting), and whether it was flagged at
 * the analysis.
 */
export function selectFullStateColumns(eb: OnApplication) {
	return [
		jsonArrayFrom(
			eb
				.selectFrom("transactions")
				.select(["transactions.id", "transactions.status", "transactions.stage"])
				.whereRef("transactions.applicationId", "=", "applications.id")
				.where("transactions.kind", "=", "charge")
				.orderBy("transactions.createdAt")
				.orderBy(rowid),
		).as("charges"),
		selectStoredInterview(eb, "screening").as("screening"),
		selectStoredInterview(eb, "technical").as("technical"),
		selectSubmission().as("submission"),
		isEvaluated(eb).as("assessmentEvaluated"),
		selectInterviewEvaluated(eb, "screening").as("screeningEvaluated"),
		selectInterviewEvaluated(eb, "technical").as("technicalEvaluated"),
		isFlagged(eb).as("flagged"),
	] as const;
}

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
			"applications.stage",
			"applications.state",
			"applications.since",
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

/** A row of selectViews(), as the database gives it. */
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

/**
 * A job's applicants: everyone, or only those a name search finds, and only those `filters` keep.
 */
type JobApplicants = {
	/** The organization hiring. */
	orgId: OrgId;
	/** Its job. */
	jobId: JobId;
	/** Only the candidates whose name or email holds this, as typed; everyone when left out. */
	search?: string;
	/** What to narrow them to; nothing when left out. */
	filters?: ApplicantFilters;
};

/**
 * `values` as a table of one `value` column, bound as one JSON array, as D1 takes only 100
 * parameters a query: however many places a filter names.
 */
function listed(values: readonly string[]) {
	return sql<{ value: string }>`json_each(${JSON.stringify(values)})`.as("listed");
}

/**
 * Whether the applicant's user has `search` in their name or email, whatever its case: their
 * first and last names and email, lower-cased and joined by spaces, must hold it, as typed,
 * lower-cased and trimmed.
 *   "galal ahmed" in "Galal Ahmed galal@xhire.net" → found;  "  GALAL " → found
 *   "ahmed galal" → not found: the words are in another order
 */
function named(search: string) {
	const typed = search.trim().toLowerCase();
	return (eb: ExpressionBuilder<Tables, "applications">) =>
		eb.exists(
			eb
				.selectFrom("users")
				.select("users.id")
				.whereRef("users.id", "=", "applications.userId")
				.where(
					sql<boolean>`instr(lower(coalesce(users.first_name, '') || ' ' || coalesce(users.last_name, '') || ' ' || users.email), ${typed}) > 0`,
				),
		);
}

/** The job's applicants, narrowed to a name `search` and to `filters` when given. */
function selectForJob({ orgId, jobId, search, filters }: JobApplicants) {
	return selectApplicants(orgId)
		.where("applications.jobId", "=", jobId)
		.$call((query) => {
			if (search === undefined) return query;
			return query.where(named(search));
		})
		.$call((query) => {
			if (filters === undefined) return query;
			return query.where(matching(filters));
		});
}

/** An expression on the applicants selectApplicants reads. */
type OnApplicant = ExpressionBuilder<Tables, "applications" | "candidates" | "locations">;

/**
 * The applicants the filters keep (ApplicantFiltersSchema): one of the values chosen in each
 * filter set, an empty filter adding no condition, so NO_APPLICANT_FILTERS keeps everyone.
 */
function matching(filters: ApplicantFilters) {
	return (eb: OnApplicant) => {
		const conditions = [
			ifChosen(filters.stages, (stages) => eb("applications.stage", "in", stages)),
			ifChosen(filters.statuses, (statuses) => eb("applications.state", "in", statesIn(statuses))),
			ifChosen(filters.places, (places) => {
				const chosen = eb.selectFrom(listed(places)).select("listed.value");
				return eb.or([eb("locations.id", "in", chosen), eb("locations.parentId", "in", chosen)]);
			}),
			ifChosen(filters.experience, (ranges) =>
				eb.or(
					ranges.map((range) =>
						within(eb, "candidates.experienceYears", BOUNDS_BY_EXPERIENCE[range]),
					),
				),
			),
			ifChosen(filters.salary, (ranges) =>
				eb.or(ranges.map((range) => within(eb, "applications.salaryMin", BOUNDS_BY_SALARY[range]))),
			),
		];
		return eb.and(conditions.filter((condition) => condition !== null));
	};
}

/** The states these statuses hold: ["todo"] → ["invited", "assigned"]. */
function statesIn(statuses: readonly ApplicantStatus[]): ApplicantState[] {
	return APPLICANT_STATES.filter((state) => statuses.includes(STATUS_BY_STATE[state]));
}

/** `condition` on the values chosen in a filter; null, no condition, while none is. */
function ifChosen<T, C>(values: readonly T[], condition: (values: readonly T[]) => C): C | null {
	if (values.length === 0) return null;
	return condition(values);
}

/**
 * Whether the column is in the bounds: { min: 3, below: 6 } keeps 3 to 5, and with `below` null
 * any number from `min` up. A null column, as experience not given, is in none.
 */
function within(
	eb: OnApplicant,
	column: "candidates.experienceYears" | "applications.salaryMin",
	bounds: Bounds,
) {
	const from = eb(column, ">=", bounds.min);
	if (bounds.below === null) return from;
	return eb.and([from, eb(column, "<", bounds.below)]);
}

/** An application as a recruiter's URL names it: within an organization's job. */
type ApplicationRef = {
	/** The organization hiring. */
	orgId: OrgId;
	/** Its job. */
	jobId: JobId;
	/** The application. */
	id: ApplicationId;
};

/** The place columns as a ChosenLocation ("Maadi" with its parent "Cairo"). Names are JSON text. */
const PlaceSchema = z
	.strictObject({
		/** The place. */
		locationId: LocationIdSchema,
		/** Its name. */
		locationName: json(NameSchema),
		/** The name of the governorate it is in; null for a governorate. */
		parentName: json(NameSchema).nullable(),
	})
	.transform(({ locationId, locationName, parentName }) => ({
		id: locationId,
		name: locationName,
		parent: parentName === null ? null : { name: parentName },
	}));

/**
 * A row with its place columns gathered into `location`:
 *   { id, locationId, locationName: '{"en":"Maadi"}', parentName: '{"en":"Cairo"}' }
 *   → { id, location: { id: locationId, name: { en: "Maadi" }, parent: { name: { en: "Cairo" } } } }
 */
function withLocation<Row extends z.input<typeof PlaceSchema>>(row: Row) {
	const columns = ["locationId", "locationName", "parentName"] as const;
	return { ...omit(row, columns), location: PlaceSchema.parse(pick(row, columns)) };
}

/**
 * Where a page of a job's applicants ends, as its cursor keeps it: the sort it was read in, and
 * the last applicant's keys in that sort's order (APPLICANT_KEYS), by the same names.
 */
const ApplicantCursorSchema = z.discriminatedUnion("sort", [
	z.strictObject({
		/** Latest first. */
		sort: z.literal("newest"),
		/** When the last applicant applied. */
		createdAt: z.int(),
		/** The last applicant. */
		id: ApplicationIdSchema,
	}),
	z.strictObject({
		/** Most experienced first. */
		sort: z.literal("experience"),
		/** 1 when the last applicant gave no experience, as they come last. */
		unknown: z.union([z.literal(0), z.literal(1)]),
		/** Their years of experience. */
		years: z.int(),
		/** When they applied. */
		createdAt: z.int(),
		/** The last applicant. */
		id: ApplicationIdSchema,
	}),
	z.strictObject({
		/** Lowest salary first. */
		sort: z.literal("salary"),
		/** The least the last applicant asked for. */
		min: z.int(),
		/** The most they asked for. */
		max: z.int(),
		/** When they applied. */
		createdAt: z.int(),
		/** The last applicant. */
		id: ApplicationIdSchema,
	}),
]);

/** See ApplicantCursorSchema. */
type ApplicantCursor = z.infer<typeof ApplicantCursorSchema>;

/**
 * Each sort's order, key by key, each ascending (OrderKeys); a later key only orders applicants
 * the keys before it tie on, and every sort ends at the latest application, then the id:
 *   newest      -created_at, id
 *   experience  experience_years IS NULL (0 first: those who said), -experience_years (the most
 *               first; 0 for none, which the key before already sets last), -created_at, id
 *   salary      salary_min, salary_max (the lowest asked first), -created_at, id
 */
const APPLICANT_KEYS: Record<ApplicantSort, OrderKeys> = {
	newest: [sql`-applications.created_at`, sql`applications.id`],
	experience: [
		sql`candidates.experience_years IS NULL`,
		sql`-coalesce(candidates.experience_years, 0)`,
		sql`-applications.created_at`,
		sql`applications.id`,
	],
	salary: [
		sql`applications.salary_min`,
		sql`applications.salary_max`,
		sql`-applications.created_at`,
		sql`applications.id`,
	],
};

/** What an applicant's keys in every sort are read from (APPLICANT_KEYS). */
type Keyed = Pick<Applicant, "id" | "createdAt" | "experienceYears" | "salaryMin" | "salaryMax">;

/**
 * An applicant's keys in a sort's order, as its cursor keeps them.
 *   "newest", { createdAt: 900, id }                           → { sort, createdAt: 900, id }
 *   "experience", { experienceYears: null, createdAt: 900, id } → { unknown: 1, years: 0, … }
 *   "experience", { experienceYears: 4, createdAt: 900, id }    → { unknown: 0, years: 4, … }
 *   "salary", { salaryMin: 20000, salaryMax: 30000, … }         → { min: 20000, max: 30000, … }
 */
function cursorOf(sort: ApplicantSort, applicant: Keyed): ApplicantCursor {
	if (sort === "newest") return { sort, createdAt: applicant.createdAt, id: applicant.id };
	if (sort === "salary")
		return {
			sort,
			min: applicant.salaryMin,
			max: applicant.salaryMax,
			createdAt: applicant.createdAt,
			id: applicant.id,
		};

	/** Experience: who gave none comes last (unknown 1), their years read as 0. */
	const years = applicant.experienceYears;
	if (years === null)
		return { sort, unknown: 1, years: 0, createdAt: applicant.createdAt, id: applicant.id };
	return { sort, unknown: 0, years, createdAt: applicant.createdAt, id: applicant.id };
}

/**
 * A cursor's values in its sort's key order (APPLICANT_KEYS), negated where the key is.
 *   { sort: "newest", createdAt: 900, id }                         → [-900, id]
 *   { sort: "experience", unknown: 0, years: 4, createdAt: 900, id } → [0, -4, -900, id]
 *   { sort: "salary", min: 20000, max: 30000, createdAt: 900, id } → [20000, 30000, -900, id]
 */
function valuesOf(cursor: ApplicantCursor): (string | number)[] {
	if (cursor.sort === "newest") return [-cursor.createdAt, cursor.id];
	if (cursor.sort === "experience")
		return [cursor.unknown, -cursor.years, -cursor.createdAt, cursor.id];
	return [cursor.min, cursor.max, -cursor.createdAt, cursor.id];
}

/**
 * The order a job's list runs in: its sort's keys (APPLICANT_KEYS), under the stages' when it is
 * grouped, each stage's applicants together, the stages in `stages`' order; null for one
 * ungrouped list.
 *   "newest", null                               → -created_at, id
 *   "newest", [technical, assessment, …, analysis] → the stage's rank (technical 0), -created_at, id
 */
function orderOf(sort: ApplicantSort, stages: readonly Stage[] | null): OrderKeys {
	if (stages === null) return APPLICANT_KEYS[sort];
	return [stageRank(stages), ...APPLICANT_KEYS[sort]];
}

/**
 * A stage's rank in a grouped list, in SQL: its index in `stages`, a stage they leave out after
 * them all, as rankOf reads it. The stages are our own constants, so they are written into the
 * SQL rather than bound, as D1 takes only 100 parameters a query.
 *   [technical, analysis] → CASE applications.stage WHEN 'technical' THEN 0
 *                           WHEN 'analysis' THEN 1 ELSE 2 END
 */
function stageRank(stages: readonly Stage[]) {
	const ranks = stages.map((stage, rank) => sql`WHEN ${sql.lit(stage)} THEN ${sql.lit(rank)}`);
	return sql`CASE applications.stage ${sql.join(ranks, sql` `)} ELSE ${sql.lit(stages.length)} END`;
}

/**
 * A stage's rank in a grouped list, as stageRank writes it in SQL.
 *   [technical, analysis], analysis  → 1
 *   [technical, analysis], screening → 2, after them all
 */
function rankOf(stages: readonly Stage[], stage: Stage): number {
	const rank = stages.indexOf(stage);
	if (rank === -1) return stages.length;
	return rank;
}

/** Where an application sits in its job's list, as read to page around it: its keys and stage. */
const ListPlaceSchema = z.strictObject({
	...ApplicantSchema.pick({
		id: true,
		createdAt: true,
		experienceYears: true,
		salaryMin: true,
		salaryMax: true,
	}).shape,
	/** The stage the list groups it under. */
	stage: z.enum(STAGES),
});

/** See ListPlaceSchema. */
type ListPlace = z.infer<typeof ListPlaceSchema>;

/**
 * An application's values in a list's order (orderOf), for filterAfter and filterBefore.
 *   "newest", null, { createdAt: 900, id }                       → [-900, id]
 *   "newest", [technical, analysis], { stage: "analysis", … }    → [1, -900, id]
 */
function placeOf(
	sort: ApplicantSort,
	stages: readonly Stage[] | null,
	place: ListPlace,
): (string | number)[] {
	const values = valuesOf(cursorOf(sort, place));
	if (stages === null) return values;
	return [rankOf(stages, place.stage), ...values];
}

/** How many a job's list holds, and how many of them come before an application in it. */
const CountsSchema = z.strictObject({
	/** How many the list holds. */
	total: z.int(),
	/** How many come before the application. */
	before: z.int(),
});

/**
 * The cursor `after` names, for a page in this sort; a CursorError for one read in another sort,
 * whose place means nothing in this one.
 */
function cursorFor(sort: ApplicantSort, after: string): ApplicantCursor {
	const cursor = decodeCursor(ApplicantCursorSchema, CursorSchema.parse(after));
	if (cursor.sort !== sort) throw new CursorError(`A cursor of the ${cursor.sort} sort: ${after}`);
	return cursor;
}

/** Reads and writes applications, for recruiters and candidates. */
export class Applications {
	/**
	 * A page of the applicants to one of the organization's jobs, each with how far they got, in
	 * the sort asked for, up to `limit`: the first with `after` null, then each after the cursor
	 * the one before it gave (schemas/page.ts), read in the same sort. Only those at `stage` (every
	 * stage's for null), of those a `search` names and `filters` keep when given. None for another
	 * organization's job.
	 */
	async pageForJob({
		stage,
		sort,
		limit,
		after,
		...scope
	}: JobApplicants & {
		stage: Stage | null;
		sort: ApplicantSort;
		limit: number;
		after: string | null;
	}): Promise<Page<ListedApplicant>> {
		const keys = APPLICANT_KEYS[sort];

		/** Where the page starts: after the place the cursor keeps; at the first without one. */
		const from = after === null ? null : cursorFor(sort, after);
		const rows = await selectForJob(scope)
			.select(["applications.stage", "applications.state", "applications.since"])
			.$call((query) => {
				if (stage === null) return query;
				return query.where("applications.stage", "=", stage);
			})
			.$call((query) => {
				if (from === null) return query;
				return query.where(filterAfter(keys, valuesOf(from)));
			})
			.$call(sortBy(keys))
			.limit(limit + 1)
			.execute();
		return cutPage({
			rows: rows.map(({ stage, state, since, ...row }) => ({
				...ApplicantSchema.parse(withLocation(row)),
				progress: ApplicantProgressSchema.parse({ stage, state, since }),
			})),
			limit,
			readKeys: (applicant) => cursorOf(sort, applicant),
		});
	}

	/**
	 * Where one application sits in its job's list, as the list runs (pageForJob's sort, grouped
	 * under `stages` in their order, or ungrouped for null), of those a `search` names and `filters`
	 * keep when given: the applications just before and after it, and its place among them all, for the
	 * pager on its page. Read by its keys (keyset), so it costs the same in a list of 10 or 10,000:
	 *   [a, b, c], at b → { previous: a, next: c, place: 2, total: 3 }
	 * Null when the list does not hold it: an unknown id, another job, another organization's job,
	 * or one the filters leave out.
	 */
	async neighboursForJob({
		id,
		sort,
		stages,
		...scope
	}: JobApplicants & {
		id: ApplicationId;
		sort: ApplicantSort;
		stages: readonly Stage[] | null;
	}): Promise<ApplicantNeighbours | null> {
		const row = await selectForJob(scope)
			.clearSelect()
			.select([
				"applications.id",
				"applications.createdAt",
				"applications.salaryMin",
				"applications.salaryMax",
				"candidates.experienceYears",
				"applications.stage",
			])
			.where("applications.id", "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;

		/** The list's order, and the application's place in it, which the others are read around. */
		const keys = orderOf(sort, stages);
		const here = placeOf(sort, stages, ListPlaceSchema.parse(row));

		/** The one just before it (the last of those before), the one just after it, and the counts. */
		const [previous, next, counts] = await Promise.all([
			selectForJob(scope)
				.clearSelect()
				.select("applications.id")
				.where(filterBefore(keys, here))
				.$call(sortBackBy(keys))
				.limit(1)
				.executeTakeFirst(),
			selectForJob(scope)
				.clearSelect()
				.select("applications.id")
				.where(filterAfter(keys, here))
				.$call(sortBy(keys))
				.limit(1)
				.executeTakeFirst(),
			selectForJob(scope)
				.clearSelect()
				.select((eb) => [
					eb.fn.countAll<number>().as("total"),
					sql<number>`count(*) FILTER (WHERE ${filterBefore(keys, here)})`.as("before"),
				])
				.executeTakeFirstOrThrow(),
		]);

		/** Its place counts from 1: none before it → 1. */
		const counted = CountsSchema.parse(counts);
		return ApplicantNeighboursSchema.parse({
			previous: previous?.id,
			next: next?.id,
			place: counted.before + 1,
			total: counted.total,
		});
	}

	/**
	 * How many of the job's applicants are at each stage, only of those a `search` names and
	 * `filters` keep when given; 0 for a stage no one is at, and for another organization's job.
	 */
	async countByStage(scope: JobApplicants): Promise<Record<Stage, number>> {
		const rows = await selectForJob(scope)
			.clearSelect()
			.select((eb) => ["applications.stage", eb.fn.countAll<number>().as("count")])
			.groupBy("applications.stage")
			.execute();
		return byStage((stage) => countOf(rows, stage));
	}

	/**
	 * How many applied to one of the organization's jobs, for its tab. 0 for another
	 * organization's job.
	 */
	async countForJob(orgId: OrgId, jobId: JobId): Promise<number> {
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
	 * Whether the user applied to any of the organization's jobs, so its recruiters see who they
	 * are, their photo included:
	 *   Omar applied to one of Xhire's jobs → true for Xhire, false for any other company
	 */
	async hasApplied({ orgId, userId }: { orgId: OrgId; userId: UserId }): Promise<boolean> {
		const row = await db
			.selectFrom("applications")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.select("applications.id")
			.where("jobs.orgId", "=", orgId)
			.where("applications.userId", "=", userId)
			.limit(1)
			.executeTakeFirst();
		return row !== undefined;
	}

	/**
	 * The places the job's applicants live in, as its place filter lists them: a district counts as
	 * its governorate (Nasr City as Cairo), the place most live in first. None for another
	 * organization's job.
	 */
	async placesForJob(orgId: OrgId, jobId: JobId): Promise<ApplicantPlace[]> {
		const rows = await selectApplicants(orgId)
			.where("applications.jobId", "=", jobId)
			.clearSelect()
			.select((eb) => [
				eb.fn.coalesce("parent.id", "locations.id").as("id"),
				eb.fn.coalesce("parent.name", "locations.name").as("name"),
			])
			.groupBy((eb) => eb.fn.coalesce("parent.id", "locations.id"))
			.orderBy((eb) => eb.fn.countAll(), "desc")
			.orderBy((eb) => eb.fn.coalesce("parent.id", "locations.id"))
			.execute();
		return rows.map((row) => ApplicantPlaceSchema.parse(row));
	}

	/**
	 * One applicant to one of the organization's jobs, with everything their page shows, and how far
	 * they got, as their row on the list reads it (pageForJob). Null for an unknown id, another job,
	 * or another organization's job.
	 */
	async viewForOrg({ orgId, jobId, id }: ApplicationRef): Promise<ViewedApplicant | null> {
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
				"applications.stage",
				"applications.state",
				"applications.since",
				"applications.states",
			])
			.where("applications.id", "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;
		const skills = await listedSkills(UserIdSchema.parse(row.userId));

		/** The row's details, then how far they got, which are the rest of it. */
		const details = omit(row, ["stage", "state", "since", "states"]);
		return {
			...ApplicantDetailsSchema.parse({ ...withLocation(details), skills }),
			progress: ApplicantProgressSchema.parse(pick(row, ["stage", "state", "since"])),
			states: readStates(row.states),
		};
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

	/**
	 * The candidate's applications with their jobs, latest first, each with its interviews and its
	 * assessment's submission, which say where it stands: their applications page. One query, each
	 * application's interviews and submission read beside it as JSON (selectInterview,
	 * selectSubmission).
	 */
	async list(userId: UserId): Promise<ListedApplication[]> {
		const rows = await selectViews()
			.select([
				selectInterview("screening").as("screening"),
				selectSubmission().as("submission"),
				selectInterview("technical").as("technical"),
			])
			.where("applications.userId", "=", userId)
			.orderBy("applications.createdAt", "desc")
			.orderBy("applications.id")
			.execute();
		return rows.map(({ screening, submission, technical, ...view }) =>
			ListedApplicationSchema.parse({ ...toView(view), screening, submission, technical }),
		);
	}

	/**
	 * One of the candidate's applications with its job: its own page. Null for an unknown id or
	 * someone else's.
	 */
	async view(userId: UserId, id: ApplicationId): Promise<ApplicationView | null> {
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
	async byId(id: ApplicationId): Promise<Application | null> {
		const row = await db
			.selectFrom("applications")
			.selectAll()
			.where("id", "=", ApplicationIdSchema.parse(id))
			.executeTakeFirst();
		return row === undefined ? null : ApplicationSchema.parse(row);
	}

	/**
	 * Used only to rebuild the application workflow's Temporal state: a run started with no state
	 * handed on (the last one was terminated) reads this and picks up from where that one was
	 * (engine/src/workflows/application/rebuild.ts). One query, so a restart costs one read and sees
	 * one moment. Null for an unknown id.
	 */
	async getFullState(id: ApplicationId): Promise<ApplicationFullState | null> {
		const row = await db
			.selectFrom("applications")
			.select((eb) => ["id as applicationId", "jobId", ...selectFullStateColumns(eb)])
			.where("id", "=", ApplicationIdSchema.parse(id))
			.executeTakeFirst();
		return row === undefined ? null : ApplicationFullStateSchema.parse(row);
	}

	/**
	 * Saves where the application stands, which its workflow does at each change. `since` moves only
	 * with the stage, so running again changes nothing:
	 *   analysis, reading since 900;  { analysis, analyzed } at 950     → analysis, analyzed since 900
	 *   analysis, analyzed since 900; { screening, inviting } at 1,000  → screening, inviting since 1,000
	 * `states` keeps the state under its stage, and forgets the stages after it, which a rewind undid:
	 *   { analysis: analyzed, screening: completed, assessment: assigned }; { screening, invited }
	 *     → { analysis: analyzed, screening: invited }
	 */
	async saveProgress(id: ApplicationId, standing: ApplicantStanding): Promise<void> {
		const parsed = ApplicantStandingSchema.parse(standing);

		/** The JSON paths of the stages after this one: screening → ["$.assessment", "$.technical"]. */
		const later = STAGES.slice(STAGES.indexOf(parsed.stage) + 1).map((stage) => `$.${stage}`);
		await db
			.updateTable("applications")
			.set((eb) => ({
				...parsed,
				since: eb
					.case()
					.when("stage", "=", parsed.stage)
					.then(eb.ref("since"))
					.else(Date.now())
					.end(),
				states: sql<string>`json_set(json_remove(${sql.join([sql.ref("states"), ...later])}), ${`$.${parsed.stage}`}, ${parsed.state})`,
			}))
			.where("id", "=", ApplicationIdSchema.parse(id))
			.execute();
	}

	/**
	 * Counts a report from the application to its job, and gives the report its version: later reports
	 * have higher ones, so the job can tell which is newest. A report also settles the move the job
	 * ordered, as the application has now said where that left it. Safe to run again, which only spends
	 * a version:
	 *   the first report → 1;  the next → 2, and any reserved move is cleared
	 */
	async recordPhaseReported(id: ApplicationId): Promise<number> {
		const row = await db
			.insertInto("applicationSync")
			.values({ applicationId: ApplicationIdSchema.parse(id), version: 1, advance: null })
			.onConflict((conflict) =>
				conflict.column("applicationId").doUpdateSet((eb) => ({
					version: eb("applicationSync.version", "+", 1),
					advance: null,
				})),
			)
			.returning("version")
			.executeTakeFirstOrThrow();
		return row.version;
	}

	/**
	 * Writes the moves the job is about to order, in one batch, before they are sent: a job restarted
	 * before an application has written anything still sees it as moved on, and does not give its seat
	 * away. Safe to run again:
	 *   [{ applicationId, from: analyzed, to: inviting }] → its row's advance is that move
	 */
	async reserveAdvances(advances: readonly ReservedAdvance[]): Promise<void> {
		if (advances.length === 0) return;
		const parsed = z.array(ReservedAdvanceSchema).parse(advances);
		await batch(
			parsed.map(({ applicationId, from, to }) => {
				const advance = JSON.stringify({ from, to });
				return db
					.insertInto("applicationSync")
					.values({ applicationId, version: 0, advance })
					.onConflict((conflict) => conflict.column("applicationId").doUpdateSet({ advance }));
			}),
		);
	}

	/** The candidate's application to the job; null while they have not applied. */
	async get(userId: UserId, jobId: JobId): Promise<Application | null> {
		const row = await db
			.selectFrom("applications")
			.selectAll()
			.where("userId", "=", userId)
			.where("jobId", "=", jobId)
			.executeTakeFirst();
		return row === undefined ? null : ApplicationSchema.parse(row);
	}

	/**
	 * Saves the candidate's application to the job, with the CV and the salary they ask for, and gives
	 * it. Whether the job is open and the CV theirs is for the caller to check. Applying again changes
	 * nothing and gives the first application. An invalid salary throws (see SalarySchema).
	 */
	async apply({
		userId,
		jobId,
		cvId,
		salary,
	}: {
		userId: UserId;
		jobId: JobId;
		cvId: CvId;
		salary: Salary;
	}): Promise<Application> {
		const { salaryMin, salaryMax } = SalarySchema.parse(salary);
		const job = JobIdSchema.parse(jobId);

		/**
		 * The unique index keeps one application per candidate and job. The update changes nothing, and
		 * makes applying again give the first row back, its progress as it stands.
		 */
		const now = Date.now();
		const row = await db
			.insertInto("applications")
			.values({
				id: newApplicationId(),
				jobId: job,
				userId,
				cvId: CvIdSchema.parse(cvId),
				salaryMin,
				salaryMax,
				stage: "analysis",
				state: "reading",
				since: now,
				states: ApplicationSchema.shape.states.encode({ analysis: "reading" }),
				createdAt: now,
			})
			.onConflict((conflict) => conflict.columns(["jobId", "userId"]).doUpdateSet({ jobId: job }))
			.returningAll()
			.executeTakeFirstOrThrow();
		return ApplicationSchema.parse(row);
	}
}

/**
 * The `states` column as the applicant's page reads it: every stage, null for one with no key, so
 * passed over or not reached:
 *   '{"analysis":"analyzed"}' → { analysis: "analyzed", screening: null, assessment: null, technical: null }
 */
function readStates(column: string): StageStates {
	const saved = ApplicationSchema.shape.states.parse(column);
	return StageStatesSchema.parse(
		Object.fromEntries(STAGES.map((stage) => [stage, saved[stage] ?? null])),
	);
}
