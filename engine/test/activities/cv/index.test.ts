import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { pdf } from "@test/pdf";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { readCv } from "@/activities/cv";

/** The local bucket the engine reads from, as `pnpm web dev` keeps it, set before the first read. */
const { dir, put } = localBucket("xhire");

beforeAll(() => {
	vi.stubEnv("R2_BUCKET", "xhire");
	vi.stubEnv("R2_DIR", dir);
});

afterAll(() => {
	vi.unstubAllEnvs();
});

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
