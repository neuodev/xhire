import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { safePromise } from "@xhire/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { getObject, putObject } from "@/clients/r2";

/** The bucket the client reaches over S3, set before the first request. */
const { put, text, stubEnv, fail } = await localBucket("xhire");

beforeAll(stubEnv);

afterEach(() => {
	fail(null);
});

afterAll(() => {
	vi.unstubAllEnvs();
});

describe("getObject", () => {
	it("reads the object's bytes, its key's slashes kept and its spaces escaped", async () => {
		put("cvs/user_2Z/a b.pdf", new Uint8Array([37, 80, 68, 70]));

		expect(await getObject("cvs/user_2Z/a b.pdf")).toEqual(new Uint8Array([37, 80, 68, 70]));
	});

	it("reads a key the bucket does not hold as null", async () => {
		expect(await getObject("cvs/user_2Z/gone.pdf")).toBeNull();
	});

	it("fails without retry when R2 refuses the request", async () => {
		fail(403);

		const error = (await safePromise(getObject("cvs/user_2Z/cv.pdf"))).error();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "R2RequestRejected" });
	});
});

describe("putObject", () => {
	it("stores the object under the key, replacing any there", async () => {
		const encoder = new TextEncoder();

		await putObject({
			key: "prompts/0b6f/cv.txt",
			bytes: encoder.encode("# Job"),
			contentType: "text/plain",
		});
		await putObject({
			key: "prompts/0b6f/cv.txt",
			bytes: encoder.encode("# Job, again"),
			contentType: "text/plain",
		});

		expect(text("prompts/0b6f/cv.txt")).toBe("# Job, again");
	});

	it("fails without retry when R2 refuses the request", async () => {
		fail(403);

		const error = (
			await safePromise(
				putObject({
					key: "prompts/0b6f/cv.txt",
					bytes: new Uint8Array(1),
					contentType: "text/plain",
				}),
			)
		).error();

		expect(error).toMatchObject({ nonRetryable: true, type: "R2RequestRejected" });
	});
});
