import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { safe } from "@xhire/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
	downloadObject,
	getObject,
	listKeys,
	putJson,
	putObject,
	putText,
	readR2File,
} from "@/clients/r2";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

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

		const error = (await safe(getObject("cvs/user_2Z/cv.pdf"))).error();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "R2RequestRejected" });
	});
});

describe("downloadObject", () => {
	it("streams the object into the file", async () => {
		put("applications/0b6f/assessment/repo.bundle", new Uint8Array([1, 2, 3]));
		const file = path.join(await mkdtemp(path.join(tmpdir(), "r2-test-")), "repo.bundle");

		const key = "applications/0b6f/assessment/repo.bundle";
		expect(await downloadObject({ key, file })).toBe(true);
		expect(new Uint8Array(await readFile(file))).toEqual(new Uint8Array([1, 2, 3]));
		await rm(path.dirname(file), { recursive: true, force: true });
	});

	it("writes nothing for a key the bucket does not hold", async () => {
		const file = path.join(tmpdir(), "r2-test-missing.bundle");

		const key = "applications/0b6f/assessment/gone.bundle";
		expect(await downloadObject({ key, file })).toBe(false);
		await expect(readFile(file)).rejects.toThrow();
	});
});

describe("listKeys", () => {
	it("lists every key under the prefix, across S3's pages", async () => {
		const paged = await localBucket("xhire", { pageSize: 1 });
		paged.stubEnv();
		// The client is made once, for the first bucket: this one is reached in a fresh module.
		vi.resetModules();
		const fresh = await import("@/clients/r2");
		paged.put("calls/a/one.ogg", new Uint8Array([1]));
		paged.put("calls/a/two.ogg", new Uint8Array([2]));
		paged.put("calls/b/one.ogg", new Uint8Array([3]));

		const keys = await fresh.listKeys("calls/a/");

		stubEnv();
		expect(keys).toEqual(["calls/a/one.ogg", "calls/a/two.ogg"]);
	});

	it("lists nothing for a prefix with no keys", async () => {
		expect(await listKeys("calls/none/")).toEqual([]);
	});

	it("fails without retry when R2 refuses the request", async () => {
		fail(403);

		const listed = await safe(listKeys("calls/a/"));

		expect(listed.error()).toBeInstanceOf(ApplicationFailure);
		expect(listed.error()).toMatchObject({ type: "R2RequestRejected", nonRetryable: true });
	});
});

describe("putText", () => {
	it("stores the text under the key", async () => {
		await putText({ key: "prompts/0b6f/job.txt", text: "# Job" });

		expect(text("prompts/0b6f/job.txt")).toBe("# Job");
	});
});

describe("readR2File", () => {
	it("gives the contents of the file under the key, as a string", async () => {
		await putText({ key: "prompts/0b6f/cv.txt", text: "# Candidate's CV" });

		expect(await readR2File("prompts/0b6f/cv.txt")).toBe("# Candidate's CV");
	});

	it("gives null for no key, or a key the bucket does not hold", async () => {
		expect(await readR2File(null)).toBeNull();
		expect(await readR2File(undefined)).toBeNull();
		expect(await readR2File("prompts/0b6f/gone.txt")).toBeNull();
	});
});

describe("putJson", () => {
	it("stores the value as indented JSON, for a person to read", async () => {
		await putJson({ key: "prompts/0b6f/schema.json", value: { type: "object" } });

		expect(text("prompts/0b6f/schema.json")).toBe('{\n  "type": "object"\n}');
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
			await safe(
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
