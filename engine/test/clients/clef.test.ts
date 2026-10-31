import { ApplicationFailure } from "@temporalio/activity";
import type { ClefQuestion } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ask } from "@/clients/clef";

const relevance: ClefQuestion = {
	type: "choice",
	instructions: "How close is the candidate's experience to the job?",
	criteria: { unrelated: "No role close to this one.", "same-role": "This role." },
};

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, body: unknown) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

/** Workers AI's envelope around Clef's answers. */
function answered(answers: object) {
	return {
		success: true,
		errors: [],
		result: { model: "clef", answers, usage: { input_tokens: 154, output_tokens: 0 } },
	};
}

beforeEach(() => {
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cloudflare-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("ask", () => {
	it("asks Clef on Workers AI and returns each question's probabilities, and the tokens used", async () => {
		const body = answered({
			relevance: {
				type: "choice",
				choice: "same-role",
				probabilities: { unrelated: 0.1, "same-role": 0.9 },
				confidence: 0.8,
			},
		});
		const fetch = respond(200, body);

		const asked = await ask({
			state: "# Job\n\nBackend Engineer",
			questions: { relevance },
			images: ["data:image/jpeg;base64,AAAA"],
		});

		expect(asked).toEqual({
			answers: { relevance: { unrelated: 0.1, "same-role": 0.9 } },
			tokens: { inputTokens: 154, outputTokens: 0, cacheWriteTokens: 0, cacheReadTokens: 0 },
			response: JSON.stringify(body),
		});
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			"https://api.cloudflare.com/client/v4/accounts/account/ai/run/@cf/cloudflare/clef",
		);
		expect(init).toMatchObject({ headers: { authorization: "Bearer cloudflare-token" } });
		expect(JSON.parse(String(init?.body))).toEqual({
			model: "clef",
			state: "# Job\n\nBackend Engineer",
			questions: { relevance },
			images: ["data:image/jpeg;base64,AAAA"],
		});
	});

	it("throws when Clef leaves a question unanswered", async () => {
		respond(200, answered({}));

		await expect(ask({ state: "", questions: { relevance }, images: [] })).rejects.toThrow(
			"Clef did not answer relevance",
		);
	});

	it("throws when Workers AI reports a failure in a 200", async () => {
		respond(200, { success: false, errors: [{ code: 3000, message: "failed" }], result: null });

		await expect(ask({ state: "", questions: { relevance }, images: [] })).rejects.toThrow(
			/Clef failed/,
		);
	});

	it("gives up at once on a request Clef refuses, such as one too large", async () => {
		respond(400, { success: false, errors: [{ code: 5006, message: "too many tokens" }] });

		const error = await ask({ state: "", questions: { relevance }, images: [] }).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "ClefRequestRejected" });
	});

	it("lets Temporal retry a passing failure, such as a server error", async () => {
		respond(503, { success: false, errors: [] });

		const error = await ask({ state: "", questions: { relevance }, images: [] }).catch((e) => e);

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error.message).toMatch(/Clef answered HTTP 503/);
	});
});
