import { asSessionId, newSessionId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	AgentStreamBatchSchema,
	type AgentStreamDraft,
	agentStreamPath,
	drafted,
	signTicket,
	TICKET_TTL_MS,
	verifyTicket,
} from "@/stream";

const sessionId = asSessionId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const secret = "stream-secret";
const now = 1_760_800_000_000;

describe("the agent's stream", () => {
	it("is at a path of its session's", () => {
		expect(agentStreamPath(sessionId)).toBe(`/streams/${sessionId}`);
	});

	it("carries drafts and what D1 has saved", () => {
		const batch = [
			{ kind: "delta", draft: "try-1", index: 0, block: "thinking", text: "List the jobs." },
			{ kind: "delta", draft: "try-1", index: 1, block: "text", text: "You have " },
			{ kind: "tool", draft: "try-1", index: 2, tool: "list-jobs" },
			{ kind: "saved", seq: 12 },
		];

		expect(AgentStreamBatchSchema.parse(batch)).toEqual(batch);
	});

	it("refuses an empty batch, an empty delta and a seq before the first", () => {
		expect(AgentStreamBatchSchema.safeParse([]).success).toBe(false);
		expect(
			AgentStreamBatchSchema.safeParse([
				{ kind: "delta", draft: "try-1", index: 0, block: "text", text: "" },
			]).success,
		).toBe(false);
		expect(AgentStreamBatchSchema.safeParse([{ kind: "saved", seq: 0 }]).success).toBe(false);
	});
});

/** A piece of text block 0 of the draft is writing. */
function delta(draft: string, text: string): AgentStreamDraft {
	return { kind: "delta", draft, index: 0, block: "text", text };
}

describe("drafted", () => {
	it("gathers the turn's messages as they come", () => {
		const tool: AgentStreamDraft = { kind: "tool", draft: "try-1", index: 1, tool: "list-jobs" };

		expect(drafted([delta("try-1", "You have ")], [delta("try-1", "three jobs"), tool])).toEqual([
			delta("try-1", "You have "),
			delta("try-1", "three jobs"),
			tool,
		]);
	});

	it("ends once the turn is saved", () => {
		expect(drafted([delta("try-1", "You have ")], [{ kind: "saved", seq: 12 }])).toEqual([]);
	});

	it("starts again after a save in the same batch", () => {
		expect(
			drafted([delta("try-1", "You have ")], [{ kind: "saved", seq: 12 }, delta("try-2", "Done")]),
		).toEqual([delta("try-2", "Done")]);
	});

	it("drops a draft once the turn is tried again", () => {
		expect(drafted([delta("try-1", "You have ")], [delta("try-2", "You ")])).toEqual([
			delta("try-2", "You "),
		]);
	});

	it("is empty before anything is written", () => {
		expect(drafted([], [])).toEqual([]);
	});
});

describe("tickets", () => {
	it("name the session and when they expire, signed", async () => {
		const ticket = await signTicket({ sessionId, secret, now });

		expect(ticket).toMatch(new RegExp(`^${sessionId}\\.${now + TICKET_TTL_MS}\\.[0-9a-f]{64}$`));
	});

	it("let their holder watch the session until they expire", async () => {
		const ticket = await signTicket({ sessionId, secret, now });

		expect(await verifyTicket({ ticket, sessionId, secret, now })).toBe(true);
		expect(await verifyTicket({ ticket, sessionId, secret, now: now + TICKET_TTL_MS - 1 })).toBe(
			true,
		);
		expect(await verifyTicket({ ticket, sessionId, secret, now: now + TICKET_TTL_MS })).toBe(false);
	});

	it("let no one watch another session", async () => {
		const ticket = await signTicket({ sessionId, secret, now });

		expect(await verifyTicket({ ticket, sessionId: newSessionId(), secret, now })).toBe(false);
	});

	it("are refused when signed with another secret, or changed", async () => {
		const ticket = await signTicket({ sessionId, secret, now });
		const [session, expires, signature] = ticket.split(".");
		const later = `${session}.${Number(expires) + TICKET_TTL_MS}.${signature}`;

		expect(await verifyTicket({ ticket, sessionId, secret: "another", now })).toBe(false);
		expect(await verifyTicket({ ticket: later, sessionId, secret, now })).toBe(false);
	});

	it("are refused when they are not tickets", async () => {
		const ticket = await signTicket({ sessionId, secret, now });

		for (const forged of [
			"",
			sessionId,
			`${ticket}.more`,
			`${sessionId}.${now + TICKET_TTL_MS}.not-hex`,
			`${sessionId}.never.${ticket.split(".").at(-1)}`,
		])
			expect(await verifyTicket({ ticket: forged, sessionId, secret, now })).toBe(false);
	});
});
