import { OrgIdSchema, PROVIDERS, REQUEST_MODES } from "@xhire/common";
import { z } from "zod";

/**
 * What each request to a model cost (the model_usage table): one per request, with the model,
 * its provider, the tokens it used, the prices billed then, and what that came to.
 */

/**
 * The phases models are asked in: an application's screening of its sources, its interview,
 * and the evaluation of its assessment; a recruiter's session with our agent.
 */
export const USAGE_PHASES = ["screening", "interview", "assessment", "agent"] as const;

/**
 * What a request was for, within its phase: screening's sources, GitHub's in three requests
 * of its own (picking repositories, one per repository read closely, and the pull requests);
 * the interview's plan, written before the call; one request evaluating the assessment's
 * submission, or one of its parts; one turn of the agent's, a reply or a tool call.
 */
export const USAGE_TASKS = [
	"cv",
	"linkedin",
	"github-pick",
	"github-repository",
	"github-pull-requests",
	"interview-plan",
	"assessment",
	"agent-turn",
] as const;

/** A count of tokens. */
const TokensSchema = z.number().int().nonnegative();

/** A price billed, in USD per million tokens. */
const PriceSchema = z.number().nonnegative();

export const ModelUsageSchema = z.strictObject({
	id: z.uuid(),
	/** The organisation charged for it. */
	orgId: OrgIdSchema,
	/** Null once the job is deleted: the cost stays. */
	jobId: z.uuid().nullable(),
	/** Null once the application is deleted: the cost stays. */
	applicationId: z.uuid().nullable(),
	/** The agent session it was spent in; null for the other phases, or once it is deleted. */
	sessionId: z.uuid().nullable(),
	phase: z.enum(USAGE_PHASES),
	task: z.enum(USAGE_TASKS),
	provider: z.enum(PROVIDERS),
	/** The model, by the name we call it: clef, claude-sonnet-5-5. */
	model: z.string().min(1),
	/** How the request reached the model: `batch` halves its cost, not its prices. */
	mode: z.enum(REQUEST_MODES),
	inputTokens: TokensSchema,
	outputTokens: TokensSchema,
	cacheWriteTokens: TokensSchema,
	cacheReadTokens: TokensSchema,
	/** The model's list prices when the request was made; a batch's discount is not in them. */
	inputPrice: PriceSchema,
	outputPrice: PriceSchema,
	cacheWritePrice: PriceSchema,
	cacheReadPrice: PriceSchema,
	/** What it cost, in USD: the tokens at those prices, halved for a batch (costOf). */
	costUsd: z.number().nonnegative(),
	/** The key, in the bucket, of the text the model read; null when there is none. */
	prompt: z.string().nullable(),
	createdAt: z.number().int(),
});

export type ModelUsage = z.infer<typeof ModelUsageSchema>;
