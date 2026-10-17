import { vi } from "vitest";
import { z } from "zod";

import type { Answers } from "@/clients/clef";

/**
 * Clef, stood in for in tests. It answers every question a request asks: as the test says,
 * or, for a question the test says nothing of, all on its first option. It records each
 * request, parsed, so a test reads what was asked. It counts the input tokens it read as one
 * a character of the state (`tokens`), so a test can follow them.
 *
 *   const requests = mockClef({ gap: { none: 0.8, "6-to-12-months": 0.2 } });
 *   await judgeCv({ brief, document, now, prompt });
 *   requests.at(0)?.questions   // what judgeCv asked
 *
 * A test that stands in for other services too (Apify, a photo) answers Clef's requests
 * itself with `clefResponse`, telling them apart with `isClef`.
 */

/** A choice question as Clef takes it (@xhire/common's ClefQuestion). */
const QuestionSchema = z.strictObject({
	type: z.literal("choice"),
	instructions: z.string().min(1),
	criteria: z.record(z.string(), z.string()),
});

/** A request to Clef as the client sends it (clients/clef.ts). */
export const ClefRequestSchema = z.strictObject({
	model: z.literal("clef"),
	state: z.string(),
	questions: z.record(z.string(), QuestionSchema),
	images: z.array(z.string()),
});

export type ClefRequest = z.infer<typeof ClefRequestSchema>;

/** Whether a request goes to Clef on Workers AI. */
export function isClef(url: string): boolean {
	return url.includes("/ai/run/@cf/cloudflare/clef");
}

/** The option with the highest probability, and that probability: what Clef reports as its choice. */
function chosen(probabilities: Record<string, number>): { choice: string; confidence: number } {
	const [best] = Object.entries(probabilities).sort(([, a], [, b]) => b - a);
	if (best === undefined) throw new Error("An answer needs at least one option");
	const [choice, confidence] = best;
	return { choice, confidence };
}

/**
 * The probabilities Clef gives a question: the test's answer, checked against the question's
 * options so a typo fails the test, or all on the first option.
 */
function probabilities(
	id: string,
	criteria: Record<string, string>,
	answer: Record<string, number> | undefined,
): Record<string, number> {
	if (answer === undefined) {
		const [first] = Object.keys(criteria);
		if (first === undefined) throw new Error(`Question ${id} has no options`);
		return { [first]: 1 };
	}
	for (const option of Object.keys(answer))
		if (!Object.hasOwn(criteria, option))
			throw new Error(`Question ${id} has no option ${option} to answer`);
	return answer;
}

/**
 * Clef's response to a request's body, in Workers AI's envelope, and the request parsed:
 * every question asked is answered (see `probabilities`); answers for questions not asked are
 * left out, as Clef answers only what it is asked.
 */
export function clefResponse(
	body: unknown,
	answers: Answers = {},
): { request: ClefRequest; response: Response } {
	const request = ClefRequestSchema.parse(body);
	const answered = Object.fromEntries(
		Object.entries(request.questions).map(([id, { criteria }]) => {
			const given = probabilities(id, criteria, answers[id]);
			return [id, { type: "choice", ...chosen(given), probabilities: given }];
		}),
	);
	const usage = { input_tokens: tokens(request.state), output_tokens: 0 };
	const response = Response.json({
		success: true,
		errors: [],
		result: { model: "clef", answers: answered, usage },
	});
	return { request, response };
}

/** The input tokens the stand-in reports for a state: one a character, so tests can follow them. */
export function tokens(state: string): number {
	return state.length;
}

/**
 * Stands in for Clef on `fetch`, answering as `answers` says (see `clefResponse`); any other
 * request fails the test. Returns the requests Clef got, parsed, which fill as they come.
 * Undo it with vi.restoreAllMocks().
 */
export function mockClef(answers: Answers = {}): ClefRequest[] {
	const requests: ClefRequest[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input);
		if (!isClef(url)) throw new Error(`Unexpected request to ${url}`);
		const { request, response } = clefResponse(JSON.parse(String(init?.body)), answers);
		requests.push(request);
		return response;
	});
	return requests;
}
