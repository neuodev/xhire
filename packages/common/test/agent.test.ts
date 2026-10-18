import { describe, expect, it } from "vitest";

import { AgentMetadataSchema } from "@/agent";

const metadata = {
	task: "job-drafting",
	jobId: "4f9c2c1e-7b7a-4a51-9a3e-2d6f0b1c8e11",
	locale: "ar",
	mcp: { url: "http://localhost:3000/mcp", token: "token" },
};

describe("AgentMetadataSchema", () => {
	it("accepts the metadata web dispatches the agent with", () => {
		expect(AgentMetadataSchema.parse(metadata)).toEqual(metadata);
	});

	it("rejects an unknown task, a bad job id, or an MCP URL that is not HTTP", () => {
		expect(AgentMetadataSchema.safeParse({ ...metadata, task: "interviewing" }).success).toBe(
			false,
		);
		expect(AgentMetadataSchema.safeParse({ ...metadata, jobId: "1" }).success).toBe(false);
		expect(
			AgentMetadataSchema.safeParse({ ...metadata, mcp: { url: "ws://x", token: "t" } }).success,
		).toBe(false);
	});

	const applicationId = "0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60";

	const interviewId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";

	it("accepts a screening call, with the interview it holds and its MCP token", () => {
		const call = {
			task: "screening-interview",
			applicationId,
			interviewId,
			locale: "en",
			mcp: metadata.mcp,
		};
		expect(AgentMetadataSchema.parse(call)).toEqual(call);

		const { interviewId: _, ...uninvited } = call;
		expect(AgentMetadataSchema.safeParse(uninvited).success).toBe(false);
		const { mcp: __, ...unreachable } = call;
		expect(AgentMetadataSchema.safeParse(unreachable).success).toBe(false);
	});

	it("accepts a technical call", () => {
		const call = { task: "technical-interview", applicationId, locale: "en" };
		expect(AgentMetadataSchema.parse(call)).toEqual(call);
	});

	it("rejects a call with a bad locale, no or a bad application id, or extra context", () => {
		const call = { task: "technical-interview", applicationId, locale: "ar" };
		const { applicationId: _, ...anonymous } = call;
		expect(AgentMetadataSchema.safeParse({ ...call, locale: "fr" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse(anonymous).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, applicationId: "1" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, jobId: metadata.jobId }).success).toBe(false);
	});
});
