import { asSessionId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	AGENT_CONFIRM_TOOLS,
	AGENT_SIGNAL,
	AGENT_WORKFLOW,
	AgentArgsSchema,
	AgentInputSchema,
	agentWorkflowId,
	MAX_MESSAGE_LENGTH,
	MAX_PATH_LENGTH,
} from "@/agent";

const sessionId = asSessionId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** A recruiter's session, in Arabic. */
const args = {
	sessionId,
	orgId: "5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c",
	userId: "8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a",
	locale: "ar",
};

describe("the agent workflow", () => {
	it("runs once per session, under an id made from it", () => {
		expect(AGENT_WORKFLOW).toBe("agent");
		expect(agentWorkflowId(sessionId)).toBe(`agent-${sessionId}`);
	});

	it("starts with the session and who it is for, in their language, and no job", () => {
		expect(AgentArgsSchema.parse(args)).toEqual(args);
		expect(AgentArgsSchema.safeParse({ ...args, locale: "fr" }).success).toBe(false);
		expect(AgentArgsSchema.safeParse({ ...args, jobId: null }).success).toBe(false);
	});

	it("takes a message under its own id, trimmed, and never an empty or endless one", () => {
		const page = { path: "/r/agent", jobId: null };
		const message = { kind: "message", id: sessionId, text: "  Publish it ", page };

		expect(AGENT_SIGNAL).toBe("agent-input");
		expect(AgentInputSchema.parse(message)).toEqual({ ...message, text: "Publish it" });
		expect(AgentInputSchema.safeParse({ ...message, text: "  " }).success).toBe(false);
		const endless = "a".repeat(MAX_MESSAGE_LENGTH + 1);
		expect(AgentInputSchema.safeParse({ ...message, text: endless }).success).toBe(false);
	});

	it("takes the page the recruiter wrote on, and the job it is about", () => {
		const jobId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
		const page = { path: `/r/jobs/${jobId}`, jobId };
		const message = { kind: "message", id: sessionId, text: "Publish this job", page };
		const onPage = (changes: object) => ({ ...message, page: { ...page, ...changes } });

		expect(AgentInputSchema.parse(message)).toEqual(message);
		expect(AgentInputSchema.safeParse(onPage({ jobId: "1" })).success).toBe(false);
		expect(AgentInputSchema.safeParse(onPage({ path: "r/jobs" })).success).toBe(false);
		expect(
			AgentInputSchema.safeParse(onPage({ path: `/${"a".repeat(MAX_PATH_LENGTH)}` })).success,
		).toBe(false);
		expect(AgentInputSchema.safeParse({ ...message, page: undefined, jobId }).success).toBe(false);
	});

	it("takes a decision on a tool call", () => {
		const decision = { kind: "decision", callId: "toolu_01", approved: true };

		expect(AgentInputSchema.parse(decision)).toEqual(decision);
		expect(AgentInputSchema.safeParse({ ...decision, callId: "" }).success).toBe(false);
	});

	it("waits for the recruiter before publishing, closing, or setting a budget", () => {
		expect(AGENT_CONFIRM_TOOLS).toEqual(["publish-job", "close-job", "set-budget"]);
	});
});
