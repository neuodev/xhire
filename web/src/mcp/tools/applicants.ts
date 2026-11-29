/**
 * What a recruiter can do with a job's applicants from Claude, ChatGPT or any MCP client, as the
 * applicants' page shows them, and as our own agent's list-applicants and get-applicant do
 * (engine/src/agent/tools/applicants.ts), with the same inputs and outputs. list-applicants reads
 * them a page at a time, each with how far they got (their stage, their state in it, and since
 * when), counted per stage, narrowed by the page's filters and a search of their names, in the
 * page's sorts; get-applicant reads one in full. Both read the very models the page reads
 * (models.applications) and Clerk for names (server/people.ts), inside the recruiter's own
 * organization. Read-only, as the dashboard is today.
 *
 * An MCP client tells us no language, so places and skills read in English (MCP_LOCALE), which
 * the client's model translates as it talks.
 */
import "server-only";

import {
	ApplicationIdSchema,
	type JobId,
	JobIdSchema,
	type OrgId,
	STAGES,
	type Stage,
	type UserId,
} from "@xhire/common";
import {
	APPLICANT_SORTS,
	APPLICANT_STATES,
	type Applicant,
	ApplicantFiltersSchema,
	type ApplicantPlace,
	CursorSchema,
	EXPERIENCE_RANGES,
	type ListedApplicant,
	locationLabel,
	models,
	NO_APPLICANT_FILTERS,
	SALARY_RANGES,
	skillLabel,
} from "@xhire/db/worker";
import { sum } from "remeda";
import { z } from "zod";

import { OrganizationInput, resolveOrganization } from "@/mcp/organizations";
import { defineTool, type Tool } from "@/mcp/tool";
import { readPeople, searchPeople } from "@/server/people";

/** How many applicants a page of list-applicants holds; `total` says how many there are. */
const LIST_LIMIT = 20;

/** The language places and skills read in, as an MCP client tells us none. */
const MCP_LOCALE = "en";

/** A person as the model reads them; both null for an account Clerk no longer has. */
type Person = { name: string | null; email: string | null };

/** What the model is told of a person Clerk no longer has. */
const NO_ONE: Person = { name: null, email: null };

/** The people a page's applicants are, by user id; a deleted account is missing. */
type People = Awaited<ReturnType<typeof readPeople>>;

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

/** list-applicants' input: the agent's, and the organization for a recruiter in several. */
const ListInput = z.strictObject({
	jobId: JobIdSchema.describe("The job's id."),
	organizationId: OrganizationInput,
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
	after: CursorSchema.optional().describe(
		"The next cursor of the page before, to read the page after it; left out for the first page.",
	),
});

/** get-applicant's input: the job, the application, and the organization for one in several. */
const GetInput = z.strictObject({
	jobId: JobIdSchema.describe("The job's id."),
	applicationId: ApplicationIdSchema.describe("The application's id, from list-applicants."),
	organizationId: OrganizationInput,
});

/**
 * An applicant as the model reads them: who they are, where, how experienced, what they ask to
 * be paid (in EGP a month), and when they applied:
 *   { applicationId, name: "Galal Ahmed", email: "galal@example.com", location: "Maadi, Cairo",
 *     experienceYears: 5, salary: { min: 20000, max: 30000 }, appliedAt: "2026-11-29T09:00:00.000Z" }
 */
function applicantView(applicant: Applicant, person: Person) {
	return {
		applicationId: applicant.id,
		name: person.name,
		email: person.email,
		location: locationLabel(applicant.location, MCP_LOCALE),
		experienceYears: applicant.experienceYears,
		salary: { min: applicant.salaryMin, max: applicant.salaryMax },
		appliedAt: new Date(applicant.createdAt).toISOString(),
	};
}

/**
 * A listed applicant as the model reads them: applicantView, and how far they got, as the page
 * shows it, `since` null while they wait for an interview's invitation:
 *   { …, stage: "screening", state: "invited", since: "2026-11-29T09:00:00.000Z" }
 */
function listedView(applicant: ListedApplicant, person: Person) {
	const since = applicant.progress.since;
	return {
		...applicantView(applicant, person),
		stage: applicant.progress.stage,
		state: applicant.progress.state,
		since: since === null ? null : new Date(since).toISOString(),
	};
}

/**
 * A place the job's applicants live in, as the places filter takes it: its id and its name:
 *   { id, name: { en: "Cairo", ar: "القاهرة" } } → { id, name: "Cairo" }
 */
function placeView(place: ApplicantPlace) {
	return { id: place.id, name: locationLabel({ ...place, parent: null }, MCP_LOCALE) };
}

/** The person by their user id, their name and email only; NO_ONE once Clerk has deleted them. */
function personIn(people: People, userId: UserId): Person {
	const person = people.get(userId);
	if (person === undefined) return NO_ONE;
	return { name: person.name, email: person.email };
}

/**
 * Whose applications a listing reads, as the page's scope: the organization's, to the job, those
 * the filters keep, and, with a search, only those of the people whose name or email holds it.
 */
async function scopeOf({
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
	return { ...scope, people: await searchPeople(query) };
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

/**
 * A page of the job's applicants in the organization, how far each got, how many at each stage,
 * and where they live; refused for a job not in it.
 */
async function listApplicants(orgId: OrgId, input: z.output<typeof ListInput>) {
	const job = await models.jobs.readOrgJob(orgId, input.jobId);
	if (job === null) throw new Error("No such job in this organization.");
	const scope = await scopeOf({ orgId, ...input });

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
		models.applications.placesForJob(orgId, input.jobId),
	]);
	const people = await readPeople(page.items.map((applicant) => applicant.userId));
	return {
		total: totalOf(counts, input.stage),
		counts,
		places: places.map(placeView),
		next: page.next,
		applicants: page.items.map((applicant) =>
			listedView(applicant, personIn(people, applicant.userId)),
		),
	};
}

/** One applicant to the organization's job in full; refused for one not to it. */
async function getApplicant(orgId: OrgId, input: z.output<typeof GetInput>) {
	const applicant = await models.applications.viewForOrg({
		orgId,
		jobId: input.jobId,
		id: input.applicationId,
	});
	if (applicant === null) throw new Error("No such applicant to this job.");
	const people = await readPeople([applicant.userId]);
	return {
		...applicantView(applicant, personIn(people, applicant.userId)),
		phone: applicant.phone,
		github: applicant.github,
		linkedin: applicant.linkedin,
		portfolio: applicant.portfolio,
		skills: applicant.skills.map((skill) => skillLabel(skill, MCP_LOCALE)),
	};
}

/** The recruiter's tools for their jobs' applicants, acting as `userId`. */
export function applicantTools(userId: UserId): Tool[] {
	return [
		defineTool({
			name: "list-applicants",
			description: `List the applicants to a job, a page of ${LIST_LIMIT} at most, as the applicants' page does: each with their name, email, location, years of experience, the monthly salary they ask for in EGP, when they applied, and how far they got: their stage (${STAGES.join(", ")}), their state in it (${APPLICANT_STATES.join(", ")}) and since when (null while waiting for an invitation). With them: how many the listing holds in all (total), how many of those the filters and search keep are at each stage (counts), the places the job's applicants live in, to filter by, and the cursor of the next page, null after the last. Narrow by stage, by the page's filters, and by a search of names or emails. Sorted newest first, by most experience, or by lowest salary; read every page in the same sort.`,
			input: ListInput,
			readOnly: true,
			run: async (input) =>
				listApplicants(await resolveOrganization(userId, input.organizationId), input),
		}),
		defineTool({
			name: "get-applicant",
			description:
				"Read one applicant to a job in full: who they are, where, their experience, the salary they ask for and when they applied, as list-applicants shows them, and their phone, GitHub, LinkedIn, portfolio and skills, strongest first. Their stage and state are in list-applicants.",
			input: GetInput,
			readOnly: true,
			run: async (input) =>
				getApplicant(await resolveOrganization(userId, input.organizationId), input),
		}),
	];
}
