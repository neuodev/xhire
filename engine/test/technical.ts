import {
	newInterviewId,
	newInterviewQuestionId,
	newSectionId,
	type SectionId,
} from "@xhire/common";
import type {
	InterviewQuestion,
	InterviewSection,
	InterviewSolution,
	JudgedQuestion,
} from "@xhire/db/schemas";

import type { FileText } from "@/github/repository";
import type { Plan, PlanQuestion } from "@/interview/technical/plan";
import type { TechnicalEvidence } from "@/interview/technical/state";

/**
 * A technical interview for tests, over a small repository: an assessment review's plan, every rule kept,
 * its must questions taking 3 + 6 + 7 + 4 + 4 + 3 = 27 minutes; and what a call held by it left, for
 * evaluating it.
 */

/** The repository the plan points at: a limiter, its lines numbered from 1. */
export const LIMITER = `export function refill(bucket, now) {
  const gap = now - bucket.at;
  bucket.tokens += gap * bucket.rate;
  bucket.at = now;
}
`;

/** The files Sonnet read. */
export const FILES: FileText[] = [{ path: "src/limiter.ts", text: LIMITER, bytes: LIMITER.length }];

/** A question that points at the limiter's first lines, for `minutes`. */
export function buildAnchoredQuestion(
	minutes: number,
	changes: Partial<PlanQuestion> = {},
): PlanQuestion {
	return {
		groundedIn: "How refill adds tokens.",
		anchor: "src/limiter.ts:1-3",
		firstLine: "export function refill(bucket, now) {",
		truth: "Tokens grow by the gap times the rate, with no cap.",
		question: "What happens to the tokens after an hour with no requests?",
		followUps: ["What would you change?"],
		listenFor: ["Sees that nothing caps the tokens."],
		minutes,
		priority: "must",
		...changes,
	};
}

/** A question that shows no code, for `minutes`. */
export function buildSpokenQuestion(minutes: number): PlanQuestion {
	return buildAnchoredQuestion(minutes, { anchor: null, firstLine: null, truth: null });
}

/** A check that holds. */
const HOLDS = { rationale: "It does.", isSatisfied: true };

/** A plan that keeps every rule, with these changes. */
export function buildPlan(changes: Partial<Plan["sections"]> = {}): Plan {
	return {
		assessmentInMyOwnWords: "Build a rate limiter.",
		submissionInMyOwnWords: "A token bucket, refilled on each request.",
		decisions: [
			{
				decision: "A token bucket.",
				alternative: "A sliding window.",
				cost: "Bursts.",
				where: "src/limiter.ts:1-3",
			},
		],
		weakSpots: [
			{
				weakness: "Nothing caps the tokens.",
				evidence: "Line 3 only adds.",
				where: "src/limiter.ts:3-3",
			},
		],
		mustMinutes:
			"assessment-walkthrough 3, code-reading 6, decisions 7, weak-spots 4, change 4, ownership 3",
		sections: {
			"assessment-walkthrough": { questions: [buildSpokenQuestion(3)] },
			"code-reading": { questions: [buildAnchoredQuestion(3), buildAnchoredQuestion(3)] },
			decisions: { questions: [buildAnchoredQuestion(4), buildAnchoredQuestion(3)] },
			"weak-spots": { questions: [buildAnchoredQuestion(4)] },
			change: { questions: [buildAnchoredQuestion(4, { anchor: null, firstLine: null })] },
			ownership: { questions: [buildSpokenQuestion(3)] },
			...changes,
		},
		checks: { open: HOLDS, discreet: HOLDS, blameless: HOLDS, core: HOLDS, lawful: HOLDS },
	};
}

/** The interview the evidence below is of. */
const INTERVIEW_ID = newInterviewId();

/** When the call asked its questions, in ms since the epoch. */
const ASKED_AT = 1_000;

/** When it finished them, a minute later, in ms since the epoch. */
const ENDED_AT = 61_000;

/**
 * A question of the review, done, showing the limiter's first three lines and what they really do,
 * with these changes.
 */
export function buildAskedQuestion(changes: Partial<InterviewQuestion> = {}): InterviewQuestion {
	return {
		id: newInterviewQuestionId(),
		sectionId: newSectionId(),
		position: 0,
		question: "What happens to the tokens after an hour with no requests?",
		priority: "must",
		minutes: 3,
		followUps: ["What would you change?"],
		listenFor: ["Sees that nothing caps the tokens."],
		code: { path: "src/limiter.ts", from: 1, to: 3 },
		truth: "Tokens grow by the gap times the rate, with no cap.",
		recap: "Saw that nothing caps them.",
		heard: [{ point: "Sees that nothing caps the tokens.", shown: true }],
		status: "done",
		startedAt: ASKED_AT,
		endedAt: ENDED_AT,
		...changes,
	};
}

/** A question the call never reached. */
export function buildPendingQuestion(changes: Partial<InterviewQuestion> = {}): InterviewQuestion {
	return buildAskedQuestion({
		recap: null,
		heard: null,
		status: "pending",
		startedAt: null,
		endedAt: null,
		...changes,
	});
}

/** A section of the plan, holding its questions. */
export function buildSection({
	name,
	questions,
	position = 0,
}: {
	/** As the plan names it: code-reading, decisions, … */
	name: string;
	/** Its questions, in order. */
	questions: readonly InterviewQuestion[];
	/** Where it comes in the interview: 0 first. */
	position?: number;
}): InterviewSection {
	const id: SectionId = newSectionId();
	return {
		id,
		interviewId: INTERVIEW_ID,
		name,
		position,
		questions: questions.map((question) => ({ ...question, sectionId: id })),
	};
}

/** The coding question, as the evaluation reads it, its solution in Python and Java. */
export const TWO_SUM: JudgedQuestion = {
	title: "Two Sum",
	difficulty: "easy",
	statement:
		"Given an array of integers `nums` and an integer `target`, return the indices of two.",
	solution: [
		"## Approach 1: Hash map, O(n)",
		"```python",
		"def two_sum(nums, target): ...",
		"```",
		"```java",
		"int[] twoSum(int[] nums, int target) { ... }",
		"```",
	].join("\n"),
};

/** A solution the candidate wrote, as the interviewer saved it, with these changes. */
export function buildSolution(changes: Partial<InterviewSolution> = {}): InterviewSolution {
	return {
		interviewId: INTERVIEW_ID,
		approach: "naive",
		language: "python",
		code: "def two_sum(nums, target):\n    for i in range(len(nums)): ...",
		time: "O(n^2)",
		space: "O(1)",
		status: "working",
		notes: null,
		savedAt: ENDED_AT,
		...changes,
	};
}

/**
 * What a technical interview left that went through both halves, with these changes: code-reading and
 * decisions done, one call handed over, a naive solution saved.
 */
export function buildEvidence(changes: Partial<TechnicalEvidence> = {}): TechnicalEvidence {
	return {
		brief: {
			role: "Backend Engineer",
			description: null,
			seniority: "senior",
			skills: ["TypeScript"],
		},
		instructions: "Build a rate limiter.",
		sections: [
			buildSection({ name: "code-reading", questions: [buildAskedQuestion()] }),
			buildSection({
				name: "decisions",
				questions: [
					buildAskedQuestion({ question: "Why a token bucket?", truth: null, code: null }),
				],
				position: 1,
			}),
		],
		files: { "src/limiter.ts": LIMITER },
		notes: ["Went quiet on the cap."],
		question: TWO_SUM,
		solutions: [buildSolution()],
		calls: {
			review: [["Interviewer: What happens after an hour?", "Candidate: Nothing caps them."]],
			coding: [["Candidate: Two loops first, then a hash map."]],
		},
		handover: true,
		transcripts: { read: 1, lost: 0 },
		talkedMs: ENDED_AT - ASKED_AT,
		...changes,
	};
}
