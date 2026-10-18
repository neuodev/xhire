import { session } from "@test/agent/fixtures";
import { memoryDb } from "@test/db";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { getBilling } from "@/agent/tools/billing";

beforeAll(() => {
	memoryDb();
});

describe("get-billing", () => {
	it("reads the company's credit in EGP, its spending and its latest transactions", async () => {
		const context = { session: session(), id: crypto.randomUUID() };
		await models.transactions.grant({
			orgId: context.session.orgId,
			amount: 500_000,
			actorId: context.session.userId,
			note: "Welcome credit",
		});

		const billing = await getBilling.run(context, {});

		expect(billing).toEqual({
			balance: 5_000,
			held: 0,
			available: 5_000,
			spent: [],
			transactions: [
				{
					kind: "grant",
					status: "settled",
					egp: 5_000,
					stage: null,
					jobId: null,
					at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
				},
			],
		});
	});
});
