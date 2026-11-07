// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { ConnectionState } from "livekit-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSendToAgent } from "@/hooks/send";

/**
 * The call's room and agent as LiveKit's hooks give them, faked: the room's connection, whether an agent
 * is in it, and what each send does and was asked.
 */
const livekit = vi.hoisted(() => ({
	state: "connected",
	agent: true,
	sendText: vi.fn(async (_text: string, _options: { topic: string }) => ({})),
}));

vi.mock("@livekit/components-react", () => ({
	useSessionContext: () => ({
		room: {
			get state() {
				return livekit.state;
			},
			localParticipant: { sendText: livekit.sendText },
		},
	}),
	useAgent: () => ({ isConnected: livekit.agent }),
}));

beforeEach(() => {
	livekit.state = ConnectionState.Connected;
	livekit.agent = true;
	livekit.sendText.mockReset();
	livekit.sendText.mockResolvedValue({});
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("useSendToAgent", () => {
	it("sends on its topic while the room is connected and an agent is in it", async () => {
		const { result } = renderHook(() => useSendToAgent("xhire-code"));

		expect(await result.current('{"code":"x"}')).toBe(true);
		expect(livekit.sendText).toHaveBeenCalledWith('{"code":"x"}', { topic: "xhire-code" });
	});

	it.each([
		ConnectionState.Connecting,
		ConnectionState.Reconnecting,
		ConnectionState.SignalReconnecting,
		ConnectionState.Disconnected,
	])("sends nothing while the room is %s, so no send can deafen the agent", async (state) => {
		livekit.state = state;
		const { result } = renderHook(() => useSendToAgent("xhire-code"));

		expect(await result.current("{}")).toBe(false);
		expect(livekit.sendText).not.toHaveBeenCalled();
	});

	it("sends nothing with no agent in the room to hear it", async () => {
		livekit.agent = false;
		const { result } = renderHook(() => useSendToAgent("xhire-code"));

		expect(await result.current("{}")).toBe(false);
		expect(livekit.sendText).not.toHaveBeenCalled();
	});

	it("reads the room when it sends, not when the page rendered, so a room dropped since sends nothing", async () => {
		const { result } = renderHook(() => useSendToAgent("xhire-code"));
		const send = result.current;

		livekit.state = ConnectionState.Reconnecting;

		expect(await send("{}")).toBe(false);
		expect(livekit.sendText).not.toHaveBeenCalled();
	});

	it("logs a send that fails, and says it did not go", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		livekit.sendText.mockRejectedValue(new Error("PC manager is closed"));
		const { result } = renderHook(() => useSendToAgent("xhire-editor"));

		expect(await result.current("{}")).toBe(false);
		expect(error).toHaveBeenCalledWith(
			"could not send to the agent on xhire-editor",
			expect.any(Error),
		);
	});
});
