import {
	type ApplicationId,
	count,
	type Egp,
	isApplicationId,
	Q,
	STAGES,
	type Stage,
	type StageCaps,
} from "@xhire/common";
import type { StageScore } from "@xhire/db/schemas";
import type { ApplicationIdlePhase, ApplicationPhase } from "@xhire/workflows";

import { type Candidate, decideWhoAdvances, isRankable, MAX_WAIT_MS } from "@/gates/choose";
import { planRound, type StageCounts } from "@/gates/places";
import {
	type OutcomeCount,
	readStageRates,
	type StageOutcomes,
	type StageWithNextGate,
} from "@/gates/rates";
import type { Gate } from "@/gates/score";
import { countSeatsPerStage } from "@/gates/seats";
import { isSamePhase } from "@/workflows/application/phase";

/**
 * Who the job moves this round: the one place that decides (docs/job/gates.md). It reads where each
 * candidate stands and what they scored, plans how many each stage can take from the last stage back to
 * the first (gates/places.ts), then lets each gate choose (gates/choose.ts). Pure: the activity reads D1
 * and hands everything in, so the same facts always give the same decision.
 */

/** A point an application waits at for the job, and the gate that lets it through. */
type Crossing = {
	/** The phase it waits at. */
	from: ApplicationIdlePhase;
	/** Where crossing leaves it, until it reports. */
	to: ApplicationPhase;
	/** The gate that ranks those waiting here. */
	gate: Gate;
	/** The stage whose score says when they finished, and so how long they have waited. */
	finishedStage: Stage;
};

/**
 * Every gate. A candidate with no report to be moved on by has no gate: `screening, dormant`,
 * `screening, uninvited`, and `screening, completed`, its call unreadable or Clef failing on it. Nor does
 * one who cut the call short, `screening, abandoned`, or one whose score raised a flag, `analysis,
 * flagged`. They stay where they are, until someone moves them on by hand. A submission passes the
 * assessment's gate again before it is evaluated.
 */
const CROSSINGS: Record<"screening" | "assessment" | "evaluation" | "technical", Crossing> = {
	screening: {
		from: { name: "analysis", sub: "analyzed" },
		to: { name: "screening", sub: "inviting" },
		gate: "screening",
		finishedStage: "analysis",
	},
	assessment: {
		from: { name: "screening", sub: "evaluated" },
		to: { name: "assessment", sub: "inviting" },
		gate: "assessment",
		finishedStage: "screening",
	},
	evaluation: {
		from: { name: "assessment", sub: "submitted" },
		to: { name: "assessment", sub: "holding" },
		gate: "assessment",
		finishedStage: "screening",
	},
	technical: {
		from: { name: "assessment", sub: "evaluated" },
		to: { name: "technical", sub: "inviting" },
		gate: "technical",
		finishedStage: "assessment",
	},
};

/** An application to advance: the phase it was seen at, and where it stands once told, until it reports. */
export type Advance = Pick<Crossing, "from" | "to"> & { applicationId: ApplicationId };

/** What a round decided. */
export type RoundDecision = {
	/** How many unreleased applications to release to be read, the oldest first. */
	releaseCount: number;
	/** Who goes through a gate. */
	advances: Advance[];
	/** When the first candidate kept waiting for more to choose from has waited long enough; null if none. */
	wakeAt: number | null;
};

/** Everything a round is decided from. */
export type RoundFacts = {
	/** Where each released application stands, as the run knows it: ahead of D1 for those just advanced. */
	phaseByReleasedApplication: Readonly<Record<ApplicationId, ApplicationPhase>>;
	/** How many applications are unread and unreleased. */
	unreleasedCount: number;
	/** The caps the recruiter set. */
	capByStage: StageCaps;
	/** The charges pending or settled, by stage. */
	chargedCountByStage: Record<Stage, number>;
	/** The job's credit and what it has spent or holds (gates/seats.ts, `sumFunds`). */
	funds: Egp;
	/** Every score saved for the job's applications. */
	scores: readonly StageScore[];
	/** The clock, in ms since the epoch. */
	now: number;
};

/** How a phase counts in its stage's numbers. */
type Attendance = "open" | "inside" | "finished" | "no-show" | "out";

/** An interview's sub-phases. Probing cannot say whether it began, so it counts as not answered yet. */
const ATTENDANCE_BY_INTERVIEW_SUB: Record<
	Extract<ApplicationPhase, { name: "screening" }>["sub"],
	Attendance
> = {
	inviting: "open",
	uninvited: "out",
	invited: "open",
	probing: "open",
	started: "inside",
	evaluating: "inside",
	summarizing: "inside",
	rendering: "inside",
	cancelling: "no-show",
	evaluated: "finished",
	abandoned: "finished",
	completed: "finished",
	dormant: "no-show",
};

/** Analysis's sub-phases: reads in progress, summaries included, count as its open invitations. */
const ATTENDANCE_BY_ANALYSIS_SUB: Record<
	Extract<ApplicationPhase, { name: "analysis" }>["sub"],
	Attendance
> = {
	reading: "open",
	summarizing: "open",
	unread: "out",
	analyzed: "finished",
	flagged: "finished",
};

/** The assessment's sub-phases: `submitted` is counted apart, as a seat spoken for. */
const ATTENDANCE_BY_ASSESSMENT_SUB: Record<
	Extract<ApplicationPhase, { name: "assessment" }>["sub"],
	Attendance
> = {
	inviting: "open",
	invited: "open",
	reminding: "open",
	lapsing: "open",
	dormant: "no-show",
	pulling: "finished",
	submitted: "finished",
	holding: "inside",
	evaluating: "inside",
	summarizing: "inside",
	evaluated: "finished",
};

/** How this phase counts in its stage's numbers. */
function readAttendance(phase: ApplicationPhase): Attendance {
	if (phase.name === "analysis") return ATTENDANCE_BY_ANALYSIS_SUB[phase.sub];
	if (phase.name === "assessment") return ATTENDANCE_BY_ASSESSMENT_SUB[phase.sub];
	return ATTENDANCE_BY_INTERVIEW_SUB[phase.sub];
}

/** A candidate's score at each stage. */
type ScoreByStage = Partial<Record<Stage, StageScore>>;

/** Each application's score at each stage. */
type ScoreByStageByApplication = ReadonlyMap<ApplicationId, ScoreByStage>;

/** The scores of each application, by stage. */
function groupScores(scores: readonly StageScore[]): ScoreByStageByApplication {
	const grouped = new Map<ApplicationId, ScoreByStage>();
	for (const score of scores)
		grouped.set(score.applicationId, {
			...grouped.get(score.applicationId),
			[score.stage]: score,
		});
	return grouped;
}

/**
 * Those waiting at this crossing. One with no saved score for the stage before it cannot be ranked yet,
 * and waits:
 *   a at analysis, analyzed, scored; b at analysis, analyzed, no score; c at screening, invited
 *     → screening's crossing: [a]
 */
function listCandidates({
	crossing,
	phaseByReleasedApplication,
	scoreByStageByApplication,
}: {
	crossing: Crossing;
	phaseByReleasedApplication: RoundFacts["phaseByReleasedApplication"];
	scoreByStageByApplication: ScoreByStageByApplication;
}): Candidate[] {
	return Object.entries(phaseByReleasedApplication).flatMap(([id, phase]) => {
		if (!isSamePhase(crossing.from, phase) || !isApplicationId(id)) return [];
		const resultByStage = scoreByStageByApplication.get(id);
		const finishedScore = resultByStage?.[crossing.finishedStage];
		if (resultByStage === undefined || finishedScore === undefined) return [];
		return [{ id, resultByStage, finishedAt: finishedScore.createdAt }];
	});
}

/** How many of these candidates the gate could rank. */
function countRankable(gate: Gate, candidates: readonly Candidate[]): number {
	return candidates.filter((candidate) => isRankable({ gate, candidate })).length;
}

/**
 * Whether this phase says the candidate took up the stage; null when it cannot say yet:
 *   stage screening, at assessment, inviting  → true: they got past it
 *   stage screening, at screening, started    → true
 *   stage screening, at screening, dormant    → false
 *   stage screening, at screening, invited    → null
 *   stage assessment, at screening, invited   → null: not asked yet
 */
function readShowedUp(phase: ApplicationPhase, stage: Stage): boolean | null {
	const reached = STAGES.indexOf(phase.name);
	const asked = STAGES.indexOf(stage);
	if (reached > asked) return true;
	if (reached < asked) return null;
	const attendance = readAttendance(phase);
	if (attendance === "inside" || attendance === "finished") return true;
	if (attendance === "no-show") return false;
	return null;
}

/** Of those whose answer is known, how many took up the stage: 2 showed, 1 no-show → 2 of 3. */
function countShows(phases: readonly ApplicationPhase[], stage: Stage): OutcomeCount {
	const known = phases.flatMap((phase) => {
		const showed = readShowedUp(phase, stage);
		return showed === null ? [] : [showed];
	});
	return { succeeded: known.filter(Boolean).length, total: known.length };
}

/** The gate after each stage. */
const NEXT_GATE: Record<StageWithNextGate, Gate> = {
	analysis: "screening",
	screening: "assessment",
	assessment: "technical",
};

/**
 * Of those scored at this stage, how many the next gate could rank:
 *   3 scored at screening, one of them below the floor → 2 of 3
 */
function countPasses({
	scoreByStageByApplication,
	stage,
}: {
	scoreByStageByApplication: ScoreByStageByApplication;
	stage: StageWithNextGate;
}): OutcomeCount {
	const scored = [...scoreByStageByApplication].flatMap(([id, resultByStage]): Candidate[] => {
		const score = resultByStage[stage];
		return score === undefined ? [] : [{ id, resultByStage, finishedAt: score.createdAt }];
	});
	return { succeeded: countRankable(NEXT_GATE[stage], scored), total: scored.length };
}

/** What the job has seen so far, by stage. */
function countOutcomes({
	phases,
	scoreByStageByApplication,
}: {
	phases: readonly ApplicationPhase[];
	scoreByStageByApplication: ScoreByStageByApplication;
}): StageOutcomes {
	return {
		showCountByStage: {
			analysis: countShows(phases, "analysis"),
			screening: countShows(phases, "screening"),
			assessment: countShows(phases, "assessment"),
			technical: countShows(phases, "technical"),
		},
		passCountByStage: {
			analysis: countPasses({ scoreByStageByApplication, stage: "analysis" }),
			screening: countPasses({ scoreByStageByApplication, stage: "screening" }),
			assessment: countPasses({ scoreByStageByApplication, stage: "assessment" }),
		},
	};
}

/** Where one stage stands this round. */
function readStage({
	stage,
	phases,
	seatCount,
	takenSeatCount,
	waitingCount,
}: {
	stage: Stage;
	phases: readonly ApplicationPhase[];
	seatCount: number;
	takenSeatCount: number;
	waitingCount: number;
}): StageCounts {
	const here = phases.filter((phase) => phase.name === stage).map(readAttendance);
	return {
		seatCount,
		takenSeatCount,
		openCount: here.filter((attendance) => attendance === "open").length,
		insideCount: here.filter((attendance) => attendance === "inside").length,
		waitingCount,
	};
}

/** What one crossing decided: who goes, and when those kept for more candidates have waited enough. */
type CrossingDecision = { advances: Advance[]; wakes: number[] };

/** Lets the gate choose among those waiting at this crossing. */
function decideCrossing({
	crossing,
	candidates,
	placesToFill,
	moreArrivingCount,
	now,
}: {
	crossing: Crossing;
	candidates: readonly Candidate[];
	placesToFill: number;
	moreArrivingCount: number;
	now: number;
}): CrossingDecision {
	const decisions = decideWhoAdvances({
		gate: crossing.gate,
		candidates,
		placesToFill,
		moreArrivingCount,
		now,
	});
	const heldForMoreIds = new Set(
		decisions.flatMap((decision) =>
			decision.action === "wait" && decision.reason === "needs-more-candidates"
				? [decision.id]
				: [],
		),
	);
	return {
		advances: decisions.flatMap((decision) =>
			decision.action === "advance"
				? [{ applicationId: decision.id, from: crossing.from, to: crossing.to }]
				: [],
		),
		wakes: candidates
			.filter((candidate) => heldForMoreIds.has(candidate.id))
			.map((candidate) => candidate.finishedAt + MAX_WAIT_MS),
	};
}

/**
 * Decides the round. With 100 / 30 / 15 / 5 seats, the default rates and nobody on their way, 40
 * unread:
 *   → releaseCount 34, nobody advances, no wake
 * With 2 at screening's gate, scored 90 and 70, and nobody else on their way:
 *   → both advance, as nothing better is coming and screening has 15 places
 */
export function decideRound(facts: RoundFacts): RoundDecision {
	const scoreByStageByApplication = groupScores(facts.scores);
	const phases = Object.values(facts.phaseByReleasedApplication);

	/** Who waits at each crossing. */
	const listCandidatesAt = (crossing: Crossing) =>
		listCandidates({
			crossing,
			phaseByReleasedApplication: facts.phaseByReleasedApplication,
			scoreByStageByApplication,
		});
	const atScreening = listCandidatesAt(CROSSINGS.screening);
	const atAssessment = listCandidatesAt(CROSSINGS.assessment);
	const atEvaluation = listCandidatesAt(CROSSINGS.evaluation);
	const atTechnical = listCandidatesAt(CROSSINGS.technical);

	/** How many each stage can take, its seats from the money and the caps, its rates from its outcomes. */
	const seatCountByStage = countSeatsPerStage({
		capByStage: facts.capByStage,
		funds: facts.funds,
	});
	const buildStageCounts = (name: Stage, waitingCount: number) =>
		readStage({
			stage: name,
			phases,
			seatCount: seatCountByStage[name],
			takenSeatCount: facts.chargedCountByStage[name],
			waitingCount,
		});
	const plan = planRound({
		stages: {
			analysis: buildStageCounts("analysis", facts.unreleasedCount),
			screening: buildStageCounts("screening", countRankable("screening", atScreening)),
			assessment: buildStageCounts("assessment", countRankable("assessment", atAssessment)),
			technical: buildStageCounts("technical", countRankable("technical", atTechnical)),
		},
		rates: readStageRates(countOutcomes({ phases, scoreByStageByApplication })),
		rankableSubmissionCount: countRankable("assessment", atEvaluation),
	});

	/** Each gate chooses, as many as its stage can take. */
	const decideAtCrossing = (
		crossing: Crossing,
		candidates: readonly Candidate[],
		placesToFill: number,
		moreArrivingCount: number,
	) => decideCrossing({ crossing, candidates, placesToFill, moreArrivingCount, now: facts.now });
	const crossingDecisions = [
		decideAtCrossing(
			CROSSINGS.screening,
			atScreening,
			plan.placesByStage.screening,
			plan.arrivingCountByGate.screening,
		),
		decideAtCrossing(
			CROSSINGS.assessment,
			atAssessment,
			plan.placesByStage.assessment,
			plan.arrivingCountByGate.assessment,
		),
		decideAtCrossing(
			CROSSINGS.evaluation,
			atEvaluation,
			plan.evaluationCount,
			plan.expectedSubmissionCount,
		),
		decideAtCrossing(
			CROSSINGS.technical,
			atTechnical,
			plan.placesByStage.technical,
			plan.arrivingCountByGate.technical,
		),
	];

	const wakes = crossingDecisions.flatMap((crossing) => crossing.wakes);
	return {
		releaseCount: Q.min(
			count(plan.placesByStage.analysis),
			count(facts.unreleasedCount),
		).toNumber(),
		advances: crossingDecisions.flatMap((crossing) => crossing.advances),
		wakeAt: wakes.length === 0 ? null : Math.min(...wakes),
	};
}
