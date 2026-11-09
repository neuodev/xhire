import { type CountQ, count, type PercentQ, percent, Q, type Stage } from "@xhire/common";
import type { StageRates } from "@/gates/rates";
import type { Gate } from "@/gates/score";

/**
 * How many candidates each stage can take this round. Before inviting anyone to a stage, it asks the
 * next stage whether it needs more people, and if not, it invites nobody. So the walk starts at the last
 * stage and comes back to the first, and a full stage stops every stage before it. Pure: no clock,
 * database or randomness. See docs/job/gates.md.
 *
 * What comes in and goes out is plain whole numbers. In between, every count is a `count` (@xhire/common),
 * as those we only expect can be part of a whole: 10 invited × 70% × 50% is 3.5.
 */

/** Where a stage stands this round, each a count of candidates. */
export type StageCounts = {
	/** Every seat the stage has. */
	seatCount: number;
	/** The seats taken: charges pending or settled. */
	takenSeatCount: number;
	/** Invitations out and not answered. For analysis, its reads in progress. */
	openCount: number;
	/** In the stage now, having taken a seat, with no result yet. */
	insideCount: number;
	/** At the gate into this stage and able to go through it. For analysis, the applicants unread. */
	waitingCount: number;
};

/** What a round works out, each a count of candidates. */
export type RoundPlan = {
	/** How many each stage can take now. For analysis, how many to read. */
	placesByStage: Record<Stage, number>;
	/** How many submissions to evaluate now. */
	evaluationCount: number;
	/** How many more are expected at each gate, beyond those already waiting at it, rounded up. */
	arrivingCountByGate: Record<Gate, number>;
	/** How many more submissions are expected, rounded up. */
	expectedSubmissionCount: number;
};

/** A round offers a third of a stage's seats, so it takes 3 rounds to offer them all. */
const ROUNDS_TO_OFFER_ALL_SEATS = count(3);

/** The fewest seats a round offers, unless fewer are left. */
const MIN_SEATS_OFFERED = count(5);

/** How many candidates a gate wants to choose from for each place. */
export const CANDIDATES_PER_PLACE = count(2);

/**
 * The seats no one has taken, never below none:
 *   5 seats, 3 taken → 2
 *   5 seats, 7 taken → 0
 */
function countSeatsLeft(stage: StageCounts): CountQ {
	return Q.max(count(stage.seatCount).minus(count(stage.takenSeatCount)), count.zero);
}

/**
 * How many more invitations the stage can send this round:
 *   5 seats, none taken, show rate 50%, none open   → offers 5, wants 5 / 0.50 = 10 out, sends 10
 *   5 seats, 3 taken, show rate 50%, 7 open         → offers 2, wants 4 out, 7 open, sends 0
 *   30 seats, none taken, show rate 70%, none open  → offers 10, wants 10 / 0.70 = 15 out, sends 15
 *   5 seats, all taken, show rate 50%, none open    → offers 0, sends 0
 */
function countInvitationsStageCanSend({
	stage,
	showRate,
}: {
	stage: StageCounts;
	showRate: PercentQ;
}): CountQ {
	const shareOfSeats = count(stage.seatCount).div(ROUNDS_TO_OFFER_ALL_SEATS).roundUp();
	const seatsOffered = Q.min(countSeatsLeft(stage), Q.max(MIN_SEATS_OFFERED, shareOfSeats));
	const invitationsWanted = seatsOffered.div(showRate).roundUp();
	return Q.max(invitationsWanted.minus(count(stage.openCount)), count.zero);
}

/**
 * How many of those the stage already has are expected to reach the next gate. Those inside have
 * already shown up, so only the pass rate applies to them:
 *   10 open, 5 inside, show rate 70%, pass rate 50% → 3.5 + 2.5 = 6 people
 */
function countPeopleExpectedToPass({
	stage,
	showRate,
	passRate,
}: {
	stage: StageCounts;
	showRate: PercentQ;
	passRate: PercentQ;
}): CountQ {
	const fromInvited = count(stage.openCount).times(showRate).times(passRate);
	const fromInside = count(stage.insideCount).times(passRate);
	return fromInvited.plus(fromInside);
}

/**
 * How many are still missing from those wanted, never below nobody:
 *   wanted 20, on their way 12 → 8
 *   wanted 10, on their way 12 → 0
 */
function countMissingPeople({
	wanted,
	onTheirWay,
}: {
	wanted: CountQ;
	onTheirWay: CountQ;
}): CountQ {
	return Q.max(wanted.minus(onTheirWay), count.zero);
}

/**
 * How many people must try so that `missing` get through, `successChance` being how much of one person
 * makes it, and never more than `most`:
 *   8 missing, chance 0.35, most 100   → 23
 *   8 missing, chance 0.35, most 5     → 5
 *   nobody missing                     → 0, however low the chance
 *   3 missing, chance 0, most 5        → 5: a stage nobody passes is limited only by what it can send
 */
function countTriesNeeded({
	missing,
	successChance,
	most,
}: {
	missing: CountQ;
	successChance: CountQ;
	most: CountQ;
}): CountQ {
	if (missing.isZero()) return count.zero;
	if (successChance.isZero()) return most;
	return Q.min(most, missing.div(successChance).roundUp());
}

/**
 * How many candidates the stage takes this round: what would fill the next gate, at most what it can
 * still send. Screening:
 *   next stage takes 10 → it wants 20 to choose from
 *   6 waiting + 6 expected from those screening has = 12 on their way → 8 missing
 *   8 / (70% × 50%) = 23 needed; can still send 5 → takes 5
 * When the next stage takes nobody, nobody is missing, and this stage takes 0.
 */
function countCandidatesStageTakes({
	stage,
	nextStage,
	nextStageTakes,
	showRate,
	passRate,
}: {
	stage: StageCounts;
	nextStage: StageCounts;
	nextStageTakes: CountQ;
	showRate: PercentQ;
	passRate: PercentQ;
}): CountQ {
	const missing = countMissingPeople({
		wanted: nextStageTakes.times(CANDIDATES_PER_PLACE),
		onTheirWay: count(nextStage.waitingCount).plus(
			countPeopleExpectedToPass({ stage, showRate, passRate }),
		),
	});
	return countTriesNeeded({
		missing,
		successChance: count(1).times(showRate).times(passRate),
		most: countInvitationsStageCanSend({ stage, showRate }),
	});
}

/**
 * How many more are expected at the gate after this stage, rounded up: from those the stage already
 * has, and those it takes this round, as many as have someone to take:
 *   screening's gate: 20 reads this round, 100 unread, none in progress → 20 × 55% = 11
 *   20 places, 3 unread → 3 × 55% = 1.65 → 2
 */
function countArrivingAtNextGate({
	stage,
	stageTakes,
	showRate,
	passRate,
}: {
	stage: StageCounts;
	stageTakes: CountQ;
	showRate: PercentQ;
	passRate: PercentQ;
}): number {
	const sentThisRound = Q.min(stageTakes, count(stage.waitingCount))
		.times(showRate)
		.times(passRate);
	return countPeopleExpectedToPass({ stage, showRate, passRate })
		.plus(sentThisRound)
		.roundUp()
		.toNumber();
}

/**
 * How many submissions to evaluate: while seats are left, and the technical gate wants more. Those
 * still being evaluated count as on their way, and a submission has already shown up. 5 seats, 7
 * submissions, technical takes 7:
 *   wants 14, none on their way; 14 / 60% = 24 needed → min(5 seats, 7 submissions, 24) = 5
 */
function countSubmissionsToEvaluate({
	assessment,
	technical,
	technicalTakes,
	rankableSubmissionCount,
	passRate,
}: {
	assessment: StageCounts;
	technical: StageCounts;
	technicalTakes: CountQ;
	rankableSubmissionCount: number;
	passRate: PercentQ;
}): CountQ {
	const missing = countMissingPeople({
		wanted: technicalTakes.times(CANDIDATES_PER_PLACE),
		onTheirWay: count(technical.waitingCount).plus(count(assessment.insideCount).times(passRate)),
	});
	return countTriesNeeded({
		missing,
		successChance: count(1).times(passRate),
		most: Q.min(countSeatsLeft(assessment), count(rankableSubmissionCount)),
	});
}

/** The round's rates, ready for the math. */
function readMathRates(rates: StageRates) {
	return {
		showRateByStage: {
			analysis: percent.of(rates.showRateByStage.analysis),
			screening: percent.of(rates.showRateByStage.screening),
			assessment: percent.of(rates.showRateByStage.assessment),
			technical: percent.of(rates.showRateByStage.technical),
		},
		passRateByStage: {
			analysis: percent.of(rates.passRateByStage.analysis),
			screening: percent.of(rates.passRateByStage.screening),
			assessment: percent.of(rates.passRateByStage.assessment),
		},
	};
}

/**
 * Plans the whole round, from the last stage back to the first. `rankableSubmissionCount` counts those waiting to be
 * evaluated: each has a seat spoken for and counts as in the stage, so nobody is invited for a seat
 * one of them will need. On a first round at 100 / 30 / 15 / 5, the default rates and nobody on
 * their way:
 *   technical 7, assessment 10, screening 15, analysis 34
 */
export function planRound({
	stages,
	rates,
	rankableSubmissionCount,
}: {
	stages: Record<Stage, StageCounts>;
	rates: StageRates;
	rankableSubmissionCount: number;
}): RoundPlan {
	const mathRates = readMathRates(rates);

	/** The assessment as invitations see it, with every submission waiting already in it. */
	const assessment = {
		...stages.assessment,
		takenSeatCount: count(stages.assessment.takenSeatCount)
			.plus(count(rankableSubmissionCount))
			.toNumber(),
		insideCount: count(stages.assessment.insideCount)
			.plus(count(rankableSubmissionCount))
			.toNumber(),
	};

	/** What each stage takes: technical is limited only by its seats, and each earlier one by the next. */
	const technicalTakes = countInvitationsStageCanSend({
		stage: stages.technical,
		showRate: mathRates.showRateByStage.technical,
	});
	const assessmentTakes = countCandidatesStageTakes({
		stage: assessment,
		nextStage: stages.technical,
		nextStageTakes: technicalTakes,
		showRate: mathRates.showRateByStage.assessment,
		passRate: mathRates.passRateByStage.assessment,
	});
	const screeningTakes = countCandidatesStageTakes({
		stage: stages.screening,
		nextStage: assessment,
		nextStageTakes: assessmentTakes,
		showRate: mathRates.showRateByStage.screening,
		passRate: mathRates.passRateByStage.screening,
	});
	const analysisTakes = countCandidatesStageTakes({
		stage: stages.analysis,
		nextStage: stages.screening,
		nextStageTakes: screeningTakes,
		showRate: mathRates.showRateByStage.analysis,
		passRate: mathRates.passRateByStage.analysis,
	});

	return {
		placesByStage: {
			analysis: analysisTakes.toNumber(),
			screening: screeningTakes.toNumber(),
			assessment: assessmentTakes.toNumber(),
			technical: technicalTakes.toNumber(),
		},
		evaluationCount: countSubmissionsToEvaluate({
			assessment: stages.assessment,
			technical: stages.technical,
			technicalTakes,
			rankableSubmissionCount,
			passRate: mathRates.passRateByStage.assessment,
		}).toNumber(),
		arrivingCountByGate: {
			screening: countArrivingAtNextGate({
				stage: stages.analysis,
				stageTakes: analysisTakes,
				showRate: mathRates.showRateByStage.analysis,
				passRate: mathRates.passRateByStage.analysis,
			}),
			assessment: countArrivingAtNextGate({
				stage: stages.screening,
				stageTakes: screeningTakes,
				showRate: mathRates.showRateByStage.screening,
				passRate: mathRates.passRateByStage.screening,
			}),
			technical: countArrivingAtNextGate({
				stage: assessment,
				stageTakes: assessmentTakes,
				showRate: mathRates.showRateByStage.assessment,
				passRate: mathRates.passRateByStage.assessment,
			}),
		},
		expectedSubmissionCount: count(stages.assessment.openCount)
			.times(mathRates.showRateByStage.assessment)
			.roundUp()
			.toNumber(),
	};
}
