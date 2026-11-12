/**
 * The voice agent's container, as web wakes it for a call through the VoiceAgentSeats entrypoint
 * and the pool, and as its own idle check runs from its alarm (`runDurableObjectAlarm`). It extends
 * a fake `Container` (test/setup.ts, test/container.ts): no container runtime in workerd's tests,
 * so what its agent's health port answers is the test's (test/agent.ts).
 */
import { runDurableObjectAlarm } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { answerAgent, answerNeverRegistered, answerRegisteringLate } from "@test/agent";
import { answerNothing, readContainerByName, runtime } from "@test/container";
import { buildContainerId, newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { VOICE_AGENT_ASSIGN_PATH } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

/** The first container the pool seats a call on. */
const FIRST = buildContainerId(0);

/** Web asking for a voice agent for a new call: the entrypoint's answer. */
function assignAgent(): Promise<Response> {
	const body = JSON.stringify({ room: newRoomId() });
	return exports.VoiceAgentSeats.fetch(buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, body }));
}

describe("a voice agent woken for a call", () => {
	it("starts under its container's name, with the agent's secrets", async () => {
		runtime.answer = answerAgent(0);
		expect((await assignAgent()).status).toBe(200);
		const envVars = readContainerByName(env.VOICE_AGENTS, FIRST).starts.at(0)?.envVars;
		expect(envVars).toMatchObject({
			VOICE_AGENT_CONTAINER: FIRST,
			LIVEKIT_API_KEY: env.LIVEKIT_API_KEY,
			EGRESS_TOKEN: env.EGRESS_TOKEN,
			ELEVEN_API_KEY: env.ELEVEN_API_KEY,
			AI_GATEWAY_TOKEN: env.AI_GATEWAY_TOKEN,
		});
	});

	it("answers once its agent registered, a second after its port is up", async () => {
		runtime.answer = answerRegisteringLate();
		const response = await assignAgent();
		expect(await response.json()).toEqual({ container: FIRST });
		expect(readContainerByName(env.VOICE_AGENTS, FIRST).requests).toHaveLength(2);
	});

	it("fails the call's request when its agent never registers", async () => {
		runtime.answer = answerNeverRegistered();
		await expect(assignAgent()).rejects.toThrow(
			"The agent in voice-agent-0 did not register with LiveKit",
		);
	});

	it("fails the call's request when it would not start, its error logged", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		runtime.failure = new Error("no capacity");
		await expect(assignAgent()).rejects.toThrow("no capacity");
		expect(log).toHaveBeenCalledWith("agent container failed", runtime.failure);
	});
});

describe("a voice agent's own idle check", () => {
	it("leaves it running while its agent runs a call", async () => {
		runtime.answer = answerAgent(0);
		await assignAgent();
		runtime.answer = answerAgent(1);
		expect(await runDurableObjectAlarm(env.VOICE_AGENTS.getByName(FIRST))).toBe(true);
		expect(readContainerByName(env.VOICE_AGENTS, FIRST).renewals).toBe(1);
		expect(readContainerByName(env.VOICE_AGENTS, FIRST).status).toBe("healthy");
	});

	it("stops it once its agent runs no call, or does not answer", async () => {
		runtime.answer = answerAgent(0);
		await assignAgent();
		await runDurableObjectAlarm(env.VOICE_AGENTS.getByName(FIRST));
		expect(readContainerByName(env.VOICE_AGENTS, FIRST).status).toBe("stopped");

		runtime.answer = answerAgent(0);
		await assignAgent();
		runtime.answer = answerNothing;
		await runDurableObjectAlarm(env.VOICE_AGENTS.getByName(FIRST));
		expect(readContainerByName(env.VOICE_AGENTS, FIRST).stops).toBe(2);
	});
});
