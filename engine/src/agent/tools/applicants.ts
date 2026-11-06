import {
	ApplicationIdSchema,
	JobIdSchema,
	type Locale,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { APPLICANT_SORTS, type Applicant, locationLabel, skillLabel } from "@xhire/db/schemas";
import { z } from "zod";

import { AfterInput } from "@/agent/tools/pages";
import { ToolError, tool } from "@/agent/tools/tool";
import { type Person, readPeople } from "@/clients/clerk";

/**
 * The agent's tools for a job's applicants: the list, a page at a time, sorted as the applicants'
 * page sorts it, and one applicant's details. Read-only, as the dashboard is today: recruiters do
 * not yet act on applicants.
 */

/** How many applicants a page of list-applicants holds; the total says how many there are. */
const LIST_LIMIT = 20;

/** What the model is told of a person Clerk no longer has. */
const NO_ONE = { name: null, email: null };

/**
 * An applicant as the model reads it: who they are, where, how experienced, what they ask to
 * be paid (in EGP a month), and when they applied.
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

/** The people behind these applicants, by user id. */
async function peopleOf(applicants: readonly Applicant[]): Promise<Map<UserId, Person>> {
	return readPeople(applicants.map((applicant) => UserIdSchema.parse(applicant.userId)));
}

/** The person by their user id; NO_ONE once Clerk has deleted them. */
function personIn(people: Map<UserId, Person>, userId: UserId): Person {
	const person = people.get(userId);
	if (person === undefined) return NO_ONE;
	return person;
}

export const listApplicants = tool({
	name: "list-applicants",
	description: `List the applicants to a job, a page of ${LIST_LIMIT} at most, with how many there are in all: each with their name, email, location, years of experience, the monthly salary they ask for in EGP, and when they applied; and the cursor of the next page, null after the last. Sorted newest first, by most experience, or by lowest salary; read every page in the same sort.`,
	input: z.strictObject({
		jobId: JobIdSchema.describe("The job's id."),
		sort: z.enum(APPLICANT_SORTS).default("newest"),
		after: AfterInput,
	}),
	async run({ session }, { jobId, sort, after }) {
		const { orgId } = session;
		const job = await models.jobs.readOrgJob(orgId, jobId);
		if (job === null) throw new ToolError("No such job in this organisation.");
		const [page, total] = await Promise.all([
			models.applications.pageForJob({
				orgId,
				jobId,
				stage: null,
				sort,
				limit: LIST_LIMIT,
				after: after ?? null,
			}),
			models.applications.countForJob(orgId, jobId),
		]);
		const people = await peopleOf(page.items);
		const output = {
			total,
			next: page.next,
			applicants: page.items.map((applicant) =>
				applicantView({
					applicant,
					person: personIn(people, applicant.userId),
					locale: session.locale,
				}),
			),
		};
		return { output };
	},
});

export const getApplicant = tool({
	name: "get-applicant",
	description:
		"Read one applicant to a job in full: what list-applicants shows, and their phone, GitHub, LinkedIn, portfolio and skills, strongest first.",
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
