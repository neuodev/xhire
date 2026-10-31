import { localBucket } from "@test/bucket";
import { mockClef, tokens } from "@test/clef";
import type { ClefQuestions } from "@xhire/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { judge } from "@/activities/screening/judge";

/** The local bucket the text Clef reads is kept in, set before the first write. */
const { text, stubEnv } = await localBucket("xhire");

beforeAll(() => {
	stubEnv();
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cloudflare-token");
});

afterEach(() => {
	vi.restoreAllMocks();
});

afterAll(() => {
	vi.unstubAllEnvs();
});

const questions: ClefQuestions = {
	seniority: {
		type: "choice",
		instructions: "What seniority does the work show?",
		criteria: { mid: "Mid.", senior: "Senior." },
	},
};

describe("judge", () => {
	it("asks Clef over the text, keeps what it read and answered, and answers with the request", async () => {
		const requests = mockClef({ seniority: { senior: 0.8, mid: 0.2 } });

		const judged = await judge({ prompt: "prompts/0b6f/cv.txt", state: "# Job", questions });

		expect(judged).toEqual({
			answers: { seniority: { senior: 0.8, mid: 0.2 } },
			prompt: "prompts/0b6f/cv.txt",
			request: {
				model: "clef",
				mode: "direct",
				prompt: "prompts/0b6f/cv.txt",
				inputTokens: tokens("# Job"),
				outputTokens: 0,
				cacheWriteTokens: 0,
				cacheReadTokens: 0,
			},
		});
		expect(text("prompts/0b6f/cv.txt")).toBe("# Job");
		const schema = text("prompts/0b6f/cv.schema.json");
		if (schema === null) throw new Error("The questions were not kept");
		expect(JSON.parse(schema)).toEqual(questions);
		const response = text("prompts/0b6f/cv.json");
		if (response === null) throw new Error("Clef's response was not kept");
		expect(JSON.parse(response)).toMatchObject({
			result: { answers: { seniority: { choice: "senior", probabilities: { senior: 0.8 } } } },
		});
		expect(requests).toEqual([{ model: "clef", state: "# Job", questions, images: [] }]);
	});

	it("keeps the text and the questions even when Clef fails, for debugging", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json({ success: false, errors: [{ message: "Bad input" }] }, { status: 400 }),
		);

		const judging = judge({ prompt: "prompts/0b6f/failed.txt", state: "# Job", questions });

		await expect(judging).rejects.toMatchObject({ type: "ClefRequestRejected" });
		expect(text("prompts/0b6f/failed.txt")).toBe("# Job");
		expect(text("prompts/0b6f/failed.schema.json")).not.toBeNull();
		expect(text("prompts/0b6f/failed.json")).toBeNull();
	});

	it("neither asks nor keeps anything with no question", async () => {
		const requests = mockClef();

		const judged = await judge({ prompt: "prompts/0b6f/none.txt", state: "# Job", questions: {} });

		expect(judged).toEqual({ answers: {}, prompt: null, request: null });
		expect(text("prompts/0b6f/none.txt")).toBeNull();
		expect(text("prompts/0b6f/none.schema.json")).toBeNull();
		expect(text("prompts/0b6f/none.json")).toBeNull();
		expect(requests).toEqual([]);
	});
});
