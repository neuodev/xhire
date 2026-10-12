import "server-only";

import type { OrgId } from "@xhire/common";
import {
	chosenLocation,
	EMPLOYMENT_TYPES,
	locationLabel,
	models,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/worker";
import { z } from "zod";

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

/** Shared descriptions, so both callers' tools explain themselves the same way. */
export const DESCRIPTIONS = {
	get: "Read the job as it is saved now: its fields, location and skills. Fields not yet decided are null.",
	update:
		"Save one or more of the job's fields as soon as they are agreed. Send only the fields that changed; send null to clear one. Only drafts can change.",
	location:
		"Save where the job is based, as the recruiter said it: a governorate, a district or an address. Not needed for a remote job. When the name fits several places, nothing is saved and the matches come back: ask the recruiter which one, then call again with its id.",
	skills:
		"Replace the job's skills with this list, in order of importance. Each name is matched to our catalogue (React, Go, PostgreSQL, system design…); a skill it lacks is added as written.",
} as const;

export async function readJob({ orgId, jobId }: Scope) {
	const job = await models.jobs.details(orgId, jobId);
	if (job === null) throw new Error("No such job.");
	return job;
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

export async function setSkills(scope: Scope, { skills }: z.infer<typeof SkillsInput>) {
	const skillIds = await Promise.all(skills.map((name) => resolveSkill(scope.orgId, name)));
	assertSaved(await models.jobs.setSkills(scope.orgId, scope.jobId, skillIds));
	return readJob(scope);
}
