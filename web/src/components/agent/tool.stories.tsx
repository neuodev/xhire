import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { asJobId, type JobId } from "@xhire/common";

import { type Conversation, ConversationContext } from "@/components/agent/context";
import type { Call } from "@/components/agent/items";
import { ToolCall } from "@/components/agent/tool";

/** The job the calls are about. */
const JOB_ID: JobId = asJobId("6b1f0c4e-2d3a-4f5b-9c8d-7e6f5a4b3c2d");

/**
 * A tool call as the recruiter reads it in the agent's conversation: one line in words of what the
 * agent is doing or did, and under it what matters of it. Reading a job's applicants and each part
 * of one application (its overview, what analysis found, an interview, the assessment), while it
 * runs, once done, and failed; a job updated, its skills set; and a call waiting for the
 * recruiter's decision. Languages and themes come from the toolbar.
 */
const meta = {
	title: "Agent/ToolCall",
	component: ToolCall,
	parameters: { nextjs: { appDirectory: true } },
	decorators: [
		(Story) => (
			<ConversationContext value={CONVERSATION}>
				<ul className="flex max-w-xl flex-col gap-3 bg-panel p-6">
					<Story />
				</ul>
			</ConversationContext>
		),
	],
	args: {
		call: {
			callId: "call-list-applicants",
			tool: "list-applicants",
			input: { jobId: JOB_ID },
			result: null,
			decision: null,
		},
	},
} satisfies Meta<typeof ToolCall>;

export default meta;

/** A story of a call. */
type Story = StoryObj<typeof meta>;

/** The application the calls read. */
const APPLICATION_ID = "0b7c1e2a-3d4f-4a5b-8c6d-9e0f1a2b3c4d";

/** The conversation around the calls: the job titled, nothing sent, the agent at work. */
const CONVERSATION: Conversation = {
	session: {
		events: [],
		draft: [],
		sent: [],
		decided: {},
		failure: null,
		send: async () => true,
		decide: async () => undefined,
	},
	items: [],
	phase: "working",
	titles: new Map([[JOB_ID, "Senior Backend Engineer"]]),
	look: "page",
};

/**
 * A call to `tool` with `input`; `output` its answer once it ran (null while it runs), failed
 * when `failed`.
 */
function callOf(tool: string, input: Call["input"], output: Call["input"], failed = false): Call {
	return {
		callId: `call-${tool}`,
		tool,
		input,
		result: output === null ? null : { output, display: null, failed },
		decision: null,
	};
}

/** Reading the job's applicants, still running. */
export const ListingApplicants: Story = {};

/** The job's applicants read: how many it looked through. */
export const ListedApplicants: Story = {
	args: { call: callOf("list-applicants", { jobId: JOB_ID }, { total: 34, applicants: [] }) },
};

/** An applicant's overview read. */
export const ApplicantOverview: Story = {
	args: {
		call: callOf(
			"get-applicant-overview",
			{ jobId: JOB_ID, applicationId: APPLICATION_ID },
			{ name: "Galal Ahmed", stage: "screening", state: "completed" },
		),
	},
};

/** What analysis found of an applicant, read. */
export const ApplicantAnalysis: Story = {
	args: {
		call: callOf(
			"get-applicant-analysis",
			{ jobId: JOB_ID, applicationId: APPLICATION_ID },
			{ name: "Galal Ahmed", state: "analyzed" },
		),
	},
};

/** An applicant's screening interview, still being read. */
export const ReadingScreening: Story = {
	args: {
		call: callOf(
			"get-applicant-interview",
			{ jobId: JOB_ID, applicationId: APPLICATION_ID, kind: "screening" },
			null,
		),
	},
};

/** An applicant's technical interview read. */
export const ApplicantTechnical: Story = {
	args: {
		call: callOf(
			"get-applicant-interview",
			{ jobId: JOB_ID, applicationId: APPLICATION_ID, kind: "technical" },
			{ name: "Galal Ahmed", state: "completed" },
		),
	},
};

/** An applicant's assessment, the read failing. */
export const AssessmentFailed: Story = {
	args: {
		call: callOf(
			"get-applicant-assessment",
			{ jobId: JOB_ID, applicationId: APPLICATION_ID },
			{ error: "No such applicant to this job." },
			true,
		),
	},
};

/** A job's skills set, the skills under the line. */
export const SkillsSet: Story = {
	args: {
		call: callOf(
			"set-skills",
			{ jobId: JOB_ID, skills: ["TypeScript", "PostgreSQL"] },
			{ ok: true },
		),
	},
};

/** Publishing the job, waiting for the recruiter's decision. */
export const AwaitingDecision: Story = {
	args: { call: callOf("publish-job", { jobId: JOB_ID }, null) },
};
