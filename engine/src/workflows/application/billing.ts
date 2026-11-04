import { type ApplicationId, type Stage, safeAsync } from "@xhire/common";

import { cancelCharge, holdCharge, settleCharge } from "@/workflows/application/activities";
import { newTxId } from "@/workflows/ids";

/**
 * Runs a stage's work paid for from the organisation's credit, per candidate:
 *
 *   1. hold the stage's price (holdCharge), waiting, however long it takes, until the
 *      organisation has the credit;
 *   2. do the work;
 *   3. settle the charge once the work is done, or cancel it, freeing the credit, when the work
 *      fails, then fail as the work did.
 *
 *   await charged({ applicationId, stage: "analysis", work: () => analyze(id) });
 *
 * The charge's id comes from the workflow's own uuid4, which replays the same, so a retried
 * hold finds the charge it made.
 */
export async function charged<T>({
	applicationId,
	stage,
	work,
}: {
	applicationId: ApplicationId;
	stage: Stage;
	work: () => Promise<T>;
}): Promise<T> {
	const charge = await holdCharge({ id: newTxId(), applicationId, stage });
	const result = await safeAsync(work);
	if (result.errored()) {
		await cancelCharge(charge.id);
		throw result.error();
	}
	await settleCharge(charge.id);
	return result.unwrap();
}
