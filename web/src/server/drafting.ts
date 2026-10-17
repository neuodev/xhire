import "server-only";

import { type OrgId, STAGE_PRICES, STAGES, toEgp } from "@xhire/common";
import {
	byStage,
	chosenLocation,
	EMPLOYMENT_TYPES,
	locationLabel,
	models,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/worker";
import { z } from "zod";

import { MAX_CAP } from "@/components/budgets/schema";

/**
 * The operations that draft a job, shared by our agent's tools (scope from its token) and a
 * recruiter's tools in Claude (scope from a jobId checked against their organization). Each
 * returns the draft as saved afterwards, so the model always works from what is stored.
 */

export type Scope = { orgId: OrgId; jobId: string };

/**
 * Tool inputs, without any scope: the agent's tools use them as they are, a recruiter's add
 * a jobId.
 */
export const UpdateInput = z.strictObject({
	role: z.string().min(1).nullable().optional().describe("The job title."),
	description: z
		.string()
		.min(1)
		.nullable()
		.optional()
		.describe("A short description of the job, in Markdown."),
	seniority: z.enum(SENIORITIES).nullable().optional(),
	employmentType: z.enum(EMPLOYMENT_TYPES).nullable().optional(),
	workplace: z.enum(WORKPLACES).nullable().optional(),
});

export const LocationInput = z.strictObject({
	place: z
		.string()
		.min(1)
		.describe('The place in the recruiter\'s words, in Arabic or English, e.g. "Nasr City".'),
	locationId: z
		.uuid()
		.optional()
		.describe("To pick one of the matches an earlier call returned: its id."),
});

export const SkillsInput = z.strictObject({
	skills: z
		.array(z.string().min(1))
		.describe('Every skill the job needs, in order, as the recruiter says them: "React", "Go".'),
});

/** A stage's cap as the tool takes it: a count of candidates, null to lift it, left out to keep it. */
const CapInput = z.number().int().min(0).max(MAX_CAP).nullable().optional();

export const BudgetInput = z.strictObject({
	"candidate-analysis": CapInput.describe(
		"The most applicants the job takes; once it has them, it stops taking applications.",
	),
	"screening-interview": CapInput.describe("The most candidates given the screening interview."),
	assessment: CapInput.describe("The most candidates given the assessment."),
	"technical-interview": CapInput.describe("The most candidates given the technical interview."),
});

/**
 * Each stage's price per candidate, as the budget tool tells the model:
 *   "candidate-analysis 8 EGP, screening-interview 60 EGP, assessment 12 EGP, …"
 */
const PRICES = STAGES.map((stage) => `${stage} ${toEgp(STAGE_PRICES[stage])} EGP`).join(", ");

/** Shared descriptions, so both callers' tools explain themselves the same way. */
export const DESCRIPTIONS = {
	get: "Read the job as it is saved now: its fields, location, skills and budget. Fields not yet decided are null, and so is a stage with no cap in the budget.",
	update:
		"Save one or more of the job's fields as soon as they are agreed. Send only the fields that changed; send null to clear one. Only drafts can change.",
	location:
		"Save where the job is based, as the recruiter said it: a governorate, a district or an address. Not needed for a remote job. When the name fits several places, nothing is saved and the matches come back: ask the recruiter which one, then call again with its id.",
	skills:
		"Replace the job's skills with this list, in order of importance. Each name is matched to our catalogue (React, Go, PostgreSQL, system design…); a skill it lacks is added as written.",
	budget: `Save the job's budget: the most candidates it takes through each stage, in candidate analysis, screening interview, assessment and technical interview order. Send only the stages that changed; send null to lift a stage's cap, so only the company's credit limits it. Each candidate a stage takes is charged at its price: ${PRICES}. Only drafts can change.`,
};

/** The job as saved now, with its budget's caps per stage (null where there is none). */
export async function readJob({ orgId, jobId }: Scope) {
	const [job, budget] = await Promise.all([
		models.jobs.details(orgId, jobId),
		models.budgets.get(orgId, jobId),
	]);
	if (job === null || budget === null) throw new Error("No such job.");
	return { ...job, budget: budget.caps };
}

/** Every write targets a draft; once a job is published it is frozen. */
function assertSaved(saved: unknown): void {
	if (saved === null || saved === false)
		throw new Error("This job is no longer a draft, so it cannot be changed.");
}

export async function updateJob(scope: Scope, patch: z.infer<typeof UpdateInput>) {
	assertSaved(await models.jobs.update(scope.orgId, scope.jobId, patch));
	return readJob(scope);
}

type Match = { id: string; en: string; ar: string };

/**
 * The place the agent means: the one picked from earlier matches; else the one our list or the
 * organization has by exactly that name; else, when the name partly matches places, those, for
 * the agent to ask which; else the name, added as the organization's own place.
 */
async function resolveLocation(
	orgId: OrgId,
	{ place, locationId }: z.infer<typeof LocationInput>,
): Promise<{ id: string } | { matches: Match[] }> {
	if (locationId !== undefined) {
		const picked = await models.locations.get(orgId, locationId);
		if (picked === null) throw new Error("No such location; search again by name.");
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

export async function setLocation(scope: Scope, input: z.infer<typeof LocationInput>) {
	const location = await resolveLocation(scope.orgId, input);
	if ("matches" in location) return { saved: false, matches: location.matches };
	assertSaved(await models.jobs.update(scope.orgId, scope.jobId, { locationId: location.id }));
	return readJob(scope);
}

/**
 * The skill a name means: the one our catalogue or the organization has by exactly that name
 * (or one of its aliases); else the name, added as the organization's own skill.
 */
export async function resolveSkill(orgId: OrgId, name: string): Promise<string> {
	const found = await models.skills.find(orgId, name);
	if (found !== null) return found.id;
	return (await models.skills.add(orgId, name)).id;
}

/**
 * Saves the stages of the budget the input names, keeping the others as they are:
 *   saved { assessment: 15 }, input { "candidate-analysis": 100 }
 *   → { "candidate-analysis": 100, assessment: 15 }
 */
export async function setBudget(scope: Scope, input: z.infer<typeof BudgetInput>) {
	const job = await models.jobs.get(scope.orgId, scope.jobId);
	assertSaved(job?.status === "draft");
	const current = await models.budgets.get(scope.orgId, scope.jobId);
	if (current === null) throw new Error("No such job.");
	const caps = byStage((stage) => capFor(input[stage], current.caps[stage]));
	await models.budgets.set({ orgId: scope.orgId, jobId: scope.jobId, caps });
	return readJob(scope);
}

/** A stage's cap after the tool: the one sent (null lifting it), or the saved one when left out. */
function capFor(sent: number | null | undefined, saved: number | null): number | null {
	if (sent === undefined) return saved;
	return sent;
}

export async function setSkills(scope: Scope, { skills }: z.infer<typeof SkillsInput>) {
	const skillIds = await Promise.all(skills.map((name) => resolveSkill(scope.orgId, name)));
	assertSaved(await models.jobs.setSkills(scope.orgId, scope.jobId, skillIds));
	return readJob(scope);
}
