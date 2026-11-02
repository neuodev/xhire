import type { FileText } from "@/github/repository";
import type { Plan, PlanQuestion } from "@/interview/technical/plan";

/**
 * An assessment review's plan for tests, over a small repository: every rule kept, its must
 * questions taking 3 + 6 + 7 + 4 + 4 + 3 = 27 minutes.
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
