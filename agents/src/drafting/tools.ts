import { llm } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import { MAX_CAP, mergeCaps, type OrgId, REFRESH_TOPIC, stagePriceList } from "@xhire/common";
import {
	chosenLocation,
	EMPLOYMENT_TYPES,
	locationLabel,
	SENIORITIES,
	WORKPLACES,
} from "@xhire/db/node";
import { z } from "zod";

import { models } from "@/database";

/**
 * The drafting agent's tools, straight on D1 (@xhire/db): it writes a job with a recruiter, saving
 * each part as it is agreed. The job and its organization come from the agent's dispatch, never
 * from the arguments, so the model cannot reach any other job. Each write returns the draft as
 * saved afterwards, so the model always works from what is stored, and tells the recruiter's page
 * to reload it (REFRESH_TOPIC). Publishing is left to the recruiter, in the dashboard.
 *
 * The same operations back a recruiter's tools in Claude (web/src/server/drafting.ts); they are
 * copied here for now, the parts with no database in @xhire/common (stages.ts).
 */

/** The job being drafted, and the room the recruiter's page is in. */
export type DraftScope = { orgId: OrgId; jobId: string; room: Room };

const UpdateInput = z.strictObject({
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

const LocationInput = z.strictObject({
	place: z
		.string()
		.min(1)
		.describe('The place in the recruiter\'s words, in Arabic or English, e.g. "Nasr City".'),
	locationId: z
		.uuid()
		.optional()
		.describe("To pick one of the matches an earlier call returned: its id."),
});

const SkillsInput = z.strictObject({
	skills: z
		.array(z.string().min(1))
		.describe('Every skill the job needs, in order, as the recruiter says them: "React", "Go".'),
});

/** A stage's cap as the tool takes it: a count of candidates, null to lift it, left out to keep it. */
const CapInput = z.number().int().min(0).max(MAX_CAP).nullable().optional();

const BudgetInput = z.strictObject({
	"candidate-analysis": CapInput.describe(
		"The most applicants the job takes; once it has them, it stops taking applications.",
	),
	"screening-interview": CapInput.describe("The most candidates given the screening interview."),
	assessment: CapInput.describe("The most candidates given the assessment."),
	"technical-interview": CapInput.describe("The most candidates given the technical interview."),
});

/** What a write that changed nothing tells the model: the job is published, or not there. */
const NOT_A_DRAFT = "This job is no longer a draft, so it cannot be changed.";

/** The job as saved now, with its budget's caps per stage (null where there is none). */
export async function readDraft({ orgId, jobId }: { orgId: OrgId; jobId: string }) {
	const [job, budget] = await Promise.all([
		models.jobs.details(orgId, jobId),
		models.budgets.get(orgId, jobId),
	]);
	if (job === null || budget === null) throw new llm.ToolError("No such job.");
	return { ...job, budget: budget.caps };
}

/** Tells the recruiter's page that the draft changed, so it reloads it. */
async function refresh(room: Room): Promise<void> {
	await room.localParticipant?.publishData(new TextEncoder().encode("refresh"), {
		reliable: true,
		topic: REFRESH_TOPIC,
	});
}

/** A place a name partly matches, for the recruiter to pick from by its id. */
type Match = { id: string; en: string; ar: string };

/**
 * The place the model means: the one picked from earlier matches; else the one our list or the
 * organization has by exactly that name; else, when the name partly matches places, those, for
 * the model to ask which; else the name, added as the organization's own place.
 */
async function resolveLocation(
	orgId: OrgId,
	{ place, locationId }: z.infer<typeof LocationInput>,
): Promise<{ id: string } | { matches: Match[] }> {
	if (locationId !== undefined) {
		const picked = await models.locations.get(orgId, locationId);
		if (picked === null) throw new llm.ToolError("No such location; search again by name.");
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
 * The skill a name means: the one our catalogue or the organization has by exactly that name (or
 * one of its aliases); else the name, added as the organization's own skill.
 */
async function resolveSkill(orgId: OrgId, name: string): Promise<string> {
	const found = await models.skills.find(orgId, name);
	if (found !== null) return found.id;
	return (await models.skills.add(orgId, name)).id;
}

/** The drafting tools, for the model. */
export function draftingTools(scope: DraftScope): llm.ToolContextEntry[] {
	const { orgId, jobId, room } = scope;

	/** After a write: the draft as saved, once the recruiter's page is told to reload it. */
	async function saved() {
		await refresh(room);
		return readDraft(scope);
	}

	return [
		llm.tool({
			name: "get-job",
			description:
				"Read the job as it is saved now: its fields, location, skills and budget. Fields not yet decided are null, and so is a stage with no cap in the budget.",
			execute: () => readDraft(scope),
		}),
		llm.tool({
			name: "update-job",
			description:
				"Save one or more of the job's fields as soon as they are agreed. Send only the fields that changed; send null to clear one. Only drafts can change.",
			parameters: UpdateInput,
			execute: async (patch) => {
				if ((await models.jobs.update(orgId, jobId, patch)) === null)
					throw new llm.ToolError(NOT_A_DRAFT);
				return saved();
			},
		}),
		llm.tool({
			name: "set-location",
			description:
				"Save where the job is based, as the recruiter said it: a governorate, a district or an address. Not needed for a remote job. When the name fits several places, nothing is saved and the matches come back: ask the recruiter which one, then call again with its id.",
			parameters: LocationInput,
			execute: async (input) => {
				const location = await resolveLocation(orgId, input);
				if ("matches" in location) return { saved: false, matches: location.matches };
				if ((await models.jobs.update(orgId, jobId, { locationId: location.id })) === null)
					throw new llm.ToolError(NOT_A_DRAFT);
				return saved();
			},
		}),
		llm.tool({
			name: "set-skills",
			description:
				"Replace the job's skills with this list, in order of importance. Each name is matched to our catalogue (React, Go, PostgreSQL, system design…); a skill it lacks is added as written.",
			parameters: SkillsInput,
			execute: async ({ skills }) => {
				const skillIds = await Promise.all(skills.map((name) => resolveSkill(orgId, name)));
				if (!(await models.jobs.setSkills(orgId, jobId, skillIds)))
					throw new llm.ToolError(NOT_A_DRAFT);
				return saved();
			},
		}),
		llm.tool({
			name: "set-budget",
			description: `Save the job's budget: the most candidates it takes through each stage, in candidate analysis, screening interview, assessment and technical interview order. Send only the stages that changed; send null to lift a stage's cap, so only the company's credit limits it. Each candidate a stage takes is charged at its price: ${stagePriceList()}. Only drafts can change.`,
			parameters: BudgetInput,
			execute: async (input) => {
				const [job, current] = await Promise.all([
					models.jobs.get(orgId, jobId),
					models.budgets.get(orgId, jobId),
				]);
				if (job === null || current === null) throw new llm.ToolError("No such job.");
				if (job.status !== "draft") throw new llm.ToolError(NOT_A_DRAFT);
				await models.budgets.set({ orgId, jobId, caps: mergeCaps(current.caps, input) });
				return saved();
			},
		}),
	];
}
