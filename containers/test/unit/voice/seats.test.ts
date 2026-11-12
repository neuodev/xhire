/**
 * The VoiceAgentSeats entrypoint, reached as web's service binding reaches it: which requests it
 * answers, and with what. The pool behind it is real; the containers it wakes extend a fake
 * `Container` (test/setup.ts, test/container.ts), as workerd's tests have no container runtime.
 */
import { exports } from "cloudflare:workers";
import { answerAgent } from "@test/agent";
import { runtime } from "@test/container";
import { newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { VOICE_AGENT_ASSIGN_PATH } from "@xhire/common";
import { describe, expect, it } from "vitest";

describe("VoiceAgentSeats.fetch", () => {
	it("answers 404 to anything but POST to the assign path", async () => {
		const body = JSON.stringify({ room: newRoomId() });
		const requests = [
			buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, method: "GET" }),
			buildRequest({ path: "/voice-agents/release", body }),
		];
		const responses = await Promise.all(
			requests.map((request) => exports.VoiceAgentSeats.fetch(request)),
		);
		expect(responses.map((response) => response.status)).toEqual([404, 404]);
	});

	it("answers 400 to a body that does not parse, or names no room", async () => {
		const bodies = ["{", JSON.stringify({ room: "not-a-uuid" })];
		const responses = await Promise.all(
			bodies.map((body) =>
				exports.VoiceAgentSeats.fetch(buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, body })),
			),
		);
		expect(responses.map((response) => response.status)).toEqual([400, 400]);
	});

	it("answers 200 with the container seated, once its agent is registered", async () => {
		runtime.answer = answerAgent(0);
		const body = JSON.stringify({ room: newRoomId() });
		const request = buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, body });
		const response = await exports.VoiceAgentSeats.fetch(request);
		expect(response.status).toBe(200);
		expect(await response.json()).toEqual({ container: "voice-agent-0" });
	});
});
