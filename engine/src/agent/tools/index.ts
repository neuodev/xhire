import { getApplicant, listApplicants } from "@/agent/tools/applicants";
import { chooseAssessment, editAssessment, findAssessments } from "@/agent/tools/assessments";
import { getBilling } from "@/agent/tools/billing";
import { getGuide } from "@/agent/tools/guides";
import {
	closeJob,
	createJob,
	getJob,
	listJobs,
	publishJob,
	setBudget,
	setLocation,
	setSkills,
	updateJob,
} from "@/agent/tools/jobs";
import type { AgentTool } from "@/agent/tools/tool";

/**
 * Every tool our agent has: what a recruiter does by hand in the dashboard. Jobs (list, create,
 * read, draft, publish, close), a draft's assessment (find, choose, edit), their applicants
 * (list, read) and the company's billing (read); and the guides to tasks it reads before
 * starting one. The ones that wait for the recruiter's decision are listed in @xhire/workflows
 * (AGENT_CONFIRM_TOOLS), which the workflow and the page read too.
 */
export const AGENT_TOOLS: readonly AgentTool[] = [
	getGuide,
	listJobs,
	createJob,
	getJob,
	updateJob,
	setLocation,
	setSkills,
	setBudget,
	findAssessments,
	chooseAssessment,
	editAssessment,
	publishJob,
	closeJob,
	listApplicants,
	getApplicant,
	getBilling,
];

/** The tool by its name; undefined for a name we do not have. */
export function findTool(name: string): AgentTool | undefined {
	return AGENT_TOOLS.find((candidate) => candidate.name === name);
}
