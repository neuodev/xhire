import type { ApplicationId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import type { ApplicationIdlePhase } from "@xhire/workflows";

/**
 * Where a candidate stands in the screening interview, for development's moves to the assessment to
 * say where they are moving them from. No row means no plan could be written:
 *   no row     → screening, uninvited
 *   completed  → screening, completed
 *   expired    → screening, expired
 *   invited    → screening, invited, which the workflow does not move on from
 */
export async function readScreeningPhase(
	applicationId: ApplicationId,
): Promise<ApplicationIdlePhase> {
	const interview = await models.interviews.ofApplication({ applicationId, kind: "screening" });
	if (interview === null) return { name: "screening", sub: "uninvited" };
	return { name: "screening", sub: interview.status };
}
