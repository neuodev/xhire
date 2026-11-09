import {
	ApplicationIdSchema,
	egp,
	JobIdSchema,
	OrgIdSchema,
	powerOfBase,
	STAGES,
	TransactionIdSchema,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

/**
 * The credit ledger (the transactions table): every movement of an organisation's credit, in
 * signed piastres, and the balances worked out from it. The rules tying kinds, sources and
 * statuses together are here (TRANSACTION_RULES), as the table holds no CHECK.
 */

/** What moved the credit: bought, given free, or spent on a candidate's stage. */
export const TRANSACTION_KINDS = ["purchase", "grant", "charge"] as const;

/** Who moved it: a payment gateway, our system, or one of our admins. */
export const TRANSACTION_SOURCES = ["gateway", "system", "admin"] as const;

/** Pending until settled or cancelled; a grant is settled at once. */
export const TRANSACTION_STATUSES = ["pending", "settled", "cancelled"] as const;

/**
 * The largest amount the ledger can hold exactly, either way, in pounds. Making it rounds back to the very
 * largest safe whole number: 9,007,199,254,740,991 / 100 = 90,071,992,547,409.9 → 9,007,199,254,740,991.
 */
const MOST = egp(Number.MAX_SAFE_INTEGER / powerOfBase(egp.scale));
const LEAST = egp(-Number.MAX_SAFE_INTEGER / powerOfBase(egp.scale));

/** The smallest amount above nothing, and below it: one piastre. */
const ONE_PIASTRE = egp(0.01);
const MINUS_ONE_PIASTRE = egp(-0.01);

/** An amount of money, signed, in whole piastres: -800 takes 8 EGP. */
export const AmountSchema = egp.schema({ min: LEAST, max: MOST });

/** Money that must be more than nothing: 800 is 8 EGP, 0 is refused. */
const PositiveAmountSchema = egp.schema({ min: ONE_PIASTRE, max: MOST });

/** A transaction's columns, each on its own: TransactionSchema adds what ties them together. */
export const TransactionFieldsSchema = z.strictObject({
	id: TransactionIdSchema,
	orgId: OrgIdSchema,
	kind: z.enum(TRANSACTION_KINDS),
	source: z.enum(TRANSACTION_SOURCES),
	status: z.enum(TRANSACTION_STATUSES),
	/** Signed: positive adds credit, negative (a charge) takes it. */
	amount: AmountSchema,
	/** The gateway a purchase went through, and the payment's id there; null otherwise. */
	gateway: z.string().nullable(),
	gatewayReference: z.string().nullable(),
	/** The admin who gave a grant; null otherwise. */
	actorId: UserIdSchema.nullable(),
	/** Why an admin gave a grant; null otherwise. */
	note: z.string().nullable(),
	/** A charge's job and application: null for the other kinds, and once either is deleted. */
	jobId: JobIdSchema.nullable(),
	applicationId: ApplicationIdSchema.nullable(),
	/** The stage a charge is for; null for the other kinds. */
	stage: z.enum(STAGES).nullable(),
	createdAt: z.number().int(),
	/** When it was settled or cancelled; null while pending. */
	resolvedAt: z.number().int().nullable(),
});

/** One rule a transaction must keep, and what it says when broken. */
type TransactionRule = {
	message: string;
	holds: (row: z.infer<typeof TransactionFieldsSchema>) => boolean;
};

/**
 * What ties a transaction's columns together:
 *
 *   kind      source          amount  status
 *   purchase  gateway         > 0     pending → settled | cancelled
 *   grant     admin, system   > 0     settled
 *   charge    system          < 0     pending → settled | cancelled
 */
const TRANSACTION_RULES: readonly TransactionRule[] = [
	{ message: "An amount is never 0", holds: (row) => row.amount !== 0 },
	{
		message: "A charge takes credit, and nothing else does",
		holds: (row) => (row.kind === "charge") === row.amount < 0,
	},
	{
		message: "A purchase comes through a gateway, and nothing else does",
		holds: (row) => (row.kind === "purchase") === (row.source === "gateway"),
	},
	{
		message: "A charge is made by our system",
		holds: (row) => row.kind !== "charge" || row.source === "system",
	},
	{
		message: "A grant is settled when it is made",
		holds: (row) => row.kind !== "grant" || row.status === "settled",
	},
	{
		message: "A gateway's payment names the gateway and its reference there, and only that",
		holds: (row) =>
			(row.source === "gateway") === (row.gateway !== null && row.gatewayReference !== null),
	},
	{
		message: "An admin's grant names who gave it and why, and only that",
		holds: (row) => (row.source === "admin") === (row.actorId !== null && row.note !== null),
	},
	{
		message: "A charge names its stage, and nothing else does",
		holds: (row) => (row.kind === "charge") === (row.stage !== null),
	},
	{
		message: "Only a charge names a job and an application",
		holds: (row) => row.kind === "charge" || (row.jobId === null && row.applicationId === null),
	},
	{
		message: "A transaction is resolved once it stops being pending, and not before",
		holds: (row) => (row.status === "pending") === (row.resolvedAt === null),
	},
];

/** A whole transaction, parsed on every row written and read, its columns agreeing. */
export const TransactionSchema = TransactionFieldsSchema.superRefine((row, context) => {
	for (const rule of TRANSACTION_RULES)
		if (!rule.holds(row)) context.addIssue({ code: "custom", message: rule.message });
});

export type Transaction = z.infer<typeof TransactionSchema>;

/**
 * What holding a charge writes that is not read from D1, as its organisation and job are: the amount
 * it takes is negative.
 *   { id, applicationId, stage: "analysis", amount: -800 }  → as it is
 *   { id, applicationId, stage: "analysis", amount: 800 }   → refused
 */
export const HoldSchema = z.strictObject({
	id: TransactionIdSchema,
	applicationId: ApplicationIdSchema,
	stage: z.enum(STAGES),
	amount: egp.schema({ min: LEAST, max: MINUS_ONE_PIASTRE }),
});

/**
 * Free credit one of our admins gives an organisation: a positive amount, and why, which the
 * ledger keeps beside who gave it.
 *   { orgId, actorId, amount: 50000, note: "Pilot: first two jobs on us" }  → 500 EGP
 */
export const GrantSchema = z.strictObject({
	orgId: OrgIdSchema,
	actorId: UserIdSchema,
	amount: PositiveAmountSchema,
	note: z.string().trim().min(1),
});

export type Grant = z.infer<typeof GrantSchema>;

/**
 * An organisation's credit, worked out from its ledger, in piastres:
 *   balance    what its settled rows add up to
 *   held       what its pending charges set aside
 *   available  balance - held: what a new charge can take
 */
export const BalanceSchema = z.strictObject({
	orgId: OrgIdSchema,
	balance: AmountSchema,
	held: egp.schema({ min: egp.zero, max: MOST }),
	available: AmountSchema,
});

export type Balance = z.infer<typeof BalanceSchema>;

/**
 * What an organisation spent on one stage of one job over a period: how many candidates went
 * through it, and what their settled charges came to, in piastres.
 *   { jobId, role: "Frontend Engineer", stage: "analysis", candidates: 150,
 *     spent: 120000 }  → 150 × 8 EGP = 1,200 EGP
 * The job is null, and its role with it, once the job is deleted.
 */
export const StageUsageSchema = z.strictObject({
	jobId: JobIdSchema.nullable(),
	role: z.string().nullable(),
	stage: z.enum(STAGES),
	candidates: z.number().int().positive(),
	spent: PositiveAmountSchema,
});

export type StageUsage = z.infer<typeof StageUsageSchema>;
