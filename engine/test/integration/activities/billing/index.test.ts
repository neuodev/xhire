import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import {
	type EgpQ,
	egp,
	newApplicationId,
	newTransactionId,
	PRICE_BY_STAGE,
	UserIdSchema,
} from "@xhire/common";
import { models, NO_CAPS } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication } from "@/activities/application";
import { cancelCharge, holdCharge, readPendingCharge, settleCharge } from "@/activities/billing";

beforeAll(() => {
	memoryDb();
});

/** The admin who gives the test organisations their credit. */
const ADMIN = UserIdSchema.parse("user_2ZhireAdmin");

/** The credit each test organisation is given: 100 EGP, 10,000 piastres. */
const CREDIT = egp(100);

/** What the analysis stage costs, in piastres: 20 EGP → 2,000. */
const PRICE = PRICE_BY_STAGE.analysis.units;

/** A fresh application, its organisation given `credit`. */
async function funded(credit: EgpQ) {
	const { applicationId, orgId } = await loadApplication(await application({ linkedin: null }));
	await models.transactions.grant({ orgId, actorId: ADMIN, amount: credit.units, note: "Test" });
	return { applicationId, orgId };
}

describe("holdCharge", () => {
	it("holds the stage's price from the organisation's credit, once however often", async () => {
		const { applicationId, orgId } = await funded(CREDIT);
		const args: Parameters<typeof holdCharge>[0] = {
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		};

		const charge = await holdCharge(args);

		expect(await holdCharge(args)).toEqual(charge);
		expect(charge).toMatchObject({ status: "pending", amount: -PRICE });
		/** 10,000 − 2,000 = 8,000 piastres left to spend. */
		expect(await models.transactions.readBalance(orgId)).toMatchObject({
			held: PRICE,
			available: CREDIT.units - PRICE,
		});
	});

	it("fails as InsufficientCredit, without retry, when the credit falls short", async () => {
		/** A piastre short of the price: 1,999 for 2,000. */
		const { applicationId } = await funded(egp((PRICE - 1) / 100));

		const failure = await holdCharge({
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		}).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(ApplicationFailure);
		expect(failure).toMatchObject({ type: "InsufficientCredit", nonRetryable: true });
	});

	it("gives null once the job took the stage's cap, as a full stage is normal", async () => {
		const { applicationId, orgId } = await funded(egp(100));
		const { jobId } = await loadApplication(applicationId);
		await models.budgets.replaceCaps({ orgId, jobId, capByStage: { ...NO_CAPS, analysis: 0 } });

		const charge = await holdCharge({ id: newTransactionId(), applicationId, stage: "analysis" });

		expect(charge).toBeNull();
	});

	it("fails without retry for an application that does not exist", async () => {
		const failure = await holdCharge({
			id: newTransactionId(),
			applicationId: newApplicationId(),
			stage: "analysis",
		}).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "ApplicationNotFound", nonRetryable: true });
	});
});

describe("readPendingCharge", () => {
	it("finds the charge held at the join, and nothing for a candidate who never joined", async () => {
		const { applicationId } = await funded(egp(100));
		const stage = "screening";

		expect(await readPendingCharge({ applicationId, stage })).toBeNull();

		const charge = await holdCharge({ id: newTransactionId(), applicationId, stage });
		expect(await readPendingCharge({ applicationId, stage })).toEqual(charge);
	});
});

describe("settleCharge and cancelCharge", () => {
	it("spends a settled charge", async () => {
		const { applicationId, orgId } = await funded(egp(100));
		const charge = await holdCharge({
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		});
		if (charge === null) throw new Error("the stage should be held");

		await settleCharge(charge.id);

		/** 10,000 − 2,000 = 8,000 piastres, spent for good. */
		expect(await models.transactions.readBalance(orgId)).toEqual({
			orgId,
			balance: CREDIT.units - PRICE,
			held: 0,
			available: CREDIT.units - PRICE,
		});
	});

	it("frees a cancelled charge's credit", async () => {
		const { applicationId, orgId } = await funded(egp(100));
		const charge = await holdCharge({
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		});
		if (charge === null) throw new Error("the stage should be held");

		await cancelCharge(charge.id);

		expect(await models.transactions.readBalance(orgId)).toEqual({
			orgId,
			balance: 10_000,
			held: 0,
			available: 10_000,
		});
	});
});
