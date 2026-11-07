import {
	buildAskedQuestion,
	buildEvidence,
	buildPendingQuestion,
	buildSection,
} from "@test/technical";
import { describe, expect, it } from "vitest";

import { renderCodingQuestions, renderReviewQuestions } from "@/interview/technical/questions";

/** A section of one question done. */
function done(name: string) {
	return buildSection({ name, questions: [buildAskedQuestion({ question: `On ${name}?` })] });
}

/** A section the call never reached. */
function pending(name: string) {
	return buildSection({ name, questions: [buildPendingQuestion({ question: `On ${name}?` })] });
}

describe("renderReviewQuestions", () => {
	it("asks about every section reached, then each question weighed against its truth", () => {
		const asked = renderReviewQuestions({
			sections: [
				done("assessment-walkthrough"),
				done("code-reading"),
				done("decisions"),
				done("weak-spots"),
				done("change"),
				done("ownership"),
			],
		});

		expect(Object.keys(asked)).toEqual([
			"understanding",
			"deliberateness",
			"responsibility",
			"change",
			"question-1",
			"question-2",
			"question-3",
			"question-4",
			"question-5",
			"question-6",
		]);
	});

	it("asks about understanding from either of its sections, and responsibility from either of its own", () => {
		const fromWalkthrough = renderReviewQuestions({
			sections: [done("assessment-walkthrough"), pending("code-reading"), done("ownership")],
		});

		expect(Object.keys(fromWalkthrough)).toEqual([
			"understanding",
			"responsibility",
			"question-1",
			"question-2",
		]);
	});

	it("leaves out what was never reached", () => {
		const asked = renderReviewQuestions({
			sections: [
				done("code-reading"),
				pending("decisions"),
				pending("weak-spots"),
				pending("change"),
			],
		});

		expect(Object.keys(asked)).toEqual(["understanding", "question-1"]);
	});

	it("weighs each answer against its question's truth, by the question as it was asked", () => {
		const asked = renderReviewQuestions(buildEvidence());

		expect(asked["question-1"]?.instructions).toContain(
			'"What happens to the tokens after an hour with no requests?"',
		);
		expect(asked["question-1"]?.instructions).toContain("(# Plan)");
		expect(asked["question-2"]).toBeUndefined();
	});
});

describe("renderCodingQuestions", () => {
	it("asks all six about the coding question, about its own text", () => {
		const asked = renderCodingQuestions();

		expect(Object.keys(asked)).toEqual([
			"correctness",
			"efficiency",
			"complexity",
			"explanation",
			"edge-cases",
			"independence",
		]);
		expect(asked.efficiency?.instructions).toContain("(# Reference solution)");
	});
});
