import { describe, expect, it } from "vitest";

import { changesOf, fieldsOf, jobOf, valuesOf } from "@/components/agent/calls";
import type { Call } from "@/components/agent/items";

/** A job as a write shows the page, an untitled draft. */
const JOB = {
	id: "5b1c2a8e-7d4f-4b9a-8e3c-1f2d3a4b5c6d",
	status: "draft",
	role: null,
	description: null,
	seniority: null,
	employmentType: null,
	workplace: null,
	location: null,
	skills: [],
	budget: {
		analysis: null,
		screening: null,
		assessment: null,
		technical: null,
	},
	link: null,
};

/** A call to the tool that ran, with what it gave the model and what it showed the page. */
function call(tool: string, input: Call["input"], output: unknown, display: unknown = null): Call {
	return {
		callId: "toolu_01",
		tool,
		input,
		result: {
			output: JSON.parse(JSON.stringify(output)),
			display: JSON.parse(JSON.stringify(display)),
			failed: false,
		},
		decision: null,
	};
}

describe("changesOf", () => {
	it("reads what an edit changed, field by field, title first", () => {
		const hunk = [
			{ kind: "removed", text: "Five years of Go." },
			{ kind: "added", text: "Three years of Go." },
		];
		const edited = call(
			"update-job",
			{ jobId: JOB.id },
			{ ok: true },
			{
				job: JOB,
				changes: { description: [hunk], role: [[{ kind: "added", text: "Engineer" }]] },
			},
		);

		expect(changesOf(edited)).toEqual([
			{ field: "role", hunks: [[{ kind: "added", text: "Engineer" }]] },
			{ field: "description", hunks: [hunk] },
		]);
	});

	it("keeps the words that changed in a line, when the diff has them", () => {
		const parts = [
			{ text: "around ", changed: false },
			{ text: "**", changed: true },
			{ text: "five years", changed: false },
		];
		const line = { kind: "added", text: "around **five years", parts };
		const edited = call("update-job", {}, { ok: true }, { changes: { description: [[line]] } });

		expect(changesOf(edited)).toEqual([{ field: "description", hunks: [[line]] }]);
	});

	it("reads nothing from a call that changed no text, or failed", () => {
		expect(changesOf(call("set-skills", {}, { ok: true }, { job: JOB }))).toEqual([]);
		expect(changesOf({ ...call("update-job", {}, "No such job."), result: null })).toEqual([]);
	});
});

describe("jobOf", () => {
	it("reads the job from what a write showed the page, or a result kept before it had one", () => {
		expect(jobOf(call("set-skills", {}, { ok: true }, { job: JOB }))?.id).toBe(JOB.id);
		expect(jobOf(call("set-skills", {}, JOB))?.id).toBe(JOB.id);
		expect(jobOf(call("get-billing", {}, { balance: 5000 }))).toBeNull();
	});
});

describe("valuesOf", () => {
	it("counts a page's list, every applicant across pages, or a list kept before pages", () => {
		const count = (output: unknown) => valuesOf(call("list-jobs", {}, output)).count;

		expect(count({ jobs: [JOB, JOB], next: "abc" })).toBe(2);
		expect(count({ questions: [], next: null })).toBe(0);
		expect(count({ total: 34, next: "abc", applicants: [] })).toBe(34);
		expect(count([JOB, JOB, JOB])).toBe(3);
		expect(count({ ok: true })).toBeNull();
	});

	it("names the interview get-applicant-interview read, and none for another call", () => {
		const input = { jobId: JOB.id, applicationId: "a", kind: "technical" };
		expect(valuesOf(call("get-applicant-interview", input, {})).kind).toBe("technical");
		expect(valuesOf(call("get-applicant", { jobId: JOB.id }, {})).kind).toBeNull();
	});
});

describe("fieldsOf", () => {
	it("names the fields update-job sent whole and those it edited, in the form's order", () => {
		const input = {
			jobId: JOB.id,
			seniority: "senior",
			edits: [{ field: "role", old: "a", new: "b" }],
		};

		expect(fieldsOf(call("update-job", input, { ok: true }))).toEqual(["role", "seniority"]);
	});
});
