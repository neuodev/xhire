/** What the summaries' tests share: Haiku's answers, as each schema reads them, and a stand-in API. */
import { streamedAnswer } from "@test/claude";
import { vi } from "vitest";
import { z } from "zod";

/** A check that holds. */
const HOLDS = { rationale: "It does.", isSatisfied: true };

/** A summary's checks, each holding unless `checks` says otherwise. */
type Checks = Partial<Record<string, typeof HOLDS>>;

/** Haiku's summary, as every stage's schema reads it, with the stage's own checks. */
function buildSummary(checks: Checks) {
	return {
		jobInMyOwnWords: "A senior backend engineer for payments.",
		sourcesInMyOwnWords: "A CV with two backend roles at fintech companies.",
		reportInMyOwnWords: "Senior, same role, with measured results.",
		evidence: [
			{ quote: "Led the payments rewrite", where: "Paymob, 2022 to present", shows: "Ownership." },
		],
		summary: { en: "Backend engineer at two fintechs.", ar: "the same, in Arabic" },
		checks: {
			agrees: HOLDS,
			grounded: HOLDS,
			unmoved: HOLDS,
			hedged: HOLDS,
			matched: HOLDS,
			...checks,
		},
	};
}

/** Haiku's summary of the CV, keeping every rule unless `checks` says otherwise. */
export function cvSummary(checks: Checks = {}) {
	return buildSummary({ dated: HOLDS, ...checks });
}

/** Haiku's summary of the LinkedIn, keeping every rule unless `checks` says otherwise. */
export function linkedinSummary(checks: Checks = {}) {
	return buildSummary({ compared: HOLDS, fair: HOLDS, ...checks });
}

/** Haiku's summary of the GitHub, keeping every rule unless `checks` says otherwise. */
export function githubSummary(checks: Checks = {}) {
	return buildSummary({ focused: HOLDS, discreet: HOLDS, ...checks });
}

/** Haiku's summary of the assessment, keeping every rule unless `checks` says otherwise. */
export function assessmentSummary(checks: Checks = {}) {
	return buildSummary({ blameless: HOLDS, discreet: HOLDS, ...checks });
}

/** Haiku's summary of the screening interview, keeping every rule unless `checks` says otherwise. */
export function screeningSummary(checks: Checks = {}) {
	return buildSummary({ whole: HOLDS, substantive: HOLDS, ...checks });
}

/** Haiku's summary of the technical interview, keeping every rule unless `checks` says otherwise. */
export function technicalSummary(checks: Checks = {}) {
	return buildSummary({ whole: HOLDS, substantive: HOLDS, unguessed: HOLDS, ...checks });
}

/** What the stand-in API bills for each answer. */
const USAGE = {
	input_tokens: 9_000,
	output_tokens: 1_200,
	cache_creation_input_tokens: 0,
	cache_read_input_tokens: 0,
};

/** The tokens of each answer the stand-in API gives, as the engine counts them. */
export const HAIKU_TOKENS = {
	inputTokens: 9_000,
	outputTokens: 1_200,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
};

/** The request the client posts to the Messages API, as far as the tests read it. */
const PostedSchema = z.object({
	/** The model asked. */
	model: z.string(),
	/** The room for the answer. */
	max_tokens: z.number(),
	/** The instructions, each block with its cache mark. */
	system: z.array(z.object({ text: z.string(), cache_control: z.object({ type: z.string() }) })),
	/** The conversation so far. */
	messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
	/** How hard to think, and the schema the answer must follow. */
	output_config: z.object({
		effort: z.string(),
		format: z.object({ type: z.string(), schema: z.unknown() }),
	}),
});

/** A request posted to the Messages API. */
export type Posted = z.infer<typeof PostedSchema>;

/**
 * Stands in for the Anthropic API: the Messages API answers with `answer`, and batch msgbatch_1 has
 * ended with it. Returns the bodies posted to the Messages API, which fill as they come.
 */
export function serveHaiku(answer: object): Posted[] {
	const posted: Posted[] = [];
	const content = [{ type: "text" as const, text: JSON.stringify(answer) }];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const { pathname } = new URL(String(input));
		if (pathname === "/v1/messages") {
			posted.push(PostedSchema.parse(JSON.parse(String(init?.body))));
			return streamedAnswer({ content, stop_reason: "end_turn", usage: USAGE });
		}
		if (pathname === "/v1/messages/batches/msgbatch_1")
			return Response.json({
				id: "msgbatch_1",
				type: "message_batch",
				processing_status: "ended",
				results_url: "https://api.anthropic.com/v1/messages/batches/msgbatch_1/results",
			});
		if (pathname === "/v1/messages/batches/msgbatch_1/results") {
			const message = {
				id: "msg_1",
				type: "message",
				role: "assistant",
				model: "claude-haiku-5-5",
				content,
				stop_reason: "end_turn",
				stop_sequence: null,
				stop_details: null,
				usage: USAGE,
			};
			return new Response(
				JSON.stringify({ custom_id: "summary", result: { type: "succeeded", message } }),
			);
		}
		throw new Error(`Unexpected request to ${pathname}`);
	});
	return posted;
}

/** The message as the request sends it: one text block, the cache marked after it. */
export function sourcesMessage(message: string) {
	return {
		role: "user",
		content: [{ type: "text", text: message, cache_control: { type: "ephemeral" } }],
	};
}
