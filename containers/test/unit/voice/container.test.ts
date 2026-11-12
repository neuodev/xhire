/**
 * The voice agent's container, each method called on its Durable Object directly. It extends a
 * fake `Container` (test/setup.ts, test/container.ts): no container runtime in workerd's tests, so
 * what its agent's health port answers is the test's (test/agent.ts).
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { answerAgent, answerNeverRegistered, answerRegisteringLate } from "@test/agent";
import { answerNothing, readContainerByName, runtime } from "@test/container";
import { buildContainerId } from "@test/ids";
import { describe, expect, it, vi } from "vitest";

/** The container every test wakes: voice-agent-0. */
const NAME = buildContainerId(0);

/** The agent's health check, which says whether it registered with LiveKit. */
const HEALTH_URL = "http://agent:8081/";

/** The agent's jobs, which say how many calls it runs. */
const WORKER_URL = "http://agent:8081/worker";

/** The agent's environment: its container's name, and the secrets it calls its services with. */
const AGENT_ENV = {
	VOICE_AGENT_CONTAINER: NAME,
	LIVEKIT_API_KEY: env.LIVEKIT_API_KEY,
	LIVEKIT_API_SECRET: env.LIVEKIT_API_SECRET,
	EGRESS_TOKEN: env.EGRESS_TOKEN,
	R2_ACCESS_KEY_ID: env.R2_ACCESS_KEY_ID,
	R2_SECRET_ACCESS_KEY: env.R2_SECRET_ACCESS_KEY,
	TEMPORAL_API_KEY: env.TEMPORAL_API_KEY,
	CLOUDFLARE_API_TOKEN: env.CLOUDFLARE_API_TOKEN,
	AI_GATEWAY_TOKEN: env.AI_GATEWAY_TOKEN,
	ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
	ELEVEN_API_KEY: env.ELEVEN_API_KEY,
	OPENAI_API_KEY: env.OPENAI_API_KEY,
	GEMINI_API_KEY: env.GEMINI_API_KEY,
	VERTEX_API_KEY: env.VERTEX_API_KEY,
};

/** The agent's container, voice-agent-0. */
function stubAgent() {
	return env.VOICE_AGENTS.getByName(NAME);
}

describe("wake", () => {
	it("starts the agent under its container's name, returning once it is registered", async () => {
		runtime.answer = answerAgent(0);
		await runInDurableObject(stubAgent(), (agent) => agent.wake(NAME));
		const woken = readContainerByName(env.VOICE_AGENTS, NAME);
		expect(woken.starts).toEqual([{ envVars: AGENT_ENV }]);
		expect(woken.requests).toEqual([HEALTH_URL]);
	});

	it("asks again a second later while the agent is not registered yet", async () => {
		runtime.answer = answerRegisteringLate();
		await runInDurableObject(stubAgent(), (agent) => agent.wake(NAME));
		expect(readContainerByName(env.VOICE_AGENTS, NAME).requests).toEqual([HEALTH_URL, HEALTH_URL]);
	});

	it("throws once the agent has not registered in a minute", async () => {
		runtime.answer = answerNeverRegistered();
		await runInDurableObject(stubAgent(), async (agent) => {
			await expect(agent.wake(NAME)).rejects.toThrow(
				"The agent in voice-agent-0 did not register with LiveKit",
			);
		});
	});
});

describe("retire", () => {
	it("leaves an agent running a call to finish it", async () => {
		runtime.answer = answerAgent(1);
		await runInDurableObject(stubAgent(), (agent) => agent.retire());
		expect(readContainerByName(env.VOICE_AGENTS, NAME).requests).toEqual([WORKER_URL]);
		expect(readContainerByName(env.VOICE_AGENTS, NAME).stops).toBe(0);
	});

	it("stops an agent running no call, or not answering", async () => {
		runtime.answer = answerAgent(0);
		await runInDurableObject(stubAgent(), (agent) => agent.retire());
		expect(readContainerByName(env.VOICE_AGENTS, NAME).stops).toBe(1);

		runtime.answer = answerNothing;
		await runInDurableObject(stubAgent(), (agent) => agent.retire());
		expect(readContainerByName(env.VOICE_AGENTS, NAME).stops).toBe(2);
	});
});

describe("onActivityExpired", () => {
	it("waits for the next check while the agent runs a call", async () => {
		runtime.answer = answerAgent(2);
		await runInDurableObject(stubAgent(), (agent) => agent.onActivityExpired());
		expect(readContainerByName(env.VOICE_AGENTS, NAME).renewals).toBe(1);
		expect(readContainerByName(env.VOICE_AGENTS, NAME).stops).toBe(0);
	});

	it("stops an agent running no call, or not answering", async () => {
		runtime.answer = answerAgent(0);
		await runInDurableObject(stubAgent(), (agent) => agent.onActivityExpired());
		expect(readContainerByName(env.VOICE_AGENTS, NAME).stops).toBe(1);

		runtime.answer = answerNothing;
		await runInDurableObject(stubAgent(), (agent) => agent.onActivityExpired());
		expect(readContainerByName(env.VOICE_AGENTS, NAME).stops).toBe(2);
		expect(readContainerByName(env.VOICE_AGENTS, NAME).renewals).toBe(0);
	});
});

describe("onError", () => {
	it("logs the error and returns it", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const failure = new Error("exited with code 1");
		const returned = await runInDurableObject(stubAgent(), (agent) => agent.onError(failure));
		expect(returned).toBe(failure);
		expect(log).toHaveBeenCalledWith("agent container failed", failure);
	});
});
