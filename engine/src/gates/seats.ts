import {
	type CountQ,
	count,
	type Egp,
	egp,
	Q,
	STAGE_PRICES,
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
export const SEATS_PER_TECHNICAL_INTERVIEW: Record<Stage, number> = {
	analysis: 20,
	screening: 6,
	assessment: 3,
	technical: 1,
};

/**
 * What one technical interview costs with every earlier seat it takes to reach it, not the interview
 * alone:
 *   20 × 8 + 6 × 60 + 3 × 12 + 1 × 220 = 776 EGP
 */
export const COST_OF_ONE_TECHNICAL_INTERVIEW = STAGES.reduce(
	(sum, stage) =>
		sum.plus(egp.fromUnits(STAGE_PRICES[stage]).times(count(SEATS_PER_TECHNICAL_INTERVIEW[stage]))),
	egp.zero,
);

/**
 * How many technical interviews each cap the recruiter set allows, one entry per cap:
 *   { assessment: 15, others null } → [5], as 15 / 3 = 5
 */
function countTechnicalInterviewsEachCapAllows(caps: StageCaps): CountQ[] {
	return STAGES.flatMap((stage) => {
		const cap = caps[stage];
		if (cap === null) return [];
		return [count(cap).div(count(SEATS_PER_TECHNICAL_INTERVIEW[stage])).roundDown()];
	});
}

/**
 * How many seats each stage has. `funds` is the available credit and what this job has already spent
 * or holds, so a job's seats do not shrink as it spends its own money:
 *   no caps, funds 5,000 EGP               → 5,000 / 776 = 6 technical interviews → 120 / 36 / 18 / 6
 *   no caps, funds 2,000 EGP               → 2,000 / 776 = 2 technical interviews → 40 / 12 / 6 / 2
 *   assessment capped at 15, funds plenty  → 15 / 3 = 5 technical interviews → 100 / 30 / 15 / 5
 *   technical capped at 20, funds plenty   → 20 technical interviews → 400 / 120 / 60 / 20
 *   every stage capped                     → the caps, whatever the funds
 */
export function countSeatsPerStage({
	caps,
	funds,
}: {
	caps: StageCaps;
	funds: Egp;
}): Record<Stage, number> {
	/** As many as the credit affords, unless a cap allows fewer: 6 affordable, assessment cap 9 → 3. */
	const technicalInterviewsAffordable = egp
		.fromUnits(funds)
		.div(COST_OF_ONE_TECHNICAL_INTERVIEW)
		.roundDown();
	const technicalInterviews = Q.min(
		technicalInterviewsAffordable,
		...countTechnicalInterviewsEachCapAllows(caps),
	);

	return byStage((stage) => {
		const cap = caps[stage];
		if (cap === null)
			return technicalInterviews.times(count(SEATS_PER_TECHNICAL_INTERVIEW[stage])).toNumber();
		return cap;
	});
}
