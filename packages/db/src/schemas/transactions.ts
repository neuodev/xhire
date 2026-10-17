import { OrgIdSchema, STAGES, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * The credit ledger (the transactions table): every movement of an organisation's credit, in
 * signed piastres, and the balances worked out from it. The rules tying kinds, sources and
 * statuses together are in migrations/0016_transactions.sql.
 */

/** What moved the credit: bought, given free, or spent on a candidate's stage. */
export const TRANSACTION_KINDS = ["purchase", "grant", "charge"] as const;

/** Who moved it: a payment gateway, our system, or one of our admins. */
export const TRANSACTION_SOURCES = ["gateway", "system", "admin"] as const;

/** Pending until settled or cancelled; a grant is settled at once. */
export const TRANSACTION_STATUSES = ["pending", "settled", "cancelled"] as const;

/** An amount of money, in whole piastres. */
const PiastresSchema = z.number().int();

export const TransactionSchema = z.strictObject({
	id: z.uuid(),
	orgId: OrgIdSchema,
	kind: z.enum(TRANSACTION_KINDS),
	source: z.enum(TRANSACTION_SOURCES),
	status: z.enum(TRANSACTION_STATUSES),
	/** Signed: positive adds credit, negative (a charge) takes it. */
	amount: PiastresSchema,
	/** The gateway a purchase went through, and the payment's id there; null otherwise. */
	gateway: z.string().nullable(),
	gatewayReference: z.string().nullable(),
	/** The admin who gave a grant; null otherwise. */
	actorId: UserIdSchema.nullable(),
	/** Why an admin gave a grant; null otherwise. */
	note: z.string().nullable(),
	/** A charge's job and application: null for the other kinds, and once either is deleted. */
	jobId: z.uuid().nullable(),
	applicationId: z.uuid().nullable(),
	/** The stage a charge is for; null for the other kinds. */
	stage: z.enum(STAGES).nullable(),
	createdAt: z.number().int(),
	/** When it was settled or cancelled; null while pending. */
	resolvedAt: z.number().int().nullable(),
});

export type Transaction = z.infer<typeof TransactionSchema>;

/**
 * Free credit one of our admins gives an organisation: a positive amount, and why, which the
 * ledger keeps beside who gave it.
 *   { orgId, actorId, amount: 50000, note: "Pilot: first two jobs on us" }  → 500 EGP
 */
export const GrantSchema = z.strictObject({
	orgId: OrgIdSchema,
	actorId: UserIdSchema,
	amount: PiastresSchema.positive(),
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
	balance: PiastresSchema,
	held: PiastresSchema.nonnegative(),
	available: PiastresSchema,
});

export type Balance = z.infer<typeof BalanceSchema>;

/**
 * What an organisation spent on one stage of one job over a period: how many candidates went
 * through it, and what their settled charges came to, in piastres.
 *   { jobId, role: "Frontend Engineer", stage: "candidate-analysis", candidates: 150,
 *     spent: 120000 }  → 150 × 8 EGP = 1,200 EGP
 * The job is null, and its role with it, once the job is deleted.
 */
export const StageUsageSchema = z.strictObject({
	jobId: z.uuid().nullable(),
	role: z.string().nullable(),
	stage: z.enum(STAGES),
	candidates: z.number().int().positive(),
	spent: PiastresSchema.positive(),
});

export type StageUsage = z.infer<typeof StageUsageSchema>;
