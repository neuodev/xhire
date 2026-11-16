import { describe, expect, it } from "vitest";

import { AgentMetadataSchema, VoiceAgentAnswerSchema, VoiceAgentRequestSchema } from "@/agent";
import { DEFAULT_SETUP } from "@/voice";

const applicationId = "0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60";

const interviewId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";

/** A candidate named Galal, as their Clerk account has it. */
const candidate = { name: "Galal" };

/** The call on what every call runs on by default. */
const voice = DEFAULT_SETUP;

/** The agent container the call is seated on. */
const container = "voice-agent-0";

describe("AgentMetadataSchema", () => {
	it.each(["screening-interview", "technical-interview"] as const)(
		"accepts a %s, with the interview it holds",
		(task) => {
			const call = {
				task,
				deployment: "main",
				applicationId,
				interviewId,
				locale: "en",
				voice,
				container,
				candidate,
			};
			expect(AgentMetadataSchema.parse(call)).toEqual(call);

			const { interviewId: _, ...uninvited } = call;
			expect(AgentMetadataSchema.safeParse(uninvited).success).toBe(false);
		},
	);

	it("accepts a candidate whose account has no first name", () => {
		const call = {
			task: "technical-interview",
			deployment: "main",
			applicationId,
			interviewId,
			locale: "ar",
			voice,
			container,
			candidate: { name: null },
		};
		expect(AgentMetadataSchema.parse(call)).toEqual(call);
	});

	it("accepts a call no container was woken for, as in development", () => {
		const call = {
			task: "screening-interview",
			deployment: "main",
			applicationId,
			interviewId,
			locale: "ar",
			voice,
			container: null,
			candidate,
		};
		expect(AgentMetadataSchema.parse(call)).toEqual(call);
	});

	it("accepts a preview call, for the deployment it is on", () => {
		const call = {
			task: "screening-interview",
			deployment: "preview",
			applicationId,
			interviewId,
			locale: "ar",
			voice,
			container,
			candidate,
		};
		expect(AgentMetadataSchema.parse(call)).toEqual(call);
	});

	it("rejects an unknown task, a bad locale, no or a bad application id or deployment, or extra context", () => {
		const call = {
			task: "technical-interview",
			deployment: "main",
			applicationId,
			interviewId,
			locale: "ar",
			voice,
			container,
			candidate,
		};
		const { applicationId: _, ...anonymous } = call;
		const { deployment: __, ...placeless } = call;
		expect(AgentMetadataSchema.safeParse(placeless).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, deployment: "staging" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, task: "job-drafting" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, locale: "fr" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse(anonymous).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, applicationId: "1" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, interviewId: "1" }).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, container: "engine-v1" }).success).toBe(false);
		expect(
			AgentMetadataSchema.safeParse({ ...call, jobId: "4f9c2c1e-7b7a-4a51-9a3e-2d6f0b1c8e11" })
				.success,
		).toBe(false);
	});

	it("rejects a call without the candidate, or with an empty name", () => {
		const call = {
			task: "technical-interview",
			deployment: "main",
			applicationId,
			interviewId,
			locale: "ar",
			voice,
			container,
			candidate,
		};
		const { candidate: _, ...nameless } = call;
		expect(AgentMetadataSchema.safeParse(nameless).success).toBe(false);
		expect(AgentMetadataSchema.safeParse({ ...call, candidate: { name: "" } }).success).toBe(false);
	});
});

describe("VoiceAgentRequestSchema and VoiceAgentAnswerSchema", () => {
	it("ask for a call's room, and answer with its container", () => {
		expect(VoiceAgentRequestSchema.parse({ room: interviewId })).toEqual({ room: interviewId });
		expect(VoiceAgentAnswerSchema.parse({ container })).toEqual({ container });
	});

	it("refuse a room that is not a UUID, and a container that is not a voice agent's", () => {
		expect(VoiceAgentRequestSchema.safeParse({ room: "room-1" }).success).toBe(false);
		expect(VoiceAgentAnswerSchema.safeParse({ container: "engine-v1" }).success).toBe(false);
	});
});
