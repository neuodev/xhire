import { newInterviewId, newInterviewQuestionId, newSectionId } from "@xhire/common";
import type { InterviewQuestion, InterviewSection } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { ANSWERED, EXPERIENCE, STANDS_BEHIND_CV } from "@/interview/screening/criteria";
import { renderScreeningQuestions } from "@/interview/screening/questions";
import type { ScreeningEvidence } from "@/interview/screening/state";

/** A question of the plan, asking `text`, pending unless said otherwise. */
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

/** A question that was asked and answered. */
function done(text: string): InterviewQuestion {
	return question(text, { status: "done", startedAt: 1, endedAt: 2 });
}

/** A section of the plan with these questions. */
function section(name: string, questions: InterviewQuestion[]): InterviewSection {
	return { id: newSectionId(), interviewId: newInterviewId(), name, position: 0, questions };
}

/** What an interview left, with these sections and this CV. */
function evidence(
	sections: InterviewSection[],
	cv: string | null = "Led a team.",
): ScreeningEvidence {
	return {
		brief: { role: "Backend Engineer", description: null, seniority: null, skills: [] },
		cv,
		analyzed: { cv: null, linkedin: null, github: null },
		sections,
		notes: [],
		calls: [["Candidate: Hello."]],
		lost: 0,
		talkedMs: 0,
	};
}

describe("renderScreeningQuestions", () => {
	it("asks whether they stand behind their CV, from the CV, the transcript and the analysis", () => {
		const asked = renderScreeningQuestions(
			evidence([section("technical-skills", [done("Why Kafka?")])]),
		);

		expect(asked["stands-behind-cv"]?.criteria).toEqual(STANDS_BEHIND_CV);
		expect(asked["stands-behind-cv"]?.instructions).toContain("(# Candidate's CV)");
		expect(asked["stands-behind-cv"]?.instructions).toContain("(# Transcript)");
		expect(asked["stands-behind-cv"]?.instructions).toContain("(# What the analysis found)");
	});

	it("asks it even when no text could be read from the CV", () => {
		const asked = renderScreeningQuestions(
			evidence([section("technical-skills", [done("Why Kafka?")])], null),
		);

		expect(asked).toHaveProperty("stands-behind-cv");
	});

	it("asks the things the call tests, with every section reached", () => {
		const asked = renderScreeningQuestions(
			evidence([
				section("resume-walkthrough", [done("Your last role?")]),
				section("technical-skills", [done("Why Kafka?")]),
				section("ai-in-daily-work", [done("Where do you stop trusting it?")]),
				section("culture-fit", [done("How do you take feedback?")]),
				section("past-situations", [done("A hard deadline?")]),
			]),
		);

		expect(Object.keys(asked).slice(0, 7)).toEqual([
			"experience",
			"ownership",
			"technical-depth",
			"ai-judgement",
			"collaboration",
			"problem-solving",
			"stands-behind-cv",
		]);
		expect(asked.experience?.criteria).toEqual(EXPERIENCE);
		expect(asked.experience?.instructions).toContain("(# Transcript)");
		expect(asked.experience?.instructions).toContain("(# Job)");
	});

	it("asks nothing of a section with no question done", () => {
		const asked = renderScreeningQuestions(
			evidence([
				section("resume-walkthrough", [done("Your last role?")]),
				section("technical-skills", [question("Why Kafka?")]),
				section("culture-fit", [question("How do you take feedback?", { startedAt: 3 })]),
			]),
		);

		expect(asked).toHaveProperty("experience");
		expect(asked).toHaveProperty("ownership");
		expect(asked).not.toHaveProperty("technical-depth");
		expect(asked).not.toHaveProperty("collaboration");
	});

	it("asks of each question started, whether it was finished or not, and none never reached", () => {
		const asked = renderScreeningQuestions(
			evidence([
				section("technical-skills", [
					done("Why Kafka?"),
					question("What broke?", { status: "in-progress", startedAt: 3 }),
					question("Never reached."),
				]),
			]),
		);

		expect(asked["question-1"]?.instructions).toContain('"Why Kafka?"');
		expect(asked["question-2"]?.instructions).toContain('"What broke?"');
		expect(asked["question-1"]?.criteria).toEqual(ANSWERED);
		expect(asked).not.toHaveProperty("question-3");
	});

	it("never asks about how the candidate speaks, or who they are", () => {
		const asked = renderScreeningQuestions(
			evidence([section("resume-walkthrough", [done("Your last role?")])]),
		);

		const text = JSON.stringify(asked).toLowerCase();
		for (const word of ["accent", "grammar", "gender", "fluent"]) expect(text).not.toContain(word);
	});
});
