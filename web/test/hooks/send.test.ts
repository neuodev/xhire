// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { ConnectionState, Encryption_Type, Room } from "livekit-client";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FakeCall } from "@/components/call/fake";
import type { AgentState } from "@/components/call/live";
import { useSendToAgent } from "@/hooks/send";

/**
 * The call the hook sends in: a LiveKit Room that never connects, whose state each test sets, and
 * whose sends are faked, inside the call our stories use (FakeCall), with the agent in the room
 * (`listening`) unless a test says otherwise.
 */
let room: Room;
let agent: AgentState;

/** What a send that went answers: the text stream LiveKit opened for it. */
const SENT = {
	id: "stream-1",
	mimeType: "text/plain",
	topic: "xhire-code",
	timestamp: 1_762_500_000_000,
	encryptionType: Encryption_Type.NONE,
};

/** The hook on `topic`, inside the call. */
function renderSend(topic: string) {
	return renderHook(() => useSendToAgent(topic), {
		wrapper: ({ children }: { children: ReactNode }) =>
			createElement(FakeCall, { room, agent, children }),
	});
}

beforeEach(() => {
	room = new Room();
	room.state = ConnectionState.Connected;
	agent = "listening";
	vi.spyOn(room.localParticipant, "sendText").mockResolvedValue(SENT);
});

afterEach(() => {
	vi.restoreAllMocks();
});

describe("useSendToAgent", () => {
	it("sends on its topic while the room is connected and an agent is in it", async () => {
		const { result } = renderSend("xhire-code");

		expect(await result.current('{"code":"x"}')).toBe(true);
		expect(room.localParticipant.sendText).toHaveBeenCalledWith('{"code":"x"}', {
			topic: "xhire-code",
		});
	});

	it.each([
		ConnectionState.Connecting,
		ConnectionState.Reconnecting,
		ConnectionState.SignalReconnecting,
		ConnectionState.Disconnected,
	])("sends nothing while the room is %s, so no send can deafen the agent", async (state) => {
		room.state = state;
		const { result } = renderSend("xhire-code");

		expect(await result.current("{}")).toBe(false);
		expect(room.localParticipant.sendText).not.toHaveBeenCalled();
	});

	it("sends nothing with no agent in the room to hear it", async () => {
		agent = "connecting";
		const { result } = renderSend("xhire-code");

		expect(await result.current("{}")).toBe(false);
		expect(room.localParticipant.sendText).not.toHaveBeenCalled();
	});

	it("reads the room when it sends, not when the page rendered, so a room dropped since sends nothing", async () => {
		const { result } = renderSend("xhire-code");
		const send = result.current;

		room.state = ConnectionState.Reconnecting;

		expect(await send("{}")).toBe(false);
		expect(room.localParticipant.sendText).not.toHaveBeenCalled();
	});

	it("logs a send that fails, and says it did not go", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => {});
		vi.spyOn(room.localParticipant, "sendText").mockRejectedValue(
			new Error("PC manager is closed"),
		);
		const { result } = renderSend("xhire-editor");

		expect(await result.current("{}")).toBe(false);
		expect(error).toHaveBeenCalledWith(
			"could not send to the agent on xhire-editor",
			expect.any(Error),
		);
	});
});
