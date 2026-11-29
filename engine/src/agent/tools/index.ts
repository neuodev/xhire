import {
	getApplicant,
	getApplicantAnalysis,
	getApplicantAssessment,
	getApplicantInterview,
	getApplicantOverview,
	listApplicants,
} from "@/agent/tools/applicants";
import { chooseAssessment, editAssessment, findAssessments } from "@/agent/tools/assessments";
import { getBilling, listTransactions } from "@/agent/tools/billing";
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
import { chooseQuestion, editQuestion, findQuestions } from "@/agent/tools/questions";
import type { AgentTool } from "@/agent/tools/tool";

/**
 * Every tool our agent has: what a recruiter does by hand in the dashboard. Jobs (list, create,
 * read, draft, publish, close), a draft's assessment and coding question (find, choose, edit),
 * their applicants (list by stage, filtered and searched by name, counted per stage; read one, and
 * read their application stage by stage: its overview, candidate analysis, each interview and the
 * assessment) and the company's billing (read); and the guides to tasks it reads before starting one. The
 * ones that wait for the recruiter's decision are listed in @xhire/workflows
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
	findQuestions,
	chooseQuestion,
	editQuestion,
	publishJob,
	closeJob,
	listApplicants,
	getApplicant,
	getApplicantOverview,
	getApplicantAnalysis,
	getApplicantInterview,
	getApplicantAssessment,
	getBilling,
	listTransactions,
];

/** The tool by its name; undefined for a name we do not have. */
export function findTool(name: string): AgentTool | undefined {
	return AGENT_TOOLS.find((candidate) => candidate.name === name);
}
