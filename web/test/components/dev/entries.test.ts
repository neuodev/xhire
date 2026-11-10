import { describe, expect, it } from "vitest";

import { type EntryLabel, entryLabel } from "@/components/dev/entries";
import ar from "../../../messages/ar.json";
import en from "../../../messages/en.json";

/** Every kind of entry the inspector lists, by a name of it, and the label it gets. */
const CASES: [name: string, key: string, values: EntryLabel["values"]][] = [
	["application", "application", {}],
	["applicant", "applicant", {}],
	["model-usage", "modelUsage", {}],
	["transactions", "transactions", {}],
	["scraped/linkedin", "scrapedLinkedin", {}],
	["analysis/cv", "analysis", { source: "cv" }],
	["interview/screening", "interview", {}],
	["assessment/submission", "submission", {}],
	["assessment/evaluation", "evaluation", {}],
	["summaries/cv", "summary", { subject: "cv" }],
	["summaries/technical", "summary", { subject: "technical" }],
	["summary/github", "summaryRequest", { subject: "github" }],
	["assessment/summary", "summaryRequest", { subject: "assessment" }],
	["interviews/screening/summary", "summaryRequest", { subject: "screening" }],
	["linkedin", "linkedinRequest", {}],
	["cv", "cvRequest", {}],
	["github/pick", "pickRequest", {}],
	["github/pull-requests", "pullRequestsRequest", {}],
	["github/repositories/distributed-lock", "repositoryRequest", { repo: "distributed-lock" }],
	["interviews/075f537d-b0aa-4061-ad89-af2cabdcaa26/plan", "plan", {}],
	["calls/technical", "calls", {}],
	["assessment", "evaluationRequest", {}],
	["assessment/repo.bundle", "archive", { file: "repo.bundle" }],
];

describe("entryLabel", () => {
	it.each(CASES)("says what %s is", (name, key, values) => {
		expect(entryLabel(name)).toEqual({ key, values, attempt: null });
	});

	it("says a retried request's attempt after it", () => {
		expect(entryLabel("interviews/075f537d/plan-attempt-1")).toEqual({
			key: "plan",
			values: {},
			attempt: 1,
		});
		expect(entryLabel("assessment-attempt-2")).toEqual({
			key: "evaluationRequest",
			values: {},
			attempt: 2,
		});
	});

	it("has none for a name it does not know, retried or not", () => {
		expect(entryLabel("something/unknown")).toBeNull();
		expect(entryLabel("unknown-attempt-3")).toBeNull();
	});

	it("names messages there are, in both languages, the attempt's too", () => {
		const keys = [...CASES.map(([, key]) => key), "attempt"];

		for (const key of keys) {
			expect(Object.hasOwn(en.inspect.entries, key)).toBe(true);
			expect(Object.hasOwn(ar.inspect.entries, key)).toBe(true);
		}
	});
});
