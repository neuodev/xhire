import { GetObjectCommand, NoSuchKey, PutObjectCommand } from "@aws-sdk/client-s3";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getObject, putObject } from "@/bucket";

/** R2's S3 API, faked: how the client is made, and what it is sent. */
const s3 = vi.hoisted(() => ({ made: vi.fn(), send: vi.fn() }));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("@aws-sdk/client-s3")>();
	class S3Client {
		constructor(settings: unknown) {
			s3.made(settings);
		}
		send = s3.send;
	}
	return { ...sdk, S3Client };
});

/**
 * The bucket's settings, read once at the first write and kept for the file's other tests: the
 * module is imported once, since a fresh import would load the S3 client unfaked.
 */
beforeEach(() => {
	vi.stubEnv("R2_S3_ENDPOINT", "http://localhost:9100");
	vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
	vi.stubEnv("R2_BUCKET", "xhire");
	s3.send.mockResolvedValue({});
});

/** Runs first: the client is made at the first write, and kept for every write after. */
it("reaches the bucket path style, as r2dev needs, with one client for every write", async () => {
	await putObject({ key: "a.json", body: "1", contentType: "application/json" });
	await putObject({ key: "b.json", body: "2", contentType: "application/json" });
	expect(s3.made).toHaveBeenCalledTimes(1);
	expect(s3.made).toHaveBeenCalledWith({
		region: "auto",
		endpoint: "http://localhost:9100",
		forcePathStyle: true,
		credentials: { accessKeyId: "devkey", secretAccessKey: "secret" },
	});
});

it("stores a file under its key, with its content type", async () => {
	await putObject({
		key: "applications/0b6f/transcript.json",
		body: "{}",
		contentType: "application/json",
	});
	expect(s3.send).toHaveBeenCalledWith(expect.any(PutObjectCommand));
	expect(s3.send).toHaveBeenCalledWith(
		expect.objectContaining({
			input: {
				Bucket: "xhire",
				Key: "applications/0b6f/transcript.json",
				Body: "{}",
				ContentType: "application/json",
			},
		}),
	);
});

it("fails as R2 does", async () => {
	s3.send.mockRejectedValueOnce(new Error("AccessDenied"));
	await expect(
		putObject({ key: "a.json", body: "1", contentType: "application/json" }),
	).rejects.toThrow("AccessDenied");
});

describe("getObject", () => {
	it("reads the bytes stored under a key", async () => {
		const bytes = new Uint8Array([1, 2, 3]);
		s3.send.mockResolvedValueOnce({ Body: { transformToByteArray: async () => bytes } });

		expect(await getObject("a.tar.gz")).toEqual(bytes);
		expect(s3.send).toHaveBeenLastCalledWith(expect.any(GetObjectCommand));
	});

	it("gives null when nothing is stored there", async () => {
		s3.send.mockRejectedValueOnce(new NoSuchKey({ message: "gone", $metadata: {} }));

		expect(await getObject("a.tar.gz")).toBeNull();
	});

	it("fails on anything else, an answer with no body among it", async () => {
		s3.send.mockRejectedValueOnce(new Error("AccessDenied"));
		await expect(getObject("a.tar.gz")).rejects.toThrow("AccessDenied");

		s3.send.mockResolvedValueOnce({});
		await expect(getObject("a.tar.gz")).rejects.toThrow("no body");
	});
});
