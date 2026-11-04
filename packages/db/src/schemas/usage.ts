import {
	ApplicationIdSchema,
	JobIdSchema,
	OrgIdSchema,
	PROVIDERS,
	REQUEST_MODES,
	SessionIdSchema,
	UsageIdSchema,
} from "@xhire/common";
import { z } from "zod";

/**
 * What each request to a model cost (the model_usage table): one per request, with the model,
 * its provider, what it used (tokens, audio, characters), the prices billed then, and what that
 * came to.
 */

/**
 * The phases models are asked in: an application's analysis of its sources, its interview,
 * and the evaluation of its assessment; a recruiter's session with our agent.
 */
export const USAGE_PHASES = ["analysis", "interview", "assessment", "agent"] as const;

/**
 * What a request was for, within its phase: analysis's sources, GitHub's in three requests
 * of its own (picking repositories, one per repository read closely, and the pull requests);
 * the interview's plan, written before the call; each request of an interview's call, to its
 * speech-to-text, Claude or text-to-speech, by the interview it is (CallTask in @xhire/common);
 * one request evaluating the screening interview once it is over, and one per half evaluating the
 * technical interview; one request evaluating the assessment's submission, or one of its parts; one
 * request summarising a stage for the recruiter, in that stage's phase; one turn of the agent's, a
 * reply or a tool call.
 */
export const USAGE_TASKS = [
	"cv",
	"linkedin",
	"github-pick",
	"github-repository",
	"github-pull-requests",
	"interview-plan",
	"screening-interview",
	"technical-interview",
	"screening-evaluation",
	"technical-evaluation",
	"assessment",
	"summary",
	"agent-turn",
] as const;

/** A count of tokens, milliseconds of audio, or characters. */
const CountSchema = z.number().int().nonnegative();

/**
 * A price billed, in USD per million tokens, per minute of audio, or per 1,000 characters
 * (Prices in @xhire/common).
 */
const PriceSchema = z.number().nonnegative();

export const ModelUsageSchema = z.strictObject({
	id: UsageIdSchema,
	/** The organisation charged for it. */
	orgId: OrgIdSchema,
	/** Null once the job is deleted: the cost stays. */
	jobId: JobIdSchema.nullable(),
	/** Null once the application is deleted: the cost stays. */
	applicationId: ApplicationIdSchema.nullable(),
	/** The agent session it was spent in; null for the other phases, or once it is deleted. */
	sessionId: SessionIdSchema.nullable(),
	phase: z.enum(USAGE_PHASES),
	task: z.enum(USAGE_TASKS),
	provider: z.enum(PROVIDERS),
	/** The model, by the name we call it: clef, claude-sonnet-5-5, elevenlabs/eleven-v4-turbo. */
	model: z.string().min(1),
	/** How the request reached the model: `batch` halves its cost, not its prices. */
	mode: z.enum(REQUEST_MODES),
	inputTokens: CountSchema,
	outputTokens: CountSchema,
	cacheWriteTokens: CountSchema,
	cacheReadTokens: CountSchema,
	/** The milliseconds of audio speech-to-text listened to; 0 for a model that reads text. */
	audioMs: CountSchema,
	/** The characters text-to-speech spoke; 0 for a model that reads text. */
	characters: CountSchema,
	/** The model's list prices when the request was made; a batch's discount is not in them. */
	inputPrice: PriceSchema,
	outputPrice: PriceSchema,
	cacheWritePrice: PriceSchema,
	cacheReadPrice: PriceSchema,
	audioPrice: PriceSchema,
	characterPrice: PriceSchema,
	/** What it cost, in USD: everything it used at those prices, halved for a batch (costOf). */
	costUsd: z.number().nonnegative(),
	/** The key, in the bucket, of the text the model read; null when there is none. */
	prompt: z.string().nullable(),
	createdAt: z.number().int(),
});

export type ModelUsage = z.infer<typeof ModelUsageSchema>;
