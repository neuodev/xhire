import { buildAnchoredQuestion, buildPlan, buildSpokenQuestion, FILES } from "@test/technical";
import { describe, expect, it } from "vitest";

import { buildPlanReport } from "@/interview/technical/report";

/** The report of a plan with these sections changed. */
function printReport(sections: Parameters<typeof buildPlan>[0] = {}): string {
	return buildPlanReport(buildPlan(sections), FILES).print();
}

describe("buildPlanReport", () => {
	it("opens with what was asked, what was built and how the minutes are shared", () => {
		const report = printReport();

		expect(report).toContain("# Plan");
		expect(report).toContain("**Asked:** Build a rate limiter.");
		expect(report).toContain("**Built:** A token bucket, refilled on each request.");
		expect(report).toContain("**Must minutes:** assessment-walkthrough 3");
	});

	it("holds the call's sections in order", () => {
		const headings = printReport()
			.split("\n")
			.filter((line) => /^## /u.test(line));

		expect(headings).toEqual([
			"## assessment-walkthrough",
			"## code-reading",
			"## decisions",
			"## weak-spots",
			"## change",
			"## ownership",
		]);
	});

	it("puts a question's truth beside the lines it points at, numbered as Sonnet read them", () => {
		const report = printReport({ "weak-spots": { questions: [buildAnchoredQuestion(4)] } });

		expect(report).toContain("### src/limiter.ts:1-3 (must, 4 minutes)");
		expect(report).toContain("**Truth:** Tokens grow by the gap times the rate, with no cap.");
		expect(report).toContain(
			"```\n   1 | export function refill(bucket, now) {\n   2 |   const gap = now - bucket.at;\n   3 |   bucket.tokens += gap * bucket.rate;\n```",
		);
	});

	it("lists what a question digs into, and listens for", () => {
		const report = printReport();

		expect(report).toContain("#### Follow-ups\n\n- What would you change?");
		expect(report).toContain("#### Listen for\n\n- Sees that nothing caps the tokens.");
	});

	it("shows neither a truth nor lines for a question with none", () => {
		const report = printReport({ ownership: { questions: [buildSpokenQuestion(3)] } });
		const ownership = report.slice(report.indexOf("## ownership"));

		expect(ownership).toContain("### no anchor (must, 3 minutes)");
		expect(ownership).not.toContain("**Truth:**");
		expect(ownership).not.toContain("```");
	});

	it("says when an anchor's file is not there, or the anchor cannot be read", () => {
		const gone = buildAnchoredQuestion(4, { anchor: "src/gone.ts:1-3" });
		const unread = buildAnchoredQuestion(4, { anchor: "src/limiter.ts:3" });

		expect(printReport({ "weak-spots": { questions: [gone] } })).toContain(
			"src/gone.ts:1-3 is not there.",
		);
		expect(printReport({ "weak-spots": { questions: [unread] } })).toContain(
			"src/limiter.ts:3 is not there.",
		);
	});
});
