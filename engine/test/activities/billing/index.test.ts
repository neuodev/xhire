import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { UserIdSchema } from "@xhire/common";
import { models, NO_CAPS } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication } from "@/activities/application";
import { cancelCharge, holdCharge, settleCharge } from "@/activities/billing";

beforeAll(() => {
	memoryDb();
});

/** The admin who gives the test organisations their credit. */
const ADMIN = UserIdSchema.parse("user_2ZhireAdmin");

/** A fresh application, its organisation given `credit` piastres. */
async function funded(credit: number) {
	const { applicationId, orgId } = await loadApplication(await application({ linkedin: null }));
	await models.transactions.grant({ orgId, actorId: ADMIN, amount: credit, note: "Test" });
	return { applicationId, orgId };
}

describe("holdCharge", () => {
	it("holds the stage's price from the organisation's credit, once however often", async () => {
		const { applicationId, orgId } = await funded(10_000);
		const args: Parameters<typeof holdCharge>[0] = {
			id: crypto.randomUUID(),
			applicationId,
			stage: "candidate-analysis",
		};

		const charge = await holdCharge(args);

		expect(await holdCharge(args)).toEqual(charge);
		expect(charge).toMatchObject({ status: "pending", amount: -800 });
		expect(await models.transactions.balance(orgId)).toMatchObject({ held: 800, available: 9_200 });
	});

	it("fails as InsufficientCredit, to be tried again, when the credit falls short", async () => {
		const { applicationId } = await funded(799);

		const failure = await holdCharge({
			id: crypto.randomUUID(),
			applicationId,
			stage: "candidate-analysis",
		}).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(ApplicationFailure);
		expect(failure).toMatchObject({ type: "InsufficientCredit", nonRetryable: false });
	});

	it("fails as BudgetReached, to be tried again, once the job took the stage's cap", async () => {
		const { applicationId, orgId } = await funded(10_000);
		const { jobId } = await loadApplication(applicationId);
		await models.budgets.set({ orgId, jobId, caps: { ...NO_CAPS, "candidate-analysis": 0 } });

		const failure = await holdCharge({
			id: crypto.randomUUID(),
			applicationId,
			stage: "candidate-analysis",
		}).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "BudgetReached", nonRetryable: false });
	});

	it("fails without retry for an application that does not exist", async () => {
		const failure = await holdCharge({
			id: crypto.randomUUID(),
			applicationId: crypto.randomUUID(),
			stage: "candidate-analysis",
		}).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "ApplicationNotFound", nonRetryable: true });
	});
});

describe("settleCharge and cancelCharge", () => {
	it("spends a settled charge", async () => {
		const { applicationId, orgId } = await funded(10_000);
		const charge = await holdCharge({
			id: crypto.randomUUID(),
			applicationId,
			stage: "candidate-analysis",
		});

		await settleCharge(charge.id);

		expect(await models.transactions.balance(orgId)).toEqual({
			orgId,
			balance: 9_200,
			held: 0,
			available: 9_200,
		});
	});

	it("frees a cancelled charge's credit", async () => {
		const { applicationId, orgId } = await funded(10_000);
		const charge = await holdCharge({
			id: crypto.randomUUID(),
			applicationId,
			stage: "candidate-analysis",
		});

		await cancelCharge(charge.id);

		expect(await models.transactions.balance(orgId)).toEqual({
			orgId,
			balance: 10_000,
			held: 0,
			available: 10_000,
		});
	});
});
