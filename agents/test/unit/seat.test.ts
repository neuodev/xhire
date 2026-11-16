import { AgentServer, JobRequest } from "@livekit/agents";
import { made } from "@test/livekit";
import {
	CALLS_PER_CONTAINER,
	DEFAULT_SETUP,
	type VoiceAgentContainerId,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";
import { times } from "remeda";
import { afterEach, describe, expect, it, vi } from "vitest";

import { answerCall, FULL_LOAD, isOurCall, readLoad } from "@/seat";

afterEach(() => {
	vi.unstubAllEnvs();
});

/** The first two voice agent containers. */
const VOICE_AGENT_0 = VoiceAgentContainerIdSchema.parse("voice-agent-0");
const VOICE_AGENT_1 = VoiceAgentContainerIdSchema.parse("voice-agent-1");

/** A screening call's dispatch, seated on `container`. */
function dispatch(container: VoiceAgentContainerId | null): string {
	return JSON.stringify({
		task: "screening-interview",
		deployment: "main",
		applicationId: "0b6f2c9e-1d4a-4c8e-9f3b-5a7d2e1c4b60",
		interviewId: "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c",
		locale: "ar",
		voice: DEFAULT_SETUP,
		container,
		candidate: { name: "Galal" },
	});
}

/** LiveKit's offer of a call whose dispatch is `metadata`, and what the agent answered it. */
function offer(metadata: string) {
	const accept = vi.fn(async () => undefined);
	const reject = vi.fn(async () => undefined);
	const request = made(JobRequest.prototype, { job: { metadata }, accept, reject });
	return { request, accept, reject };
}

describe("isOurCall", () => {
	it("takes a call seated on its own container", () => {
		expect(isOurCall({ container: VOICE_AGENT_0, seat: VOICE_AGENT_0 })).toBe(true);
	});

	it("turns down a call seated on another", () => {
		expect(isOurCall({ container: VOICE_AGENT_0, seat: VOICE_AGENT_1 })).toBe(false);
	});

	it("takes every call on this machine, and one no container was woken for", () => {
		expect(isOurCall({ container: undefined, seat: VOICE_AGENT_1 })).toBe(true);
		expect(isOurCall({ container: VOICE_AGENT_0, seat: null })).toBe(true);
	});
});

describe("answerCall", () => {
	it("accepts the container's own call", async () => {
		vi.stubEnv("VOICE_AGENT_CONTAINER", VOICE_AGENT_0);
		const { request, accept, reject } = offer(dispatch(VOICE_AGENT_0));
		await answerCall(request);
		expect(accept).toHaveBeenCalledOnce();
		expect(reject).not.toHaveBeenCalled();
	});

	it("rejects another container's call, for LiveKit to offer on", async () => {
		vi.stubEnv("VOICE_AGENT_CONTAINER", VOICE_AGENT_0);
		const { request, accept, reject } = offer(dispatch(VOICE_AGENT_1));
		await answerCall(request);
		expect(reject).toHaveBeenCalledOnce();
		expect(accept).not.toHaveBeenCalled();
	});

	it("accepts a dispatch that does not parse, for the job to fail on it", async () => {
		vi.stubEnv("VOICE_AGENT_CONTAINER", VOICE_AGENT_0);
		const { request, accept } = offer("not json");
		await answerCall(request);
		expect(accept).toHaveBeenCalledOnce();
	});
});

describe("readLoad", () => {
	/** An agent running `calls` calls. */
	function serving(calls: number): AgentServer {
		return made(AgentServer.prototype, { activeJobs: times(calls, () => ({})) });
	}

	it("is its share of the calls a container holds", async () => {
		expect(await readLoad(serving(0))).toBe(0);
		expect(await readLoad(serving(CALLS_PER_CONTAINER - 1))).toBeLessThan(FULL_LOAD);
	});

	it("is full at CALLS_PER_CONTAINER calls", async () => {
		expect(await readLoad(serving(CALLS_PER_CONTAINER))).toBe(FULL_LOAD);
	});
});
