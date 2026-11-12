/**
 * The VoiceAgentSeats entrypoint as web's service binding reaches it, with the pool and the voice
 * agent containers behind it: what web gets for each request it may send. The containers extend a
 * fake `Container` (test/setup.ts, test/container.ts), as workerd's tests have no container
 * runtime, so what their agents answer is the test's (test/agent.ts).
 */
import { env, exports } from "cloudflare:workers";
import { answerAgent } from "@test/agent";
import { containerById, readContainerByName, runtime } from "@test/container";
import { buildContainerId, newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { VOICE_AGENT_ASSIGN_PATH, VoiceAgentAnswerSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

/** Sends web's request for a voice agent with `body`, as its binding does. */
function assignAgent(body: string): Promise<Response> {
	return exports.VoiceAgentSeats.fetch(buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, body }));
}

describe("web asking for a call's voice agent", () => {
	it("gets 404 for another method or path, waking nothing", async () => {
		const body = JSON.stringify({ room: newRoomId() });
		const responses = await Promise.all([
			exports.VoiceAgentSeats.fetch(
				buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, method: "PUT", body }),
			),
			exports.VoiceAgentSeats.fetch(buildRequest({ path: "/egress", body })),
		]);
		expect(responses.map((response) => response.status)).toEqual([404, 404]);
		expect(containerById.size).toBe(0);
	});

	it("gets 400 with the body's problems for one that does not parse, or a room that is no UUID", async () => {
		const unread = await assignAgent("room=7c1e");
		expect(unread.status).toBe(400);

		const refused = await assignAgent(JSON.stringify({ room: "screening-7c1e" }));
		expect(refused.status).toBe(400);
		expect(await refused.text()).toContain("room");
		expect(containerById.size).toBe(0);
	});

	it("gets 200 with the container its call is seated on, the same each time it asks", async () => {
		runtime.answer = answerAgent(0);
		const body = JSON.stringify({ room: newRoomId() });
		const first = await assignAgent(body);
		const again = await assignAgent(body);
		const answers = await Promise.all([first.json(), again.json()]);
		const seated = answers.map((answer) => VoiceAgentAnswerSchema.parse(answer).container);
		expect(seated).toEqual(["voice-agent-0", "voice-agent-0"]);
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).status).toBe("healthy");
	});
});
