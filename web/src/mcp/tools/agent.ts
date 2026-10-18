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
import {
	addNote,
	EndInput,
	endInterview,
	FinishInput,
	finishQuestion,
	DESCRIPTIONS as INTERVIEW_DESCRIPTIONS,
	type InterviewScope,
	NoteInput,
	QuestionInput,
	readPlan,
	startQuestion,
} from "@/server/interviews";

/**
 * Our agent's tools, one set per task that reaches MCP. What a task acts on comes from the
 * agent's token, never from the arguments, so the model cannot reach anything else.
 */

/**
 * The job-drafting task's tools, on one job of one organization. Publishing is left to the
 * recruiter, in the dashboard.
 */
export function draftingTools(scope: Scope): Tool[] {
	return [
		defineTool({
			name: "get-job",
			description: DESCRIPTIONS.get,
			input: z.strictObject({}),
			readOnly: true,
			run: () => readJob(scope),
		}),
		defineTool({
			name: "update-job",
			description: DESCRIPTIONS.update,
			input: UpdateInput,
			readOnly: false,
			run: (patch) => updateJob(scope, patch),
		}),
		defineTool({
			name: "set-location",
			description: DESCRIPTIONS.location,
			input: LocationInput,
			readOnly: false,
			run: (place) => setLocation(scope, place),
		}),
		defineTool({
			name: "set-skills",
			description: DESCRIPTIONS.skills,
			input: SkillsInput,
			readOnly: false,
			run: (args) => setSkills(scope, args),
		}),
		defineTool({
			name: "set-budget",
			description: DESCRIPTIONS.budget,
			input: BudgetInput,
			readOnly: false,
			run: (caps) => setBudget(scope, caps),
		}),
	];
}

/**
 * The screening interview's tools, on one interview: its plan, marking its questions, notes,
 * and ending it.
 */
export function interviewTools(scope: InterviewScope): Tool[] {
	return [
		defineTool({
			name: "get-plan",
			description: INTERVIEW_DESCRIPTIONS.plan,
			input: z.strictObject({}),
			readOnly: true,
			run: () => readPlan(scope),
		}),
		defineTool({
			name: "start-question",
			description: INTERVIEW_DESCRIPTIONS.start,
			input: QuestionInput,
			readOnly: false,
			run: (args) => startQuestion(scope, args),
		}),
		defineTool({
			name: "finish-question",
			description: INTERVIEW_DESCRIPTIONS.finish,
			input: FinishInput,
			readOnly: false,
			run: (args) => finishQuestion(scope, args),
		}),
		defineTool({
			name: "note",
			description: INTERVIEW_DESCRIPTIONS.note,
			input: NoteInput,
			readOnly: false,
			run: (args) => addNote(scope, args),
		}),
		defineTool({
			name: "end-interview",
			description: INTERVIEW_DESCRIPTIONS.end,
			input: EndInput,
			readOnly: false,
			destructive: true,
			run: (args) => endInterview(scope, args),
		}),
	];
}
