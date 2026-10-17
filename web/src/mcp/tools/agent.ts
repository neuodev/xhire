import "server-only";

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
 */
export function draftingTools(scope: Scope): Tool[] {
	return [
		defineTool({
			name: "get_job",
			description: DESCRIPTIONS.get,
			input: z.strictObject({}),
			readOnly: true,
			run: () => readJob(scope),
		}),
		defineTool({
			name: "update_job",
			description: DESCRIPTIONS.update,
			input: UpdateInput,
			readOnly: false,
			run: (patch) => updateJob(scope, patch),
		}),
		defineTool({
			name: "set_location",
			description: DESCRIPTIONS.location,
			input: LocationInput,
			readOnly: false,
			run: (place) => setLocation(scope, place),
		}),
		defineTool({
			name: "set_skills",
			description: DESCRIPTIONS.skills,
			input: SkillsInput,
			readOnly: false,
			run: (args) => setSkills(scope, args),
		}),
		defineTool({
			name: "set_budget",
			description: DESCRIPTIONS.budget,
			input: BudgetInput,
			readOnly: false,
			run: (caps) => setBudget(scope, caps),
		}),
	];
}
