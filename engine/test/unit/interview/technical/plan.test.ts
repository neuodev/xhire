import { buildAnchoredQuestion, buildPlan, buildSpokenQuestion, FILES } from "@test/technical";
import { ASSESSMENT_REVIEW_MINUTES } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	buildCallSections,
	findBrokenRules,
	MAX_ANCHOR_LINES,
	MUST_MINUTES,
	PLANNED_SECTIONS,
	parseAnchor,
} from "@/interview/technical/plan";

/** The keys of the rules this plan breaks. */
function listBrokenKeys(sections: Parameters<typeof buildPlan>[0]): string[] {
	return findBrokenRules(buildPlan(sections), FILES).map(({ key }) => key);
}

/** The reason given for the one rule this question's section breaks. */
function readFirstReason(question: ReturnType<typeof buildAnchoredQuestion>): string | undefined {
	const [failed] = findBrokenRules(buildPlan({ "weak-spots": { questions: [question] } }), FILES);
	return failed?.rationale;
}

describe("the plan's timing", () => {
	it("leaves the greeting and the handover out of the review's minutes", () => {
		expect(ASSESSMENT_REVIEW_MINUTES).toBe(30);
		expect(MUST_MINUTES).toBe(27);
	});

	it("holds the call's sections in order", () => {
		expect(PLANNED_SECTIONS).toEqual([
			"assessment-walkthrough",
			"code-reading",
			"decisions",
			"weak-spots",
			"change",
			"ownership",
		]);
	});
});

describe("buildCallSections", () => {
	/** Ids in the order asked for: id-0, id-1, … */
	function buildIdCounter(): () => string {
		let next = 0;
		return () => `id-${next++}`;
	}

	it("gives each section and question its position, each named by `id`", () => {
		const sections = buildCallSections(buildPlan(), buildIdCounter());

		expect(sections.map(({ name, position }) => [name, position])).toEqual([
			["assessment-walkthrough", 0],
			["code-reading", 1],
			["decisions", 2],
			["weak-spots", 3],
			["change", 4],
			["ownership", 5],
		]);
		const ids = sections.flatMap(({ id, questions }) => [
			id,
			...questions.map((asked) => asked.id),
		]);
		expect(new Set(ids).size).toBe(ids.length);
	});

	it("carries the lines a question shows, and what they really do, for the agent", () => {
		const plan = buildPlan({ "weak-spots": { questions: [buildAnchoredQuestion(4)] } });

		const sections = buildCallSections(plan, buildIdCounter());

		const weak = sections.find(({ name }) => name === "weak-spots");
		expect(weak?.questions).toEqual([
			{
				id: expect.any(String),
				position: 0,
				question: "What happens to the tokens after an hour with no requests?",
				priority: "must",
				minutes: 4,
				followUps: ["What would you change?"],
				listenFor: ["Sees that nothing caps the tokens."],
				code: { path: "src/limiter.ts", from: 1, to: 3 },
				truth: "Tokens grow by the gap times the rate, with no cap.",
			},
		]);
	});

	it("shows no lines for a question with no anchor", () => {
		const plan = buildPlan({ ownership: { questions: [buildSpokenQuestion(3)] } });

		const ownership = buildCallSections(plan, buildIdCounter()).find(
			({ name }) => name === "ownership",
		);

		expect(ownership?.questions.at(0)).toMatchObject({ code: null, truth: null });
	});

	it("shows no lines for an anchor it cannot read, which review refuses before this", () => {
		const question = buildAnchoredQuestion(4, { anchor: "src/limiter.ts:1" });
		const plan = buildPlan({ "weak-spots": { questions: [question] } });

		const weak = buildCallSections(plan, buildIdCounter()).find(
			({ name }) => name === "weak-spots",
		);

		expect(weak?.questions.at(0)?.code).toBeNull();
	});
});

describe("parseAnchor", () => {
	it("reads a path and its lines", () => {
		expect(parseAnchor("src/limiter.ts:42-67")).toEqual({
			path: "src/limiter.ts",
			from: 42,
			to: 67,
		});
	});

	it("takes the path up to the last colon", () => {
		expect(parseAnchor("src/a:b.ts:1-2")).toEqual({ path: "src/a:b.ts", from: 1, to: 2 });
	});

	it("reads nothing from one that is not path:from-to", () => {
		expect(parseAnchor("src/limiter.ts:42")).toBeNull();
		expect(parseAnchor("src/limiter.ts")).toBeNull();
	});
});

describe("findBrokenRules", () => {
	it("keeps a plan that breaks no rule", () => {
		expect(findBrokenRules(buildPlan(), FILES)).toEqual([]);
	});

	it("reports a check the model said fails, with its reason", () => {
		const plan = buildPlan();
		plan.checks.blameless = { rationale: "It asks who wrote it.", isSatisfied: false };

		expect(findBrokenRules(plan, FILES)).toEqual([
			{ key: "blameless", rationale: "It asks who wrote it." },
		]);
	});

	it("measures the must minutes, whatever the model says", () => {
		const failed = findBrokenRules(
			buildPlan({ ownership: { questions: [buildSpokenQuestion(4)] } }),
			FILES,
		);

		expect(failed).toEqual([
			{ key: "must-minutes", rationale: "Your must questions take 28 minutes, of at most 27." },
		]);
	});

	it("does not count if-time questions against the must minutes", () => {
		const extra = { ...buildSpokenQuestion(5), priority: "if-time" as const };

		expect(listBrokenKeys({ ownership: { questions: [buildSpokenQuestion(3), extra] } })).toEqual(
			[],
		);
	});

	it("refuses a question of more than its minutes, or none", () => {
		expect(listBrokenKeys({ ownership: { questions: [buildSpokenQuestion(0)] } })).toEqual([
			"question-minutes",
		]);
		expect(
			listBrokenKeys({
				ownership: {
					questions: [{ ...buildSpokenQuestion(6), priority: "if-time" }, buildSpokenQuestion(3)],
				},
			}),
		).toEqual(["question-minutes"]);
	});

	it("refuses an anchor not in the repository", () => {
		expect(readFirstReason(buildAnchoredQuestion(4, { anchor: "src/gone.ts:1-3" }))).toContain(
			"src/gone.ts is not in the repository",
		);
	});

	it("refuses lines past the file's end, the file's last newline starting none", () => {
		expect(readFirstReason(buildAnchoredQuestion(4, { anchor: "src/limiter.ts:4-6" }))).toContain(
			"src/limiter.ts has 5 lines, so 4-6 is not there",
		);
	});

	it("refuses lines in the wrong order, or from before the first", () => {
		expect(readFirstReason(buildAnchoredQuestion(4, { anchor: "src/limiter.ts:3-1" }))).toContain(
			"3-1 is not there",
		);
		expect(readFirstReason(buildAnchoredQuestion(4, { anchor: "src/limiter.ts:0-1" }))).toContain(
			"0-1 is not there",
		);
	});

	it("catches a miscounted line, by what the model copied from it", () => {
		expect(readFirstReason(buildAnchoredQuestion(4, { anchor: "src/limiter.ts:2-3" }))).toContain(
			'Line 2 of src/limiter.ts is "  const gap = now - bucket.at;", not',
		);
	});

	it("takes a first line copied without its indentation", () => {
		const question = buildAnchoredQuestion(4, {
			anchor: "src/limiter.ts:2-3",
			firstLine: "const gap = now - bucket.at;",
		});

		expect(readFirstReason(question)).toBeUndefined();
	});

	it("refuses an anchor that is not path:from-to", () => {
		expect(readFirstReason(buildAnchoredQuestion(4, { anchor: "src/limiter.ts:2" }))).toContain(
			"src/limiter.ts:2 is not path:from-to",
		);
	});

	it("refuses an anchor with no first line or no truth", () => {
		expect(readFirstReason(buildAnchoredQuestion(4, { firstLine: null }))).toContain(
			"needs its firstLine and truth",
		);
		expect(readFirstReason(buildAnchoredQuestion(4, { truth: null }))).toContain(
			"needs its firstLine and truth",
		);
	});

	it(`refuses an anchor of more than ${MAX_ANCHOR_LINES} lines`, () => {
		const text = "line\n".repeat(MAX_ANCHOR_LINES + 1);
		const files = [{ path: "src/long.ts", text, bytes: text.length }];
		const anchor = `src/long.ts:1-${MAX_ANCHOR_LINES + 1}`;
		const question = buildAnchoredQuestion(4, { anchor, firstLine: "line" });
		const plan = buildPlan({ "weak-spots": { questions: [question] } });

		const failed = findBrokenRules(plan, [...FILES, ...files]);

		expect(failed).toEqual([
			{ key: "anchor-lines", rationale: `These show more than 30 lines: ${anchor}.` },
		]);
	});

	it("takes an anchor of exactly the most lines", () => {
		const text = "line\n".repeat(MAX_ANCHOR_LINES);
		const files = [{ path: "src/long.ts", text, bytes: text.length }];
		const anchor = `src/long.ts:1-${MAX_ANCHOR_LINES}`;
		const question = buildAnchoredQuestion(4, { anchor, firstLine: "line" });

		expect(
			findBrokenRules(buildPlan({ "weak-spots": { questions: [question] } }), [...FILES, ...files]),
		).toEqual([]);
	});

	it("needs an anchor on every question of the sections that show code", () => {
		const questions = [buildAnchoredQuestion(3), buildSpokenQuestion(3)];
		const failed = findBrokenRules(buildPlan({ "code-reading": { questions } }), FILES);

		expect(failed).toEqual([
			{
				key: "code-sections",
				rationale: "Every question of these sections needs an anchor: code-reading.",
			},
		]);
	});

	it("lets a weak spot show no code, when what is weak is that something is not there", () => {
		expect(listBrokenKeys({ "weak-spots": { questions: [buildSpokenQuestion(4)] } })).toEqual([]);
	});

	it("refuses a change that highlights where it belongs, which would give its answer away", () => {
		const failed = findBrokenRules(
			buildPlan({ change: { questions: [buildAnchoredQuestion(4)] } }),
			FILES,
		);

		expect(failed).toEqual([
			{
				key: "driven-sections",
				rationale:
					"The candidate finds the place in these sections, so no question shows code: change.",
			},
		]);
	});

	it("refuses a walkthrough that shows code, as the candidate drives it", () => {
		const questions = [buildAnchoredQuestion(3)];

		expect(listBrokenKeys({ "assessment-walkthrough": { questions } })).toEqual([
			"driven-sections",
		]);
	});

	it("needs a change's truth, though it shows no lines", () => {
		expect(listBrokenKeys({ change: { questions: [buildSpokenQuestion(4)] } })).toEqual([
			"change-truth",
		]);
	});

	it("lets ownership show code or none", () => {
		expect(listBrokenKeys({ ownership: { questions: [buildAnchoredQuestion(3)] } })).toEqual([]);
	});
});
