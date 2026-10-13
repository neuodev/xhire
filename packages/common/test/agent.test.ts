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

	it.each(["screening-interview", "technical-interview"])("accepts a %s call", (task) => {
		const call = { task, locale: "en" };
		expect(AgentMetadataSchema.parse(call)).toEqual(call);
	});

	it("rejects a call with a bad locale or extra context", () => {
		const call = { task: "screening-interview", locale: "ar" };
		expect(AgentMetadataSchema.safeParse({ ...call, locale: "fr" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, jobId: metadata.jobId }).success).toBe(false);
	});
});
