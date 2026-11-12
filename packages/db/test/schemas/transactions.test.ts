import { describe, expect, it } from "vitest";

import { HoldSchema, TransactionSchema } from "@/schemas/transactions";

const id = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const jobId = "7c9e6679-7425-40de-944b-e07fc1f90ae7";
const applicationId = "3e2d1c0b-8a9f-4e7d-9c6b-5a4f3e2d1c0b";
const orgId = "5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c";
const actorId = "8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a";

/** Every column empty, and when it was made: each kind below fills in what it says. */
const EMPTY = {
	id,
	orgId,
	gateway: null,
	gatewayReference: null,
	actorId: null,
	note: null,
	jobId: null,
	applicationId: null,
	stage: null,
	createdAt: 1,
	resolvedAt: 1,
};

/** Free credit from one of our admins, settled at once. */
const GRANT = {
	...EMPTY,
	kind: "grant",
	source: "admin",
	status: "settled",
	amount: 100,
	actorId,
	note: "Pilot",
};

/** Free credit from our system: no admin to name. */
const SYSTEM_GRANT = { ...GRANT, source: "system", actorId: null, note: null };

/** A held charge for a candidate's stage. */
const CHARGE = {
	...EMPTY,
	kind: "charge",
	source: "system",
	status: "pending",
	amount: -800,
	jobId,
	applicationId,
	stage: "analysis",
	resolvedAt: null,
};

/** A purchase through a gateway, waiting for its callback. */
const PURCHASE = {
	...EMPTY,
	kind: "purchase",
	source: "gateway",
	status: "pending",
	amount: 50_000,
	gateway: "paymob",
	gatewayReference: "txn_1",
	resolvedAt: null,
};

describe("TransactionSchema", () => {
	it.each([
		["a grant", GRANT],
		["a system's grant", SYSTEM_GRANT],
		["a held charge", CHARGE],
		["a settled charge", { ...CHARGE, status: "settled", resolvedAt: 2 }],
		[
			"a charge whose job and application are deleted",
			{ ...CHARGE, jobId: null, applicationId: null },
		],
		["a pending purchase", PURCHASE],
		["a cancelled purchase", { ...PURCHASE, status: "cancelled", resolvedAt: 2 }],
	])("takes %s", (_, row) => {
		expect(TransactionSchema.safeParse(row).success).toBe(true);
	});

	it.each([
		["an amount of 0", { ...GRANT, amount: 0 }, "An amount is never 0"],
		["a grant that takes credit", { ...GRANT, amount: -100 }, "A charge takes credit"],
		["a charge that adds credit", { ...CHARGE, amount: 800 }, "A charge takes credit"],
		[
			"a grant through a gateway",
			{ ...SYSTEM_GRANT, source: "gateway", gateway: "paymob", gatewayReference: "t" },
			"A purchase comes through a gateway",
		],
		[
			"a purchase with no gateway",
			{ ...PURCHASE, source: "system", gateway: null, gatewayReference: null },
			"A purchase comes through a gateway",
		],
		[
			"a charge an admin made",
			{ ...CHARGE, source: "admin", actorId, note: "x" },
			"A charge is made by our system",
		],
		["a pending grant", { ...GRANT, status: "pending", resolvedAt: null }, "A grant is settled"],
		[
			"a purchase naming no reference",
			{ ...PURCHASE, gatewayReference: null },
			"A gateway's payment names",
		],
		[
			"a grant naming a gateway",
			{ ...GRANT, gateway: "paymob", gatewayReference: "t" },
			"A gateway's payment names",
		],
		["an admin's grant with no reason", { ...GRANT, note: null }, "An admin's grant names"],
		[
			"a system's grant naming an admin and why",
			{ ...SYSTEM_GRANT, actorId, note: "Pilot" },
			"An admin's grant names",
		],
		["a charge with no stage", { ...CHARGE, stage: null }, "A charge names its stage"],
		["a grant naming a stage", { ...GRANT, stage: "analysis" }, "A charge names its stage"],
		["a grant naming a job", { ...GRANT, jobId }, "Only a charge names a job"],
		["a grant naming an application", { ...GRANT, applicationId }, "Only a charge names a job"],
		["a pending row already resolved", { ...CHARGE, resolvedAt: 2 }, "A transaction is resolved"],
		["a settled row not resolved", { ...CHARGE, status: "settled" }, "A transaction is resolved"],
	])("refuses %s", (_, row, message) => {
		const parsed = TransactionSchema.safeParse(row);

		expect(parsed.success).toBe(false);
		expect(parsed.error?.issues.map((issue) => issue.message).join()).toContain(message);
	});

	it.each([
		["a kind it does not know", { ...GRANT, kind: "refund" }],
		["a source it does not know", { ...GRANT, source: "bank" }],
		["a status it does not know", { ...GRANT, status: "held" }],
		["a stage it does not know", { ...CHARGE, stage: "offer" }],
		["a stage by its old name", { ...CHARGE, stage: "candidate-analysis" }],
		["an amount in fractions of a piastre", { ...GRANT, amount: 0.5 }],
		["anything extra", { ...GRANT, extra: 1 }],
	])("refuses %s", (_, row) => {
		expect(TransactionSchema.safeParse(row).success).toBe(false);
	});
});

describe("HoldSchema", () => {
	const hold = { id, applicationId, stage: "analysis", amount: -800 };

	it("takes a charge that takes credit", () => {
		expect(HoldSchema.parse(hold)).toEqual(hold);
	});

	it.each([
		["an amount that adds credit", { ...hold, amount: 800 }],
		["an amount of nothing", { ...hold, amount: 0 }],
		["no price, for a stage with none", { ...hold, amount: Number.NaN }],
		["a stage it does not know", { ...hold, stage: "offer" }],
		["an id that is no UUID", { ...hold, id: "1" }],
	])("refuses %s", (_, row) => {
		expect(HoldSchema.safeParse(row).success).toBe(false);
	});
});
