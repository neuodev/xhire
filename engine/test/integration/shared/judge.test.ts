import { localBucket } from "@test/bucket";
import { mockClef, tokens } from "@test/clef";
import { ApplicationIdSchema, type ClefQuestions, storage } from "@xhire/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { judge, readClefQuestions } from "@/shared/judge";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the text Clef reads is kept in, set before the first write. */
const { text, stubEnv } = await localBucket("xhire");

/** A request's folder for each test, of an application of its own, so none reads another's files. */
function filesOf(application: string) {
	return storage.applications.analysis.prompts.cv.files(ApplicationIdSchema.parse(application));
}

beforeAll(() => {
	stubEnv();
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
	it("asks Clef over the text, keeps what it read, the questions and its answer, and answers with the request", async () => {
		const requests = mockClef({ seniority: { senior: 0.8, mid: 0.2 } });
		const files = filesOf("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

		const judged = await judge({ files, state: "# Job", questions });

		expect(judged).toEqual({
			answers: { seniority: { senior: 0.8, mid: 0.2 } },
			prompt: files.prompt,
			request: {
				model: "clef",
				mode: "direct",
				prompt: files.prompt,
				inputTokens: tokens("# Job"),
				outputTokens: 0,
				cacheWriteTokens: 0,
				cacheReadTokens: 0,
			},
		});
		expect(text(files.prompt)).toBe("# Job");
		const asked = text(files.questions);
		if (asked === null) throw new Error("The questions were not kept");
		expect(JSON.parse(asked)).toEqual(questions);
		const response = text(files.answer);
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
		const files = filesOf("2d8b4e0a-6f3c-4e5d-9c0a-4b7f0e3d8c62");

		const judging = judge({ files, state: "# Job", questions });

		await expect(judging).rejects.toMatchObject({ type: "ClefRequestRejected" });
		expect(text(files.prompt)).toBe("# Job");
		expect(text(files.questions)).not.toBeNull();
		expect(text(files.answer)).toBeNull();
	});

	it("neither asks nor keeps anything with no question", async () => {
		const requests = mockClef();
		const files = filesOf("3e9c5f1b-7a4d-4f6e-8d1b-5c8a1f4e9d73");

		const judged = await judge({ files, state: "# Job", questions: {} });

		expect(judged).toEqual({ answers: {}, prompt: null, request: null });
		expect(text(files.prompt)).toBeNull();
		expect(text(files.questions)).toBeNull();
		expect(text(files.answer)).toBeNull();
		expect(requests).toEqual([]);
	});
});

describe("readClefQuestions", () => {
	it("reads back the questions judge kept, and nothing for a request never kept", async () => {
		mockClef({ seniority: { senior: 0.8, mid: 0.2 } });
		const files = filesOf("4fad6a2c-8b5e-4a7f-9e2c-6d9b2a5f0e84");

		expect(await readClefQuestions(files.questions)).toBeNull();

		await judge({ files, state: "# Job", questions });
		expect(await readClefQuestions(files.questions)).toEqual(questions);
	});
});
