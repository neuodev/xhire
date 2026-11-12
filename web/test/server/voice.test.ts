import { LiveKitRoomIdSchema } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { assignVoiceAgent } from "@/server/voice";

/** Only OpenNext's Cloudflare context is faked, for its VOICE_AGENTS binding; and server-only. */
vi.mock("server-only", () => ({}));
const context = vi.hoisted(() => ({
	fetch: vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(),
}));
vi.mock("@opennextjs/cloudflare", () => ({
	getCloudflareContext: () => ({ env: { VOICE_AGENTS: { fetch: context.fetch } } }),
}));

/** The call's room: its interview's id. */
const ROOM = LiveKitRoomIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	context.fetch.mockReset();
});

describe("assignVoiceAgent", () => {
	it("asks the containers Worker for the room's agent in production, and gives its container", async () => {
		vi.stubEnv("NODE_ENV", "production");
		context.fetch.mockResolvedValue(Response.json({ container: "voice-agent-0" }));

		expect(await assignVoiceAgent(ROOM)).toBe("voice-agent-0");
		expect(context.fetch).toHaveBeenCalledWith(
			new URL("https://containers.xhire.net/voice-agents/assign"),
			expect.objectContaining({ method: "POST", body: JSON.stringify({ room: ROOM }) }),
		);
	});

	it("throws with the Worker's reason when it cannot give one", async () => {
		vi.stubEnv("NODE_ENV", "production");
		context.fetch.mockResolvedValue(new Response("Every agent container is full", { status: 500 }));

		await expect(assignVoiceAgent(ROOM)).rejects.toThrow("500 Every agent container is full");
	});

	it("assigns nothing in development, where the agent runs on this machine", async () => {
		expect(await assignVoiceAgent(ROOM)).toBeNull();
		expect(context.fetch).not.toHaveBeenCalled();
	});
});
