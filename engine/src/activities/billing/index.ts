import { ApplicationFailure } from "@temporalio/activity";
import type { ApplicationId, Stage, TransactionId } from "@xhire/common";
import { models, type Transaction } from "@xhire/db/node";

/**
 * Paying for a candidate's stage from the organisation's credit (the transactions ledger): the
 * workflow holds the stage's price before its work, then settles the charge once the work is
 * done, or cancels it to free the credit when the work fails.
 */

/**
 * Holds the stage's price from the credit of the organisation hiring, and gives the charge;
 * holding again gives the charge already made (see Transactions.hold). `id` is the workflow's,
 * the same on every attempt.
 *
 * A stage whose budget is taken gives null: filling up is normal, so the application goes back to
 * waiting for the job (see Budgets). Credit that falls short (InsufficientCredit) passes once the
 * organisation tops up, so the workflow's retry policy tries again, well spaced and without end. An
 * application that does not exist fails without retry: holding again finds nothing more.
 *
 *   room and credit    → the charge
 *   stage's cap taken  → null
 *   credit short       → InsufficientCredit, tried again
 */
export async function holdCharge({
	id,
	applicationId,
	stage,
}: {
	id: TransactionId;
	applicationId: ApplicationId;
	stage: Stage;
}): Promise<Transaction | null> {
	const charge = await models.transactions.hold({ id, applicationId, stage });
	if (charge !== null) return charge;
	const application = await models.applications.byId(applicationId);
	if (application === null)
		throw ApplicationFailure.nonRetryable(`No application ${applicationId}`, "ApplicationNotFound");
	const full = await models.budgets.isStageFull({ jobId: application.jobId, stage });
	if (full) return null;
	throw ApplicationFailure.retryable(
		`Not enough credit for ${stage} of application ${applicationId}`,
		"InsufficientCredit",
	);
}

/**
 * The stage's charge still to settle or cancel; null when none is. An interview's is held when the
 * candidate joins, outside the workflow, which finds it here:
 *   joined           → the charge
 *   never showed up  → null
 */
export async function readPendingCharge(held: {
	applicationId: ApplicationId;
	stage: Stage;
}): Promise<Transaction | null> {
	return await models.transactions.readPendingCharge(held);
}

/** Spends a held charge, its stage done; one settled or cancelled already is left as it was. */
export async function settleCharge(id: TransactionId): Promise<void> {
	await models.transactions.settle(id);
}

/** Frees a held charge's credit, its stage failed; one no longer pending is left as it was. */
export async function cancelCharge(id: TransactionId): Promise<void> {
	await models.transactions.cancel(id);
}
