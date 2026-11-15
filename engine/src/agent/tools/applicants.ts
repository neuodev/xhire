/**
 * The agent's tools for a job's applicants, as the applicants' page and an application's page show
 * them. list-applicants reads them a page at a time, each with how far they got (their stage, their
 * state in it, and since when), counted per stage, narrowed by the page's filters and a search of
 * their names, in the page's sorts; get-applicant reads one in full. Then one application stage by
 * stage, as its page's tabs show it: get-applicant-overview (each stage's state, date, key facts
 * and summary, and every flag), get-applicant-analysis (what the CV, LinkedIn and GitHub showed),
 * get-applicant-interview (the screening or technical interview) and get-applicant-assessment (the
 * submission and what evaluating it found). Each reads the very models the page reads, and draws
 * its output with the same functions the MCP server's twins do (@xhire/db, schemas/review.ts), in
 * the session's language; names from D1's users. Read-only, as the dashboard is today: recruiters do not
 * yet act on applicants.
 */
import {
	type ApplicationId,
	ApplicationIdSchema,
	INTERVIEW_KINDS,
	type JobId,
	JobIdSchema,
	type Locale,
	type OrgId,
	STAGES,
	type Stage,
	type UserId,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import {
	APPLICANT_SORTS,
	APPLICANT_STATES,
	type Applicant,
	ApplicantFiltersSchema,
	type ApplicantPlace,
	describeAnalysis,
	describeAssessment,
	describeInterview,
	describeOverview,
	EXPERIENCE_RANGES,
	fullName,
	type Job,
	type ListedApplicant,
	locationLabel,
	NO_APPLICANT_FILTERS,
	readFindings,
	readOverview,
	reportOf,
	SALARY_RANGES,
	skillLabel,
	summariesOf,
	summaryOf,
	type ViewedApplicant,
} from "@xhire/db/schemas";
import { sum } from "remeda";
import { z } from "zod";

import { AfterInput } from "@/agent/tools/pages";
import { ToolError, tool } from "@/agent/tools/tool";

/** How many applicants a page of list-applicants holds; `total` says how many there are. */
const LIST_LIMIT = 20;

/** A person as the agent names them: their full name (null with none) and email. */
type Person = { name: string | null; email: string | null };

/** What the model is told of a deleted account. */
const NO_ONE: Person = { name: null, email: null };

/**
 * What list-applicants narrows the applicants to: the applicants' page's filters
 * (ApplicantFiltersSchema), each left out for no condition on that side. Within a filter any value
 * will do, across filters every one must hold:
 *   { stages: ["assessment"], statuses: ["done"] } → those whose assessment was evaluated
 *   {} → every applicant
 */
const FiltersInput = z
	.strictObject({
		stages: ApplicantFiltersSchema.shape.stages
			.default([])
			.describe("Only applicants at one of these stages."),
		statuses: ApplicantFiltersSchema.shape.statuses
			.default([])
			.describe(
				"Only applicants whose state stands so: todo (waiting on the candidate), in-progress (under way), done, or stopped (flagged, expired, uninvited or dormant).",
			),
		places: ApplicantFiltersSchema.shape.places
			.default([])
			.describe(
				"Only applicants living in one of these places, by their ids in the listing's places; a governorate keeps its districts.",
			),
		experience: ApplicantFiltersSchema.shape.experience
			.default([])
			.describe(
				`Only applicants whose years of experience are in one of these ranges (${EXPERIENCE_RANGES.join(", ")}); who gave none is in none.`,
			),
		salary: ApplicantFiltersSchema.shape.salary
			.default([])
			.describe(
				`Only applicants the lowest monthly salary they ask for, in EGP, puts in one of these ranges (${SALARY_RANGES.join(", ")}).`,
			),
	})
	.default(NO_APPLICANT_FILTERS)
	.describe("Narrows the applicants as the applicants' page's filters do; left out for all.");

/**
 * An applicant as the model reads them: who they are, where, how experienced, what they ask to
 * be paid (in EGP a month), and when they applied:
 *   { applicationId, name: "Galal Ahmed", email: "galal@example.com", location: "Maadi, Cairo",
 *     experienceYears: 5, salary: { min: 20000, max: 30000 }, appliedAt: "2026-11-29T09:00:00.000Z" }
 */
function applicantView({
	applicant,
	person,
	locale,
}: {
	applicant: Applicant;
	person: Person;
	locale: Locale;
}) {
	return {
		applicationId: applicant.id,
		name: person.name,
		email: person.email,
		location: locationLabel(applicant.location, locale),
		experienceYears: applicant.experienceYears,
		salary: { min: applicant.salaryMin, max: applicant.salaryMax },
		appliedAt: new Date(applicant.createdAt).toISOString(),
	};
}

/**
 * A listed applicant as the model reads them: applicantView, and how far they got, as the page
 * shows it, `since` the moment they reached the stage:
 *   { …, stage: "screening", state: "invited", since: "2026-11-29T09:00:00.000Z" }
 */
function listedView({
	applicant,
	person,
	locale,
}: {
	applicant: ListedApplicant;
	person: Person;
	locale: Locale;
}) {
	return {
		...applicantView({ applicant, person, locale }),
		stage: applicant.progress.stage,
		state: applicant.progress.state,
		since: new Date(applicant.progress.since).toISOString(),
	};
}

/**
 * A place the job's applicants live in, as the places filter takes it: its id, and its name in
 * the session's language:
 *   { id, name: { en: "Cairo", ar: "القاهرة" } }, "en" → { id, name: "Cairo" }
 */
function placeView(place: ApplicantPlace, locale: Locale) {
	return { id: place.id, name: locationLabel({ ...place, parent: null }, locale) };
}

/** The people behind these applicants, by user id; a deleted account is missing. */
async function peopleOf(applicants: readonly Applicant[]): Promise<Map<UserId, Person>> {
	const users = await models.users.byIds(applicants.map((applicant) => applicant.userId));
	return new Map(users.map((user) => [user.id, { name: fullName(user), email: user.email }]));
}

/** The person by their user id; NO_ONE for a deleted account. */
function personIn(people: Map<UserId, Person>, userId: UserId): Person {
	const person = people.get(userId);
	if (person === undefined) return NO_ONE;
	return person;
}

/**
 * Whose applications a listing reads, as the page's scope: the organisation's, to the job, those
 * the filters keep, and, with a search, only those of the people whose name or email holds it.
 */
function scopeOf({
	orgId,
	jobId,
	filters,
	query,
}: {
	orgId: OrgId;
	jobId: JobId;
	filters: z.output<typeof FiltersInput>;
	query?: string;
}) {
	const scope = { orgId, jobId, filters };
	if (query === undefined) return scope;
	return { ...scope, search: query };
}

/**
 * How many applicants a listing holds across its pages: those at its stage, else at every stage:
 *   { analysis: 3, screening: 2, assessment: 1, technical: 0 }, null → 3 + 2 + 1 + 0 = 6
 *   the same, "screening" → 2
 */
function totalOf(counts: Record<Stage, number>, stage: Stage | null): number {
	if (stage !== null) return counts[stage];
	return sum(STAGES.map((each) => counts[each]));
}

/** list-applicants: a page of a job's applicants, how far each got, and how many at each stage. */
export const listApplicants = tool({
	name: "list-applicants",
	description: `List the applicants to a job, a page of ${LIST_LIMIT} at most, as the applicants' page does: each with their name, email, location, years of experience, the monthly salary they ask for in EGP, when they applied, and how far they got: their stage (${STAGES.join(", ")}), their state in it (${APPLICANT_STATES.join(", ")}) and since when. With them: how many the listing holds in all (total), how many of those the filters and search keep are at each stage (counts), the places the job's applicants live in, to filter by, and the cursor of the next page, null after the last. Narrow by stage, by the page's filters, and by a search of names or emails. Sorted newest first, by most experience, or by lowest salary; read every page in the same sort.`,
	input: z.strictObject({
		jobId: JobIdSchema.describe("The job's id."),
		stage: z
			.enum(STAGES)
			.nullable()
			.default(null)
			.describe(
				"Only the applicants at this stage, as one column of the board; left out for every stage.",
			),
		filters: FiltersInput,
		query: z
			.string()
			.trim()
			.min(1)
			.optional()
			.describe("Only applicants whose name or email holds this text; left out for all."),
		sort: z.enum(APPLICANT_SORTS).default("newest"),
		after: AfterInput,
	}),
	async run({ session }, input) {
		const job = await models.jobs.readOrgJob(session.orgId, input.jobId);
		if (job === null) throw new ToolError("No such job in this organisation.");
		const scope = scopeOf({ orgId: session.orgId, ...input });

		/** The page, the counts by stage, and the places, read at once. */
		const [page, counts, places] = await Promise.all([
			models.applications.pageForJob({
				...scope,
				stage: input.stage,
				sort: input.sort,
				limit: LIST_LIMIT,
				after: input.after ?? null,
			}),
			models.applications.countByStage(scope),
			models.applications.placesForJob(session.orgId, input.jobId),
		]);
		const people = await peopleOf(page.items);
		const output = {
			total: totalOf(counts, input.stage),
			counts,
			places: places.map((place) => placeView(place, session.locale)),
			next: page.next,
			applicants: page.items.map((applicant) =>
				listedView({
					applicant,
					person: personIn(people, applicant.userId),
					locale: session.locale,
				}),
			),
		};
		return { output };
	},
});

/** get-applicant: one applicant to a job in full, their contacts, links and skills too. */
export const getApplicant = tool({
	name: "get-applicant",
	description:
		"Read one applicant to a job in full: who they are, where, their experience, the salary they ask for and when they applied, as list-applicants shows them, and their phone, GitHub, LinkedIn, portfolio and skills, strongest first. Their stage and state are in list-applicants.",
	input: z.strictObject({
		jobId: JobIdSchema.describe("The job's id."),
		applicationId: ApplicationIdSchema.describe("The application's id, from list-applicants."),
	}),
	async run({ session }, { jobId, applicationId }) {
		const applicant = await models.applications.viewForOrg({
			orgId: session.orgId,
			jobId,
			id: applicationId,
		});
		if (applicant === null) throw new ToolError("No such applicant to this job.");
		const people = await peopleOf([applicant]);
		const output = {
			...applicantView({
				applicant,
				person: personIn(people, applicant.userId),
				locale: session.locale,
			}),
			phone: applicant.phone,
			github: applicant.github,
			linkedin: applicant.linkedin,
			portfolio: applicant.portfolio,
			skills: applicant.skills.map((skill) => skillLabel(skill, session.locale)),
		};
		return { output };
	},
});

/** What each get-applicant-… tool reads: one application to one of the organisation's jobs. */
const ApplicationInput = z.strictObject({
	jobId: JobIdSchema.describe("The job's id."),
	applicationId: ApplicationIdSchema.describe("The application's id, from list-applicants."),
});

/** One application, as its tools are asked for it. */
type ApplicationRef = { jobId: JobId; applicationId: ApplicationId };

/**
 * The application, with how far it got and its state in each stage, and its job; refused for one
 * not to the organisation's job, as its page is, so every read after it may go by its id alone.
 */
async function readApplication(
	orgId: OrgId,
	ref: ApplicationRef,
): Promise<{ applicant: ViewedApplicant; job: Job }> {
	const [job, applicant] = await Promise.all([
		models.jobs.readOrgJob(orgId, ref.jobId),
		models.applications.viewForOrg({ orgId, jobId: ref.jobId, id: ref.applicationId }),
	]);
	if (job === null || applicant === null) throw new ToolError("No such applicant to this job.");
	return { applicant, job };
}

/** The title of the job's assessment, as the overview names it; null for a job without one. */
async function titleOf(orgId: OrgId, job: Job): Promise<string | null> {
	if (job.assessmentId === null) return null;
	const assessment = await models.assessments.readOrgAssessment(orgId, job.assessmentId);
	if (assessment === null) return null;
	return assessment.title;
}

/** get-applicant-overview: an application's stages, each stage's summary, and its flags. */
export const getApplicantOverview = tool({
	name: "get-applicant-overview",
	description: `Read an application's overview, as its page opens on it: how far the applicant got (their stage, their state in it, since when), then each stage (${STAGES.join(", ")}) with their state in it (null for one not reached), when it last moved, its key facts (seniority, flags, GitHub activity, the interview's length, questions done and notes, the assessment's title and checks met) and its summary (candidate analysis has one each for the CV, LinkedIn and GitHub), then every flag raised, with its details and where it was found. Summaries are in the session's language. For a stage in full, read get-applicant-analysis, get-applicant-interview or get-applicant-assessment.`,
	input: ApplicationInput,
	async run({ session }, input) {
		const { applicant, job } = await readApplication(session.orgId, input);
		const id = input.applicationId;

		/** What each stage left, read at once, as the page's overview reads it. */
		const [analyses, score, screening, technical, submission, evaluation, title, summaries] =
			await Promise.all([
				models.analyses.ofApplication(id),
				models.scores.get(id, "analysis"),
				models.interviews.readHeld({ applicationId: id, kind: "screening" }),
				models.interviews.readHeld({ applicationId: id, kind: "technical" }),
				models.assessments.submissions.readSubmission(id),
				models.assessments.evaluations.readEvaluation(id),
				titleOf(session.orgId, job),
				models.summaries.ofApplication(id),
			]);
		const overview = readOverview({
			analyses,
			score,
			screening,
			technical,
			submission,
			report: reportOf(evaluation),
			title,
		});
		const output = describeOverview({
			progress: applicant.progress,
			states: applicant.states,
			overview,
			summaries: summariesOf(summaries, session.locale),
		});
		return { output };
	},
});

/** get-applicant-analysis: what candidate analysis found of the CV, LinkedIn and GitHub. */
export const getApplicantAnalysis = tool({
	name: "get-applicant-analysis",
	description:
		"Read what candidate analysis found of an applicant, as its tab shows it: their state in it, then for each of their CV, LinkedIn and GitHub (null for one not analysed yet) why it was not read, if so, its summary in the session's language, and Clef's likeliest answer to each question about it, with its probability. LinkedIn adds its flags and each recommendation with who wrote it and how specific it is; GitHub adds its flags, how regularly they contribute, their work on others' repositories, and each repository read closely: their commits there, its counts and how it is built.",
	input: ApplicationInput,
	async run({ session }, input) {
		const { applicant } = await readApplication(session.orgId, input);
		const id = input.applicationId;
		const [analyses, score, summaries] = await Promise.all([
			models.analyses.ofApplication(id),
			models.scores.get(id, "analysis"),
			models.summaries.ofApplication(id),
		]);
		const findings = readFindings({ analyses, score, summaries, locale: session.locale });
		return { output: describeAnalysis({ states: applicant.states, findings }) };
	},
});

/** get-applicant-interview: the screening or technical interview, question by question. */
export const getApplicantInterview = tool({
	name: "get-applicant-interview",
	description:
		"Read an applicant's screening or technical interview, as its tab shows it: their state in the stage, then the interview (null before they were invited): when they were invited, until when, when it began and ended and why, the time talked, its summary in the session's language, each section's questions with where each stands, the interviewer's recap and which points the answer showed, and the interviewer's notes. A screening interview adds Clef's likeliest answer to each thing the call tests; a technical one adds its coding question and the solutions the interviewer saved, with their complexity and whether they work. Never the video.",
	input: ApplicationInput.extend({
		kind: z.enum(INTERVIEW_KINDS).describe("Which interview: screening or technical."),
	}),
	async run({ session }, input) {
		const { applicant } = await readApplication(session.orgId, input);
		const id = input.applicationId;
		const [held, summaries, question] = await Promise.all([
			models.interviews.readHeld({ applicationId: id, kind: input.kind }),
			models.summaries.ofApplication(id),
			models.questions.ofApplication(id),
		]);
		const summary = summaryOf(summaries, input.kind, session.locale);
		const output = describeInterview({
			state: applicant.states[input.kind],
			held: held === null ? null : { ...held, summary },
			question,
		});
		return { output };
	},
});

/** get-applicant-assessment: the submission, and what evaluating it found. */
export const getApplicantAssessment = tool({
	name: "get-applicant-assessment",
	description:
		"Read an applicant's assessment, as its tab shows it: their state in the stage, then the assessment (null before it is assigned, or for a job with none): its title, when it was assigned, opened and submitted, the repository submitted, its summary in the session's language, and what evaluating it found (null until then): each of the recruiter's checks with Clef's likeliest answer and how many were met, how it is built, the paths of files that look like committed secrets, and what our code counted of its files, commits, pull requests and issues.",
	input: ApplicationInput,
	async run({ session }, input) {
		const { applicant, job } = await readApplication(session.orgId, input);
		const output = describeAssessment({
			state: applicant.states.assessment,
			assessment: await readAssessment({
				orgId: session.orgId,
				job,
				applicationId: input.applicationId,
				locale: session.locale,
			}),
		});
		return { output };
	},
});

/**
 * What the application's assessment left, as its tab reads it, its summary in `locale`; null with
 * no submission, or no assessment on its job.
 */
async function readAssessment({
	orgId,
	job,
	applicationId,
	locale,
}: {
	orgId: OrgId;
	job: Job;
	applicationId: ApplicationId;
	locale: Locale;
}) {
	if (job.assessmentId === null) return null;
	const [submission, evaluation, assessment, summaries] = await Promise.all([
		models.assessments.submissions.readSubmission(applicationId),
		models.assessments.evaluations.readEvaluation(applicationId),
		models.assessments.readOrgAssessment(orgId, job.assessmentId),
		models.summaries.ofApplication(applicationId),
	]);
	if (submission === null || assessment === null) return null;
	return {
		submission,
		report: evaluation === null ? null : evaluation.report,
		title: assessment.title,
		summary: summaryOf(summaries, "assessment", locale),
	};
}
