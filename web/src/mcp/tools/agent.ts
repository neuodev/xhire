import "server-only";

import type { UserId } from "@xhire/common";
import { byStage, models } from "@xhire/db/worker";
import { z } from "zod";

import { defineTool, type Tool } from "@/mcp/tool";
import {
	BudgetInput,
	DESCRIPTIONS,
	LocationInput,
	readJob,
	type Scope,
	SkillsInput,
	setBudget,
	setLocation,
	setSkills,
	UpdateInput,
	updateJob,
} from "@/server/drafting";

/**
 * Our agent's tools for the job-drafting task. The job and organization come from its
 * token, never from the arguments, so the model cannot reach any other job. Publishing is
 * left to the recruiter, in the dashboard.
 *
 * A new job's page saves nothing until something is written to it, so the job may not exist
 * yet: get_job then reads an empty draft, and the first write creates the job, for the
 * recruiter in the room.
 */
export function draftingTools(scope: AgentScope): Tool[] {
	return [
		defineTool({
			name: "get-job",
			description: DESCRIPTIONS.get,
			input: z.strictObject({}),
			readOnly: true,
			run: () => readDraft(scope),
		}),
		defineTool({
			name: "update-job",
			description: DESCRIPTIONS.update,
			input: UpdateInput,
			readOnly: false,
			run: async (patch) => updateJob(await claim(scope), patch),
		}),
		defineTool({
			name: "set-location",
			description: DESCRIPTIONS.location,
			input: LocationInput,
			readOnly: false,
			run: async (place) => setLocation(await claim(scope), place),
		}),
		defineTool({
			name: "set-skills",
			description: DESCRIPTIONS.skills,
			input: SkillsInput,
			readOnly: false,
			run: async (args) => setSkills(await claim(scope), args),
		}),
		defineTool({
			name: "set-budget",
			description: DESCRIPTIONS.budget,
			input: BudgetInput,
			readOnly: false,
			run: async (caps) => setBudget(await claim(scope), caps),
		}),
	];
}

/** The agent's token's scope: the job, and the recruiter a new job is created by. */
export type AgentScope = Scope & { userId: UserId };

/** What get_job reads of a job not created yet: a draft with nothing decided and no caps. */
const NEW_DRAFT = {
	status: "draft",
	role: null,
	description: null,
	seniority: null,
	employmentType: null,
	workplace: null,
	location: null,
	skills: [],
	budget: byStage(() => null),
};

/** The job as saved now, or a new job's empty draft before its first save. */
async function readDraft(scope: AgentScope) {
	if ((await models.jobs.get(scope.orgId, scope.jobId)) === null) return NEW_DRAFT;
	return readJob(scope);
}

/**
 * Creates the job, empty, before the agent's first write to a new job's page; nothing for a
 * job that exists. Fails like any write to a job no longer a draft.
 */
async function claim({ orgId, userId, jobId }: AgentScope): Promise<Scope> {
	if (!(await models.jobs.ensure(orgId, userId, jobId)))
		throw new Error("This job is no longer a draft, so it cannot be changed.");
	return { orgId, jobId };
}
