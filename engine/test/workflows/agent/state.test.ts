import { asEventId, asJobId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { AgentState } from "@/workflows/agent/state";

const ID = asEventId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const OTHER_ID = asEventId("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");
const JOB_ID = asJobId("3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e");

/** A job's page, as a message written on it carries it. */
const JOB_PAGE = { path: `/r/jobs/${JOB_ID}`, jobId: JOB_ID };

/** The agent's own page, about no job. */
const AGENT_PAGE = { path: "/r/agent", jobId: null };

describe("AgentState", () => {
	it("takes a message once, however often it is sent, and hands the waiting ones over in order", () => {
		const state = AgentState.initial();

		expect(state.receive({ kind: "message", id: ID, text: "Hi", page: JOB_PAGE })).toBe(true);
		expect(state.receive({ kind: "message", id: ID, text: "Hi", page: JOB_PAGE })).toBe(false);
		expect(state.receive({ kind: "message", id: OTHER_ID, text: "There", page: AGENT_PAGE })).toBe(
			true,
		);

		expect(state.hasMessages).toBe(true);
		expect(state.peek()).toEqual({ id: ID, text: "Hi", page: JOB_PAGE });
		expect(state.takeInbox()).toEqual([
			{ id: ID, text: "Hi", page: JOB_PAGE },
			{ id: OTHER_ID, text: "There", page: AGENT_PAGE },
		]);
		expect(state.hasMessages).toBe(false);
		expect(state.peek()).toBeUndefined();
	});

	it("numbers events on from where the session stood", () => {
		const state = AgentState.initial();
		state.opened({ seq: 4, named: true });

		expect(state.named).toBe(true);
		expect(state.next()).toBe(5);
		expect(state.next()).toBe(6);
	});

	it("keeps a decision only on the call waiting for one, and only the first", () => {
		const state = AgentState.initial();

		expect(state.receive({ kind: "decision", callId: "toolu_01", approved: true })).toBe(false);
		state.awaitDecision("toolu_01");
		expect(state.decided).toBe(false);
		expect(state.receive({ kind: "decision", callId: "toolu_02", approved: true })).toBe(false);
		expect(state.receive({ kind: "decision", callId: "toolu_01", approved: true })).toBe(true);
		expect(state.receive({ kind: "decision", callId: "toolu_01", approved: false })).toBe(false);

		expect(state.decided).toBe(true);
		expect(state.takeDecision()).toBe(true);
		expect(state.decided).toBe(false);
	});

	it("refuses a call the recruiter refused, or never answered", () => {
		const state = AgentState.initial();

		state.awaitDecision("toolu_01");
		state.receive({ kind: "decision", callId: "toolu_01", approved: false });
		expect(state.takeDecision()).toBe(false);

		state.awaitDecision("toolu_02");
		expect(state.takeDecision()).toBe(false);
	});

	it("hands the next run everything it needs, and is rebuilt from it", () => {
		const state = AgentState.initial();
		state.opened({ seq: 2, named: false });
		state.receive({ kind: "message", id: ID, text: "Hi", page: AGENT_PAGE });
		state.markNamed();

		const handed = state.toObject();
		const next = AgentState.from(handed);

		expect(handed).toEqual({
			seq: 2,
			named: true,
			inbox: [{ id: ID, text: "Hi", page: AGENT_PAGE }],
			taken: [ID],
		});
		expect(next.toObject()).toEqual(handed);
		expect(next.receive({ kind: "message", id: ID, text: "Hi", page: AGENT_PAGE })).toBe(false);
	});
});
