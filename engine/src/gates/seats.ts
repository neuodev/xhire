import {
	type CountQ,
	count,
	type Egp,
	egp,
	PRICE_BY_STAGE,
	Q,
	STAGES,
	type Stage,
	type StageCaps,
} from "@xhire/common";
import { byStage } from "@xhire/db/schemas";

/**
 * How many seats each stage has. A cap the recruiter set is that stage's seats. A stage with none
 * takes its seats from a healthy ratio, as many technical interviews as the money and the caps allow,
 * so an open budget still has a shape. See docs/job/gates.md.
 */

/** The healthy shape of a funnel: the seats each stage has for one technical interview. */
export const SEATS_PER_TECHNICAL_INTERVIEW: Record<Stage, CountQ> = {
	analysis: count(20),
	screening: count(6),
	assessment: count(3),
	technical: count(1),
};

/**
 * What one technical interview costs with every earlier seat it takes to reach it, not the interview
 * alone:
 *   20 × 20 + 6 × 60 + 3 × 35 + 1 × 220 = 1,085 EGP
 */
export const COST_OF_ONE_TECHNICAL_INTERVIEW = STAGES.reduce(
	(sum, stage) => sum.plus(PRICE_BY_STAGE[stage].times(SEATS_PER_TECHNICAL_INTERVIEW[stage])),
	egp.zero,
);

/**
 * What the job's seats are worked out from: the credit still available, and what this job has already
 * spent or holds, so its seats do not shrink as it spends its own money:
 *   available 3,000 EGP, 10 analysis and 2 screening charged → 3,000 + 10 × 20 + 2 × 60 = 3,320 EGP
 */
export function sumFunds({
	available,
	chargedCountByStage,
}: {
	available: Egp;
	/** How many candidates each stage has charged, not money: 10 analysis at 20 EGP is 10. */
	chargedCountByStage: Record<Stage, number>;
}): Egp {
	const spent = STAGES.map((stage) =>
		PRICE_BY_STAGE[stage].times(count(chargedCountByStage[stage])),
	);
	return Q.sum(egp.of(available), ...spent).units;
}

/**
 * How many technical interviews each cap the recruiter set allows, one entry per cap:
 *   { assessment: 15, others null } → [5], as 15 / 3 = 5
 */
function countTechnicalInterviewsEachCapAllows(capByStage: StageCaps): CountQ[] {
	return STAGES.flatMap((stage) => {
		const cap = capByStage[stage];
		if (cap === null) return [];
		return [count(cap).div(SEATS_PER_TECHNICAL_INTERVIEW[stage]).roundDown()];
	});
}

/**
 * How many seats each stage has. `funds` is the available credit and what this job has already spent
 * or holds, so a job's seats do not shrink as it spends its own money:
 *   no caps, funds 5,000 EGP               → 5,000 / 1,085 = 4 technical interviews → 80 / 24 / 12 / 4
 *   no caps, funds 2,500 EGP               → 2,500 / 1,085 = 2 technical interviews → 40 / 12 / 6 / 2
 *   assessment capped at 15, funds plenty  → 15 / 3 = 5 technical interviews → 100 / 30 / 15 / 5
 *   technical capped at 20, funds plenty   → 20 technical interviews → 400 / 120 / 60 / 20
 *   every stage capped                     → the caps, whatever the funds
 */
export function countSeatsPerStage({
	capByStage,
	funds,
}: {
	capByStage: StageCaps;
	funds: Egp;
}): Record<Stage, number> {
	/** As many as the credit affords, unless a cap allows fewer: 6 affordable, assessment cap 9 → 3. */
	const technicalInterviewsAffordable = egp
		.of(funds)
		.div(COST_OF_ONE_TECHNICAL_INTERVIEW)
		.roundDown();
	const technicalInterviews = Q.min(
		technicalInterviewsAffordable,
		...countTechnicalInterviewsEachCapAllows(capByStage),
	);

	return byStage((stage) => {
		const cap = capByStage[stage];
		if (cap === null)
			return technicalInterviews.times(SEATS_PER_TECHNICAL_INTERVIEW[stage]).toNumber();
		return cap;
	});
}
