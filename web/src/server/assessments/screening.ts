import type { ApplicationId } from "@xhire/common";
import { determineInterviewRest } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import type { ApplicationIdlePhase } from "@xhire/workflows";

/**
 * Where a candidate stands in the screening interview, for development's moves to the assessment to
 * say where they are moving them from. No row means no plan could be written, and one that ended rests
 * by its report and why it ended:
 *   no row                               → screening, uninvited
 *   completed, evaluated, covered        → screening, evaluated
 *   completed, evaluated, candidate-left → screening, abandoned
 *   completed, no report or skipped      → screening, completed
 *   dormant                              → screening, dormant
 *   invited                              → screening, invited, which the workflow does not move on from
 */
export async function readScreeningPhase(
	applicationId: ApplicationId,
): Promise<ApplicationIdlePhase> {
	const interview = await models.interviews.readByKind({ applicationId, kind: "screening" });
	if (interview === null) return { name: "screening", sub: "uninvited" };
	if (interview.status !== "completed" || interview.endReason === null)
		return { name: "screening", sub: interview.status };
	const evaluation = await models.interviews.readEvaluation(interview.id);
	const evaluated = evaluation !== null && evaluation.report.skipped === null;
	const sub = determineInterviewRest({ evaluated, reason: interview.endReason });
	return { name: "screening", sub };
}
