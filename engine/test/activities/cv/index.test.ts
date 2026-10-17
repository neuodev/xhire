import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { mockClef } from "@test/clef";
import { document } from "@test/cv/fixtures";
import { brief } from "@test/linkedin/fixtures";
import { pdf } from "@test/pdf";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { judgeCv, readCv } from "@/activities/cv";
import { cvQuestions, QUESTION } from "@/cv/questions";

/** The local bucket the engine reads from, as `pnpm web dev` keeps it, set before the first read. */
const { dir, put, text } = localBucket("xhire");

beforeAll(() => {
	vi.stubEnv("R2_BUCKET", "xhire");
	vi.stubEnv("R2_DIR", dir);
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cloudflare-token");
});

afterEach(() => {
	vi.restoreAllMocks();
});

afterAll(() => {
	vi.unstubAllEnvs();
});

/** A one-page CV, read. */
const cv = document("Sara Ahmed\nSenior Backend Engineer at Paymob, 2021 to 2024");

describe("readCv", () => {
	it("fetches the CV from the bucket and reads it", async () => {
		const bytes = pdf({ pages: [["Sara Ahmed", "Senior Backend Engineer"]] });
		put("cvs/user_2Z/cv.pdf", bytes);

		expect(await readCv("cvs/user_2Z/cv.pdf")).toMatchObject({
			text: "Sara Ahmed\nSenior Backend Engineer",
			pages: 1,
			bytes: bytes.byteLength,
		});
	});

	it("reads a CV that cannot be read as null", async () => {
		put("cvs/user_2Z/broken.pdf", new TextEncoder().encode("%PDF-1.4\nbroken"));

		expect(await readCv("cvs/user_2Z/broken.pdf")).toBeNull();
	});

	it("fails without retry for a key the bucket does not hold", async () => {
		const error = await readCv("cvs/user_2Z/gone.pdf").catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "CvNotFound" });
	});
});

describe("judgeCv", () => {
	it("asks Clef every question about the CV, with the job, and keeps the text in the bucket", async () => {
		const requests = mockClef({ [QUESTION.seniority]: { senior: 0.8, mid: 0.2 } });

		const { answers, prompt } = await judgeCv({
			brief,
			document: cv,
			now: Date.UTC(2026, 9, 16),
			prompt: "prompts/0b6f/cv.txt",
		});

		const read = text("prompts/0b6f/cv.txt");
		expect(prompt).toBe("prompts/0b6f/cv.txt");
		expect(requests).toEqual([
			{ model: "clef", state: read, questions: cvQuestions.render(), images: [] },
		]);
		expect(read).toContain("Senior Backend Engineer at Paymob");
		expect(read).toContain("Today's date: 2026-10-16");
		expect(answers[QUESTION.seniority]).toEqual({ senior: 0.8, mid: 0.2 });
		// A question the test does not answer: all on its first option.
		expect(answers[QUESTION.gap]).toEqual({ "no-dates": 1 });
	});
});
