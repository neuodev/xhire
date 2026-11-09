import {
	type AssessmentId,
	asJobId,
	type JobId,
	JobIdSchema,
	type LocationId,
	LocationIdSchema,
	MAX_CAP,
	mergeCaps,
	type OrgId,
	type QuestionId,
	route,
	type SkillId,
	stagePriceList,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import {
	type AssessmentSummary,
	chosenLocation,
	EMPLOYMENT_TYPES,
	type Job,
	type JobSnapshot,
	locationLabel,
	type Missing,
	type QuestionSummary,
	SENIORITIES,
	skillLabel,
	toJobSnapshot,
	WORKPLACES,
} from "@xhire/db/schemas";
import { z } from "zod";

import { changesOf, editedTexts, editsInput, type TextField } from "@/agent/tools/edits";
import { AFTER } from "@/agent/tools/pages";
import { done, type OK, type Reply, ToolError, tool } from "@/agent/tools/tool";
import { config } from "@/config";

/**
 * The agent's tools for the organisation's jobs: listing them, creating a draft, reading one,
 * changing a draft's fields, location, skills and budget, publishing and closing. The same the
 * recruiter does in the dashboard, within their organisation only. Most writes return the job as
 * saved afterwards, so the model works from what is stored; update-job returns only what changed
 * in its text, which it may edit rather than rewrite (edits.ts).
 */

/** A job's id, as the model sends it. */
export const JobIdInput = JobIdSchema.describe(
	"The job's id, from list-jobs, create-job, or the job the recruiter is looking at.",
);

/** What a write that changed nothing tells the model: the job is published, or not there. */
export const NOT_A_DRAFT = "This job is no longer a draft, so its details cannot be changed.";

/** What the model is told of a job it cannot reach. */
export const NO_SUCH_JOB = "No such job in this organisation.";

/** How many jobs a page of list-jobs holds. */
const LIST_LIMIT = 20;

/** The public link candidates apply through, once the job has been published; null before. */
function linkOf(job: Job): string | null {
	if (job.status === "draft") return null;
	return route("posting", { code: job.code }, { origin: config.app().url });
}

/**
 * The organisation's job as saved now, as the model and a job block read it (JobSnapshot): its
 * place and skills in both languages; null when the organisation has no such job.
 */
export async function jobSnapshot(orgId: OrgId, jobId: JobId): Promise<JobSnapshot | null> {
	const [job, budget] = await Promise.all([
		models.jobs.readOrgJobDetails(orgId, jobId),
		models.budgets.readOrgJobBudget(orgId, jobId),
	]);
	if (job === null || budget === null) return null;
	return toJobSnapshot({ job, capByStage: budget.capByStage, link: linkOf(job) });
}

/** The job as saved now, as the model reads it; a ToolError when the organisation has none. */
async function readJob(orgId: OrgId, jobId: JobId): Promise<JobSnapshot> {
	const snapshot = await jobSnapshot(orgId, jobId);
	if (snapshot === null) throw new ToolError(NO_SUCH_JOB);
	return snapshot;
}

/** An assessment as the model reads it in a list: what it tests, its level and time, and whose. */
export function assessmentView(assessment: AssessmentSummary) {
	return {
		id: assessment.id,
		title: assessment.title,
		focus: assessment.focus,
		category: assessment.category,
		difficulty: assessment.difficulty,
		durationMinutes: assessment.durationMinutes,
		/** A custom one, the company's own, rather than one of our curated ones. */
		company: assessment.kind === "custom",
	};
}

/**
 * The job as saved now, with its assessment whole (the brief candidates read and the checks we
 * grade them against) and its question whole (the statement candidates solve, never its
 * solution); each null while it has none.
 */
export async function readJobWhole(orgId: OrgId, jobId: JobId) {
	const [job, saved] = await Promise.all([
		readJob(orgId, jobId),
		models.jobs.readOrgJob(orgId, jobId),
	]);
	if (saved === null) throw new ToolError(NO_SUCH_JOB);
	const [assessment, question] = await Promise.all([
		assessmentOf(orgId, saved.assessmentId),
		questionOf(orgId, saved.questionId),
	]);
	return { job, assessment, question };
}

/** A question as the model reads it in a list: its title, level and topics, and whose. */
export function questionView(question: QuestionSummary) {
	return {
		id: question.id,
		title: question.title,
		difficulty: question.difficulty,
		topics: question.tags,
		/** The company's own copy, rather than one of ours. */
		company: question.orgId !== null,
	};
}

/** The question a job uses, whole but for its solution, as the model reads it; null for none. */
export async function questionOf(orgId: OrgId, questionId: QuestionId | null) {
	if (questionId === null) return null;
	const question = await models.questions.get(orgId, questionId);
	if (question === null) return null;
	return { ...questionView(question), statement: question.statement };
}

/** The assessment a job uses, whole, as the model reads it; null for none. */
async function assessmentOf(orgId: OrgId, assessmentId: AssessmentId | null) {
	if (assessmentId === null) return null;
	const assessment = await models.assessments.readOrgAssessment(orgId, assessmentId);
	if (assessment === null) return null;
	const { instructions, rubric } = assessment;
	return { ...assessmentView(assessment), instructions, rubric };
}

/** A place a name partly matches, for the recruiter to pick from by its id. */
type Match = { id: LocationId; en: string; ar: string };

/**
 * The place the model means: the one picked from earlier matches; else the one our list or the
 * organisation has by exactly that name; else, when the name partly matches places, those, for
 * the model to ask which; else the name, added as the organisation's own place.
 */
async function resolveLocation(
	orgId: OrgId,
	{ place, locationId }: { place: string; locationId?: LocationId },
): Promise<{ id: LocationId } | { matches: Match[] }> {
	if (locationId !== undefined) {
		const picked = await models.locations.get(orgId, locationId);
		if (picked === null) throw new ToolError("No such location; search again by name.");
		return picked;
	}
	const exact = await models.locations.find(orgId, place);
	if (exact !== null) return exact;
	const candidates = await models.locations.search(orgId, place);
	if (candidates.length > 0)
		return {
			matches: candidates.map((location) => ({
				id: location.id,
				en: locationLabel(chosenLocation(location), "en"),
				ar: locationLabel(chosenLocation(location), "ar"),
			})),
		};
	return models.locations.add(orgId, place);
}

/**
 * The skill a name means: the one our catalogue or the organisation has by exactly that name (or
 * one of its aliases); else the name, added as the organisation's own skill.
 */
async function resolveSkill(orgId: OrgId, name: string): Promise<SkillId> {
	const found = await models.skills.find(orgId, name);
	if (found !== null) return found.id;
	return (await models.skills.add(orgId, name)).id;
}

/** A stage's cap as set-budget takes it: a count, null to lift it, left out to keep it. */
const CapInput = z.number().int().min(0).max(MAX_CAP).nullable().optional();

/**
 * A write's reply: OK for the model, and for the page the job as the write left it, with
 * anything more it draws of the call (what changed in its text).
 */
export async function savedJob(orgId: OrgId, jobId: JobId, more: object = {}) {
	return done({ job: await readJob(orgId, jobId), ...more });
}

/**
 * list-jobs: a page of the organisation's jobs, newest first. Its cursor is the job the next page
 * starts at, as models.jobs.list pages them.
 */
export const listJobs = tool({
	name: "list-jobs",
	description: `List the organisation's jobs, newest first, a page of ${LIST_LIMIT} at most: each with its id, status (draft, open or closed), role and skills; and the cursor of the next page, null after the last.`,
	input: z.strictObject({ after: JobIdSchema.optional().describe(AFTER) }),
	async run({ session }, { after }) {
		const page = await models.jobs.list({
			orgId: session.orgId,
			from: after ?? null,
			limit: LIST_LIMIT,
		});
		const jobs = page.jobs.map((job) => ({
			id: job.id,
			status: job.status,
			role: job.role,
			seniority: job.seniority,
			skills: job.skills.map((skill) => skillLabel(skill, session.locale)),
			link: linkOf(job),
			createdAt: new Date(job.createdAt).toISOString(),
		}));
		return { output: { jobs, next: page.next } };
	},
});

/** create-job: a new, empty draft; the model is told only its id. */
export const createJob = tool({
	name: "create-job",
	description:
		"Create a new, empty job draft, and return its id. Fill it in with update-job, set-location, set-skills and set-budget.",
	input: z.strictObject({}),
	async run({ session, id }) {
		const jobId = asJobId(id);
		await models.jobs.ensure(session.orgId, session.userId, jobId);
		return { output: { jobId }, display: { job: await readJob(session.orgId, jobId) } };
	},
});

/** get-job: a job, its assessment and its question, as saved now. */
export const getJob = tool({
	name: "get-job",
	description:
		"Read a job as it is saved now: its status, fields, location, skills, budget and public link; its assessment whole, and the coding question of its technical interview whole, each null while it has none. Fields not yet decided are null, and so is a stage with no cap in the budget.",
	input: z.strictObject({ jobId: JobIdInput }),
	run: async ({ session }, { jobId }) => ({ output: await readJobWhole(session.orgId, jobId) }),
});

/** A job's text fields, which update-job takes whole or as edits. */
const JOB_TEXTS = ["role", "description"] as const;

/** A job's text field, as the model is told of it and as an edit leaves it. */
const JOB_TEXT_FIELDS: Record<(typeof JOB_TEXTS)[number], TextField> = {
	role: { name: "job title", schema: z.string().trim().min(1) },
	description: { name: "description", schema: z.string().trim().min(1) },
};

/**
 * update-job: a draft's fields, its title and description sent whole or as edits. The page shows
 * what changed in its text (display); the model knows what it sent, and get-job reads the job
 * whole when it needs it.
 */
export const updateJob = tool({
	name: "update-job",
	description:
		"Save one or more of a draft's fields as soon as they are agreed. Send only the fields that changed; send null to clear one. Change the title or description already saved with edits, each replacing text copied exactly from it; send it whole only to write it for the first time or rewrite it. Only drafts can change.",
	input: z.strictObject({
		jobId: JobIdInput,
		role: z.string().min(1).nullable().optional().describe("The job title, whole."),
		description: z
			.string()
			.min(1)
			.nullable()
			.optional()
			.describe("A short description of the job, in Markdown, whole."),
		edits: editsInput(JOB_TEXTS),
		seniority: z.enum(SENIORITIES).nullable().optional(),
		employmentType: z.enum(EMPLOYMENT_TYPES).nullable().optional(),
		workplace: z.enum(WORKPLACES).nullable().optional(),
	}),
	async run({ session }, { jobId, role, description, edits, ...patch }) {
		const before = await models.jobs.readOrgJob(session.orgId, jobId);
		if (before === null || before.status !== "draft") throw new ToolError(NOT_A_DRAFT);
		const texts = editedTexts({
			fields: JOB_TEXT_FIELDS,
			before,
			whole: { role, description },
			edits,
		});
		const saved = await models.jobs.update(session.orgId, jobId, { ...patch, ...texts });
		if (saved === null) throw new ToolError(NOT_A_DRAFT);
		return savedJob(session.orgId, jobId, { changes: changesOf(JOB_TEXTS, before, saved) });
	},
});

/** What set-location tells the model: that it saved the place, or the places the name fits. */
type Located = typeof OK | { saved: false; matches: Match[] };

/** set-location: where a draft is based, matched to our places. */
export const setLocation = tool({
	name: "set-location",
	description:
		"Save where a draft is based, as the recruiter said it: a governorate, a district or an address. Not needed for a remote job. When the name fits several places, nothing is saved and the matches come back: ask the recruiter which one, then call again with its id.",
	input: z.strictObject({
		jobId: JobIdInput,
		place: z
			.string()
			.min(1)
			.describe('The place in the recruiter\'s words, in Arabic or English, e.g. "Nasr City".'),
		locationId: LocationIdSchema.optional().describe(
			"To pick one of the matches an earlier call returned: its id.",
		),
	}),
	async run({ session }, { jobId, ...input }): Promise<Reply<Located>> {
		const location = await resolveLocation(session.orgId, input);
		if ("matches" in location) return { output: { saved: false, matches: location.matches } };
		if ((await models.jobs.update(session.orgId, jobId, { locationId: location.id })) === null)
			throw new ToolError(NOT_A_DRAFT);
		return savedJob(session.orgId, jobId);
	},
});

/** set-skills: a draft's skills, matched to our catalogue. */
export const setSkills = tool({
	name: "set-skills",
	description:
		"Replace a draft's skills with this list, in order of importance. Each name is matched to our catalogue (React, Go, PostgreSQL, system design…); a skill it lacks is added as written.",
	input: z.strictObject({
		jobId: JobIdInput,
		skills: z
			.array(z.string().min(1))
			.describe('Every skill the job needs, in order, as the recruiter says them: "React", "Go".'),
	}),
	async run({ session }, { jobId, skills }) {
		const skillIds = await Promise.all(skills.map((name) => resolveSkill(session.orgId, name)));
		if (!(await models.jobs.setSkills(session.orgId, jobId, skillIds)))
			throw new ToolError(NOT_A_DRAFT);
		return savedJob(session.orgId, jobId);
	},
});

/** set-budget: the most candidates a draft takes through each stage, once the recruiter approves. */
export const setBudget = tool({
	name: "set-budget",
	description: `Save a draft's budget: the most candidates it takes through each stage, in candidate analysis, screening interview, assessment and technical interview order. Send only the stages that changed; send null to lift a stage's cap, so only the company's credit limits it. Each candidate a stage takes is charged at its price: ${stagePriceList()}. The recruiter approves the call before it runs. Only drafts can change.`,
	input: z.strictObject({
		jobId: JobIdInput,
		analysis: CapInput.describe(
			"The most applicants the job takes; once it has them, it stops taking applications.",
		),
		screening: CapInput.describe("The most candidates given the screening interview."),
		assessment: CapInput.describe("The most candidates given the assessment."),
		technical: CapInput.describe("The most candidates given the technical interview."),
	}),
	async run({ session }, { jobId, ...caps }) {
		const [job, current] = await Promise.all([
			models.jobs.readOrgJob(session.orgId, jobId),
			models.budgets.readOrgJobBudget(session.orgId, jobId),
		]);
		if (job === null || current === null) throw new ToolError(NO_SUCH_JOB);
		if (job.status !== "draft") throw new ToolError(NOT_A_DRAFT);
		await models.budgets.replaceCaps({
			orgId: session.orgId,
			jobId,
			capByStage: mergeCaps(current.capByStage, caps),
		});
		return savedJob(session.orgId, jobId);
	},
});

/**
 * What publish-job tells the model: the link candidates apply through, to share, or what the
 * draft still lacks.
 */
type Published =
	| { published: true; link: string | null }
	| { published: false; missing: Missing[] };

/** publish-job: opens a complete draft to candidates, once the recruiter approves. */
export const publishJob = tool({
	name: "publish-job",
	description:
		"Publish a complete draft: it opens to candidates, its public link goes live and comes back, and each stage charges the company's credit per candidate. When the draft lacks a field, its skills, an assessment or a check to grade, nothing is published and what it lacks comes back. The recruiter approves the call before it runs.",
	input: z.strictObject({ jobId: JobIdInput }),
	async run({ session }, { jobId }): Promise<Reply<Published>> {
		const result = await models.jobs.publish(session.orgId, jobId);
		if (result !== null && !result.published)
			return { output: { published: false, missing: result.missing } };
		// Null: not a draft. Published already, by an earlier attempt of this call, counts.
		const job = await readJob(session.orgId, jobId);
		if (job.status !== "open") throw new ToolError("Only a draft can be published.");
		return { output: { published: true, link: job.link }, display: { job } };
	},
});

/** close-job: stops an open job taking applications, for good, once the recruiter approves. */
export const closeJob = tool({
	name: "close-job",
	description:
		"Close an open job: it stops taking applications, for good; it cannot be reopened. Its applicants stay. The recruiter approves the call before it runs.",
	input: z.strictObject({ jobId: JobIdInput }),
	async run({ session }, { jobId }) {
		await models.jobs.close(session.orgId, jobId);
		// Closed already, by an earlier attempt of this call, counts.
		const job = await readJob(session.orgId, jobId);
		if (job.status !== "closed") throw new ToolError("Only an open job can be closed.");
		return done({ job });
	},
});
