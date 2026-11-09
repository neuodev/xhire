import { newInterviewId, newInterviewQuestionId, newSectionId } from "@xhire/common";
import type { InterviewQuestion } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { buildScorecard } from "@/interview/screening/report";
import type { ScreeningEvidence } from "@/interview/screening/state";

/** A question of the plan, asking `text`, never reached unless said otherwise. */
function question(text: string, fields: Partial<InterviewQuestion> = {}): InterviewQuestion {
	return {
		id: newInterviewQuestionId(),
		sectionId: newSectionId(),
		position: 0,
		question: text,
		code: null,
		truth: null,
		priority: "must",
		minutes: 3,
		followUps: [],
		listenFor: [],
		status: "pending",
		startedAt: null,
		endedAt: null,
		recap: null,
		heard: null,
		...fields,
	};
}

/** What an interview left, with these questions in its one section. */
function evidence(questions: InterviewQuestion[]): ScreeningEvidence {
	return {
		brief: { role: "Backend Engineer", description: null, seniority: null, skills: [] },
		cv: "Led a team.",
		analyzed: { cv: null, linkedin: null, github: null },
		sections: [
			{
				id: newSectionId(),
				interviewId: newInterviewId(),
				name: "technical-skills",
				position: 0,
				questions,
			},
		],
		notes: [],
		calls: [["Candidate: Hello."]],
		lost: 0,
		talkedMs: 0,
	};
}

describe("buildScorecard", () => {
	it("gives the score and what it came from, the likeliest answer first", () => {
		const text = buildScorecard(
			{ "technical-depth": { surface: 0.2, deep: 0.8 } },
			evidence([]),
		).print();

		expect(text).toContain("# Screening interview");
		/** 100 × (20 × 0.8) / 20 = 80. */
		expect(text).toContain("**Score:** 80.0");
		/** 20 of 100 answered. */
		expect(text).toContain("**Confidence:** 0.20");
		expect(text).toContain("### technical-depth");
		expect(text).toContain("**Weight:** 20");
		expect(text).toContain("**Value:** 0.80");
		expect(text).toContain("**Clef:** `deep` 80%, `surface` 20%");
	});

	it("says so with no score", () => {
		expect(buildScorecard({}, evidence([])).print()).toContain("**Score:** none");
	});

	it("puts each question asked beside what the interviewer heard", () => {
		const text = buildScorecard(
			{ "question-1": { answered: 0.9, dodged: 0.1 } },
			evidence([
				question("Why Kafka?", {
					status: "done",
					startedAt: 1,
					endedAt: 2,
					recap: "It kept up under load.",
					heard: [
						{ point: "Names what it traded off.", shown: true },
						{ point: "Says what broke.", shown: false },
					],
				}),
			]),
		).print();

		expect(text).toContain("### Question 1");
		expect(text).toContain("**Asked:** Why Kafka?");
		expect(text).toContain("**Clef:** `answered` 90%, `dodged` 10%");
		expect(text).toContain("**Interviewer:** It kept up under load.");
		expect(text).toContain("- shown: Names what it traded off.");
		expect(text).toContain("- not shown: Says what broke.");
	});

	it("says what is missing of a question started and never finished", () => {
		const text = buildScorecard(
			{},
			evidence([question("What broke?", { status: "in-progress", startedAt: 1 })]),
		).print();

		expect(text).toContain("**Clef:** (not asked)");
		expect(text).toContain("**Interviewer:** (no recap)");
	});

	it("leaves out a question never reached", () => {
		const text = buildScorecard({}, evidence([question("Never reached.")])).print();

		expect(text).not.toContain("Never reached.");
	});
});
