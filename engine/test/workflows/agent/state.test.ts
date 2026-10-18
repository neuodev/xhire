import type { JobSnapshot } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { AgentState } from "@/workflows/agent/state";

const ID = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const OTHER_ID = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
const JOB_ID = "3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e";

/** An empty draft, as a job block keeps it. */
const DRAFT: JobSnapshot = {
	id: JOB_ID,
	status: "draft",
	role: null,
	description: null,
	seniority: null,
	employmentType: null,
	workplace: null,
	location: null,
	skills: [],
	budget: {
		"candidate-analysis": null,
		"screening-interview": null,
		assessment: null,
		"technical-interview": null,
	},
	link: null,
};

describe("AgentState", () => {
	it("takes a message once, however often it is sent, and hands the waiting ones over in order", () => {
		const state = AgentState.initial();

		expect(state.receive({ kind: "message", id: ID, text: "Hi", jobId: JOB_ID })).toBe(true);
		expect(state.receive({ kind: "message", id: ID, text: "Hi", jobId: JOB_ID })).toBe(false);
		expect(state.receive({ kind: "message", id: OTHER_ID, text: "There", jobId: null })).toBe(true);

		expect(state.hasMessages).toBe(true);
		expect(state.peek()).toEqual({ id: ID, text: "Hi", jobId: JOB_ID });
		expect(state.takeInbox()).toEqual([
			{ id: ID, text: "Hi", jobId: JOB_ID },
			{ id: OTHER_ID, text: "There", jobId: null },
		]);
		expect(state.hasMessages).toBe(false);
		expect(state.peek()).toBeUndefined();
	});

	it("numbers events on from where the session stood", () => {
		const state = AgentState.initial();
		state.opened({ seq: 4, named: true, job: null });

		expect(state.named).toBe(true);
		expect(state.next()).toBe(5);
		expect(state.next()).toBe(6);
	});

	it("keeps a job only when it differs from the last one kept", () => {
		const state = AgentState.initial();
		state.opened({ seq: 0, named: false, job: DRAFT });

		expect(state.keepsJob(DRAFT)).toBe(false);
		expect(state.keepsJob({ ...DRAFT, role: "Staff Engineer" })).toBe(true);
		expect(state.keepsJob({ ...DRAFT, role: "Staff Engineer" })).toBe(false);
		expect(state.keepsJob({ ...DRAFT, id: OTHER_ID })).toBe(true);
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
		state.opened({ seq: 2, named: false, job: DRAFT });
		state.receive({ kind: "message", id: ID, text: "Hi", jobId: null });
		state.markNamed();

		const handed = state.toObject();
		const next = AgentState.from(handed);

		expect(handed).toEqual({
			seq: 2,
			named: true,
			job: DRAFT,
			inbox: [{ id: ID, text: "Hi", jobId: null }],
			taken: [ID],
		});
		expect(next.toObject()).toEqual(handed);
		expect(next.receive({ kind: "message", id: ID, text: "Hi", jobId: null })).toBe(false);
		expect(next.keepsJob(DRAFT)).toBe(false);
	});
});
