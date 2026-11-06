import { EventEmitter } from "node:events";
import { llm, voice } from "@livekit/agents";
import { made } from "@test/livekit";
import { describe, expect, it, vi } from "vitest";

import { endSilentCall, isUnheardReply } from "@/silence";

/**
 * Replies the session adds, as LiveKit makes them at the end of a turn, and a session that is a
 * LiveKit one in all silence.ts reads of it: its ConversationItemAdded event and its shutdown.
 */

/** When the candidate started hearing a reply, in seconds since the epoch, as LiveKit stamps it. */
const STARTED_SPEAKING_AT = 1_793_972_169.1;

/** The agent's reply, cut short or not, and heard (stamped) or not. */
function reply({ interrupted, heard }: { interrupted: boolean; heard: boolean }): llm.ChatMessage {
	const metrics = heard ? { startedSpeakingAt: STARTED_SPEAKING_AT } : {};
	return new llm.ChatMessage({ role: "assistant", content: "أهلاً", interrupted, metrics });
}

/** A session watched for silence, what fires its ConversationItemAdded, and its shutdown. */
function watch() {
	const events = new EventEmitter();
	const shutdown = vi.fn();
	const session = made(voice.AgentSession.prototype, { on: events.on.bind(events), shutdown });
	endSilentCall(session);
	const add = (item: llm.ChatItem) =>
		events.emit(voice.AgentSessionEventTypes.ConversationItemAdded, { item });
	return { add, shutdown };
}

describe("isUnheardReply", () => {
	it("finds a reply played to its end that the candidate never started hearing", () => {
		expect(isUnheardReply(reply({ interrupted: false, heard: false }))).toBe(true);
	});

	it("leaves a reply the candidate heard", () => {
		expect(isUnheardReply(reply({ interrupted: false, heard: true }))).toBe(false);
	});

	it("leaves a reply the candidate cut short before it started", () => {
		expect(isUnheardReply(reply({ interrupted: true, heard: false }))).toBe(false);
	});

	it("leaves what the candidate said", () => {
		const said = new llm.ChatMessage({ role: "user", content: "ايوه، يلا بينا" });
		expect(isUnheardReply(said)).toBe(false);
	});

	it("leaves a tool call", () => {
		const call = llm.FunctionCall.create({ callId: "call_1", name: "mark", args: "{}" });
		expect(isUnheardReply(call)).toBe(false);
	});
});

describe("endSilentCall", () => {
	it("ends the call as an error, at once, at a reply the candidate never heard", () => {
		const { add, shutdown } = watch();
		add(reply({ interrupted: false, heard: false }));
		expect(shutdown).toHaveBeenCalledExactlyOnceWith({
			drain: false,
			reason: voice.CloseReason.ERROR,
		});
	});

	it("lets the call go on while its replies are heard", () => {
		const { add, shutdown } = watch();
		add(reply({ interrupted: false, heard: true }));
		add(reply({ interrupted: true, heard: false }));
		expect(shutdown).not.toHaveBeenCalled();
	});
});
