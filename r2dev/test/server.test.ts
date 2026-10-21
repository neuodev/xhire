import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { localState } from "@test/state";
import { afterEach, describe, expect, it } from "vitest";

import { Bucket } from "@/bucket";
import { s3, target } from "@/server";
import { Uploads } from "@/uploads";

const servers: Server[] = [];

afterEach(() => {
	for (const server of servers.splice(0)) server.close();
});

/** r2dev on a free port, over a fresh bucket `xhire`; returns its address. */
async function start({ dir = localState("xhire").dir } = {}): Promise<string> {
	const serve = s3({
		bucket: new Bucket({ dir, name: "xhire" }),
		name: "xhire",
		uploads: new Uploads(mkdtempSync(path.join(tmpdir(), "r2dev-uploads-"))),
	});
	const server = createServer((request, response) => void serve(request, response));
	servers.push(server);
	await new Promise<void>((resolve) => server.listen(0, resolve));
	const address = server.address();
	if (address === null || typeof address === "string") throw new Error("Not on a TCP port");
	return `http://127.0.0.1:${address.port}`;
}

/** The text between <Code> tags of an S3 error. */
async function code(response: Response): Promise<string | undefined> {
	return (await response.text()).match(/<Code>(.+)<\/Code>/u)?.at(1);
}

describe("target", () => {
	it("splits the path into the bucket and the unescaped key", () => {
		expect(target("/xhire/recordings/a%20b/audio.ogg")).toEqual({
			bucket: "xhire",
			key: "recordings/a b/audio.ogg",
		});
		expect(target("/xhire")).toEqual({ bucket: "xhire", key: "" });
		expect(target("/")).toEqual({ bucket: "", key: "" });
	});
});

describe("s3", () => {
	it("lists objects page by page, rolled up by the delimiter, as Temporal reads its archive", async () => {
		const url = await start();
		for (const key of ["temporal/history/1", "temporal/history/2", "temporal/visibility"])
			await fetch(`${url}/xhire/${key}`, { method: "PUT", body: "x" });

		const first = await (
			await fetch(`${url}/xhire?list-type=2&prefix=temporal/&delimiter=/&max-keys=1`)
		).text();
		const token = first.match(/<NextContinuationToken>(.+)<\/NextContinuationToken>/u)?.at(1);
		const second = await (
			await fetch(
				`${url}/xhire?list-type=2&prefix=temporal/&delimiter=/&continuation-token=${token}`,
			)
		).text();

		expect(first).toContain("<CommonPrefixes><Prefix>temporal/history/</Prefix></CommonPrefixes>");
		expect(first).toContain("<IsTruncated>true</IsTruncated>");
		expect(second).toContain("<Key>temporal/visibility</Key>");
		expect(second).toContain("<IsTruncated>false</IsTruncated>");
		expect(second).not.toContain("NextContinuationToken");
	});

	it("lists every key, unrolled, with no prefix and an empty delimiter", async () => {
		const url = await start();
		for (const key of ["a/1", "b"])
			await fetch(`${url}/xhire/${key}`, { method: "PUT", body: "x" });

		const all = await (await fetch(`${url}/xhire?list-type=2&delimiter=`)).text();

		expect(all).toContain("<Key>a/1</Key>");
		expect(all).toContain("<Key>b</Key>");
		expect(all).not.toContain("CommonPrefixes");
	});

	it("answers HeadBucket for its bucket, and NoSuchBucket for another", async () => {
		const url = await start();

		expect((await fetch(`${url}/xhire`, { method: "HEAD" })).status).toBe(200);
		const other = await fetch(`${url}/other/a.txt`);
		expect(other.status).toBe(404);
		expect(await code(other)).toBe("NoSuchBucket");
	});

	it("stores an object, and reads it back with its ETag and content type", async () => {
		const url = await start();

		const put = await fetch(`${url}/xhire/recordings/a/audio.ogg`, {
			method: "PUT",
			headers: { "content-type": "audio/ogg" },
			body: "hello",
		});
		const got = await fetch(`${url}/xhire/recordings/a/audio.ogg`);
		const head = await fetch(`${url}/xhire/recordings/a/audio.ogg`, { method: "HEAD" });

		expect(put.headers.get("etag")).toBe('"5d41402abc4b2a76b9719d911017c592"');
		expect(await got.text()).toBe("hello");
		expect(got.headers.get("content-type")).toBe("audio/ogg");
		expect(head.headers.get("content-length")).toBe("5");
		expect(await head.text()).toBe("");
	});

	it("sends no content type for an object stored without one", async () => {
		const url = await start();

		// fetch adds no Content-Type for raw bytes, as it does text/plain for a string.
		await fetch(`${url}/xhire/a.bin`, { method: "PUT", body: new Uint8Array([1, 2, 3]) });
		const head = await fetch(`${url}/xhire/a.bin`, { method: "HEAD" });

		expect(head.headers.get("content-type")).toBeNull();
		expect(head.headers.get("content-length")).toBe("3");
	});

	it("stores an aws-chunked body decoded", async () => {
		const url = await start();

		await fetch(`${url}/xhire/a.txt`, {
			method: "PUT",
			headers: { "x-amz-content-sha256": "STREAMING-UNSIGNED-PAYLOAD-TRAILER" },
			body: "5\r\nhello\r\n0\r\nx-amz-checksum-crc32:NhCmhg==\r\n\r\n",
		});

		expect(await (await fetch(`${url}/xhire/a.txt`)).text()).toBe("hello");
	});

	it("stores a multipart upload as one object, its parts in the listed order", async () => {
		const url = await start();
		const key = `${url}/xhire/recordings/a/camera.webm`;

		const created = await fetch(`${key}?uploads`, {
			method: "POST",
			headers: { "content-type": "video/webm" },
		});
		const uploadId = (await created.text()).match(/<UploadId>(.+)<\/UploadId>/u)?.at(1);
		await fetch(`${key}?partNumber=2&uploadId=${uploadId}`, { method: "PUT", body: " world" });
		const part = await fetch(`${key}?partNumber=1&uploadId=${uploadId}`, {
			method: "PUT",
			body: "hello",
		});
		const done = await fetch(`${key}?uploadId=${uploadId}`, {
			method: "POST",
			body: "<CompleteMultipartUpload><Part><PartNumber>1</PartNumber></Part><Part><PartNumber>2</PartNumber></Part></CompleteMultipartUpload>",
		});
		const got = await fetch(key);

		expect(part.headers.get("etag")).toBe('"5d41402abc4b2a76b9719d911017c592"');
		expect(await done.text()).toContain("<Key>recordings/a/camera.webm</Key>");
		expect(await got.text()).toBe("hello world");
		expect(got.headers.get("content-type")).toBe("video/webm");
	});

	it("aborts an upload, after which its parts are refused", async () => {
		const url = await start();
		const key = `${url}/xhire/a.webm`;
		const created = await fetch(`${key}?uploads`, { method: "POST" });
		const uploadId = (await created.text()).match(/<UploadId>(.+)<\/UploadId>/u)?.at(1);

		const aborted = await fetch(`${key}?uploadId=${uploadId}`, { method: "DELETE" });
		const late = await fetch(`${key}?partNumber=1&uploadId=${uploadId}`, {
			method: "PUT",
			body: "x",
		});

		expect(aborted.status).toBe(204);
		expect(late.status).toBe(404);
		expect(await code(late)).toBe("NoSuchUpload");
	});

	it("deletes an object, after which it is not found", async () => {
		const url = await start();
		await fetch(`${url}/xhire/a.txt`, { method: "PUT", body: "a" });

		const deleted = await fetch(`${url}/xhire/a.txt`, { method: "DELETE" });

		expect(deleted.status).toBe(204);
		expect((await fetch(`${url}/xhire/a.txt`)).status).toBe(404);
	});

	it("answers NoSuchKey for a missing object, and NotImplemented for a call it does not know", async () => {
		const url = await start();

		const missing = await fetch(`${url}/xhire/nothing`);
		const unknown = await fetch(`${url}/xhire?delete`, { method: "POST" });

		expect([missing.status, await code(missing)]).toEqual([404, "NoSuchKey"]);
		expect([unknown.status, await code(unknown)]).toEqual([501, "NotImplemented"]);
	});

	it("answers InternalError when the bucket cannot be written", async () => {
		// A file where the state's folder should be: the bucket cannot be made in it.
		const file = path.join(mkdtempSync(path.join(tmpdir(), "r2dev-")), "not-a-folder");
		writeFileSync(file, "");
		const url = await start({ dir: file });

		const put = await fetch(`${url}/xhire/a.txt`, { method: "PUT", body: "a" });

		expect([put.status, await code(put)]).toEqual([500, "InternalError"]);
	});

	// Node sends the headers with the body's first bytes, so the client sees the connection
	// close before any status: a cut-off file is never taken for a whole one.
	it("closes the connection when the object's file fails once its headers are written", async () => {
		const state = localState("xhire");
		const url = await start({ dir: state.dir });
		await fetch(`${url}/xhire/a.txt`, { method: "PUT", body: "hello" });
		for (const blob of state.blobs()) rmSync(path.join(state.dir, "xhire", "blobs", blob));

		await expect(fetch(`${url}/xhire/a.txt`)).rejects.toThrow("fetch failed");
	});
});
