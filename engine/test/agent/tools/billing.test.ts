import { session } from "@test/agent/fixtures";
import { memoryDb } from "@test/db";
import { egp } from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { getBilling, listTransactions } from "@/agent/tools/billing";

beforeAll(() => {
	memoryDb();
});

/** A recruiter's session in an organisation given `grants` welcome credits of 5,000 EGP each. */
async function granted(grants: number) {
	const context = { session: session(), id: crypto.randomUUID() };
	for (let at = 0; at < grants; at++)
		await models.transactions.grant({
			orgId: context.session.orgId,
			amount: egp(5_000).units,
			actorId: context.session.userId,
			note: "Welcome credit",
		});
	return context;
}

describe("get-billing", () => {
	it("reads the company's credit in EGP and its spending, not its transactions", async () => {
		const context = await granted(1);

		const { output } = await getBilling.run(context, {});

		expect(output).toEqual({ balance: 5_000, held: 0, available: 5_000, spent: [] });
	});
});

describe("list-transactions", () => {
	it("lists the transactions in EGP, a page at a time, the latest first", async () => {
		const context = await granted(21);

		const first = (await listTransactions.run(context, {})).output;
		if (first.next === null) throw new Error("21 transactions should take two pages");
		const second = (await listTransactions.run(context, { after: first.next })).output;

		expect(first.transactions).toHaveLength(20);
		expect(first.transactions.at(0)).toEqual({
			kind: "grant",
			status: "settled",
			egp: 5_000,
			stage: null,
			jobId: null,
			at: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
		});
		expect(second).toMatchObject({ next: null });
		expect(second.transactions).toHaveLength(1);
	});
});
