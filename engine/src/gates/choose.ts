import {
	type ApplicationId,
	count,
	fraction,
	msOf,
	type Points,
	points,
	STAGES,
} from "@xhire/common";

import { CANDIDATES_PER_PLACE } from "@/gates/places";
import {
	type Gate,
	type ResultByStage,
	type StageResult,
	scoreCandidateAtGate,
} from "@/gates/score";

/**
 * Who goes through a gate: those who may are ranked, and the best take the places there are, once the
 * gate has enough to choose from. Nobody is rejected: everyone else waits, with the reason recorded.
 * Assessment submissions pass through this too, before they are evaluated. Pure: `now` is handed in, so
 * the same input always gives the same result. See docs/job/gates.md.
 */

/** A candidate at a gate. */
export type Candidate = {
	id: ApplicationId;
	resultByStage: ResultByStage;
	/** When they finished the stage before the gate, in ms since the epoch. */
	finishedAt: number;
};

/** Why a candidate is held back before the ranking. */
type HeldBackReason = "flagged" | "no-score" | "below-floor" | "low-confidence";

/** Why a candidate waits: held back, or ranked without getting a place. */
export type WaitReason = HeldBackReason | "needs-more-candidates" | "no-place";

/** The decision that a candidate waits, and why. */
type WaitDecision = { id: ApplicationId; action: "wait"; reason: WaitReason };

/** The decision that a candidate goes through, only ever because they were chosen. */
type AdvanceDecision = { id: ApplicationId; action: "advance"; reason: "chosen" };

/** What the gate decided for a candidate. */
export type GateDecision = AdvanceDecision | WaitDecision;

/** The lowest score the latest stage may have: 40 points. */
export const MIN_LATEST_STAGE_SCORE = points(40);

/** The lowest confidence a candidate is ranked with. */
export const MIN_CONFIDENCE = fraction(0.4);

/** How long a candidate may wait before the gate chooses from whoever it has, in ms: 432,000,000. */
export const MAX_WAIT_MS = msOf("5 days");

/** A candidate who may be ranked, with their score at the gate. */
type RankableCandidate = Candidate & { score: Points };

/** A candidate after the checks: rankable, or held back with the decision to wait. */
type CheckedCandidate =
	| { status: "rankable"; candidate: RankableCandidate }
	| { status: "held-back"; decision: WaitDecision };

/** Whether this stage's result raised a flag: { flags: ["empty-github"] } → true; no result → false. */
function hasFlag(result: StageResult | undefined): boolean {
	if (result === undefined) return false;
	return result.flags.length > 0;
}

/** The decision that the candidate waits, for this reason. */
function decideToWait(id: ApplicationId, reason: WaitReason): WaitDecision {
	return { id, action: "wait", reason };
}

/** The candidate, held back from the ranking for this reason. */
function holdBack(id: ApplicationId, reason: HeldBackReason): CheckedCandidate {
	return { status: "held-back", decision: decideToWait(id, reason) };
}

/**
 * Checks whether the candidate may be ranked, or why not, the first rule that applies:
 *   flagged at any stage                  → flagged
 *   a stage the gate weighs has no score  → no-score
 *   latest stage 39.9                     → below-floor
 *   confidence 0.39                       → low-confidence
 *   latest stage 40, confidence 0.4       → rankable, as both limits are allowed
 */
function checkCandidate({
	gate,
	candidate,
}: {
	gate: Gate;
	candidate: Candidate;
}): CheckedCandidate {
	const flagged = STAGES.some((stage) => hasFlag(candidate.resultByStage[stage]));
	if (flagged) return holdBack(candidate.id, "flagged");
	const gateScore = scoreCandidateAtGate({ gate, resultByStage: candidate.resultByStage });
	if (gateScore === null) return holdBack(candidate.id, "no-score");
	if (points.of(gateScore.latestStageScore).lt(MIN_LATEST_STAGE_SCORE))
		return holdBack(candidate.id, "below-floor");
	if (fraction.of(gateScore.confidence).lt(MIN_CONFIDENCE))
		return holdBack(candidate.id, "low-confidence");
	return { status: "rankable", candidate: { ...candidate, score: gateScore.score } };
}

/**
 * Whether the gate may rank the candidate, so they count among those on their way through it:
 *   latest stage 55, confidence 0.8  → true
 *   latest stage 39.9                → false
 */
export function isRankable(checking: { gate: Gate; candidate: Candidate }): boolean {
	return checkCandidate(checking).status === "rankable";
}

/**
 * Sorts best first; a tie goes to who finished first, then to the application id:
 *   80 before 70;  both 80, finished 1 before finished 2;  both 80 and 1, id "a…" before "b…"
 */
function compareBestFirst(one: RankableCandidate, other: RankableCandidate): number {
	const byScore = points.of(other.score).com(points.of(one.score));
	if (byScore !== 0) return byScore;
	if (one.finishedAt !== other.finishedAt) return one.finishedAt - other.finishedAt;
	return one.id < other.id ? -1 : 1;
}

/**
 * Whether the gate can choose now, or should wait for more candidates:
 *   4 rankable, 2 places                     → yes, 2 to choose from for each place
 *   3 rankable, 2 places, 1 more arriving    → no, it needs more candidates
 *   3 rankable, 2 places, nothing arriving   → yes, nothing better is coming
 *   3 rankable, 2 places, one waited 5 days  → yes, nobody is forgotten
 */
function canGateChooseNow({
	rankable,
	placesToFill,
	moreArrivingCount,
	now,
}: {
	rankable: readonly RankableCandidate[];
	placesToFill: number;
	moreArrivingCount: number;
	now: number;
}): boolean {
	const wanted = CANDIDATES_PER_PLACE.times(count(placesToFill));
	const enough = count(rankable.length).gte(wanted);
	if (enough || moreArrivingCount === 0) return true;
	return rankable.some((candidate) => now - candidate.finishedAt >= MAX_WAIT_MS);
}

/**
 * Decides who advances through the gate and who waits, the rankable first, best first. `placesToFill` is
 * what the stage can take this round, and `moreArrivingCount` how many more are expected at the gate (places.ts):
 *   3 rankable, 1 place, 2 to choose from → the best advances, the other two wait for a place
 *   3 rankable, 2 places, 1 arriving      → all three wait, as the gate needs more candidates
 */
export function decideWhoAdvances({
	gate,
	candidates,
	placesToFill,
	moreArrivingCount,
	now,
}: {
	gate: Gate;
	candidates: readonly Candidate[];
	placesToFill: number;
	moreArrivingCount: number;
	now: number;
}): GateDecision[] {
	/** Who may be ranked, best first, and who is held back. */
	const checked = candidates.map((candidate) => checkCandidate({ gate, candidate }));
	const heldBack = checked.flatMap((each) => (each.status === "held-back" ? [each.decision] : []));
	const rankable = checked
		.flatMap((each) => (each.status === "rankable" ? [each.candidate] : []))
		.sort(compareBestFirst);

	/** A gate that cannot choose yet holds everyone; one that can gives its places to the best. */
	const canChoose = canGateChooseNow({ rankable, placesToFill, moreArrivingCount, now });
	const decisions = rankable.map((candidate, rank): GateDecision => {
		if (!canChoose) return decideToWait(candidate.id, "needs-more-candidates");
		if (rank >= placesToFill) return decideToWait(candidate.id, "no-place");
		return { id: candidate.id, action: "advance", reason: "chosen" };
	});
	return [...decisions, ...heldBack];
}
