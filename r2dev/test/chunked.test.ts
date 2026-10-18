import { chunks, collect } from "@test/state";
import { describe, expect, it } from "vitest";

import { chunkSize, decodeChunked, isChunked } from "@/chunked";

/** "hello world" in two signed chunks, then the last chunk and a trailing checksum. */
const SIGNED = [
	"5;chunk-signature=ab12\r\nhello\r\n",
	"6;chunk-signature=cd34\r\n world\r\n",
	"0;chunk-signature=ef56\r\n",
	"x-amz-checksum-crc32:NhCmhg==\r\n\r\n",
].join("");

describe("isChunked", () => {
	it("tells an aws-chunked body by its encoding or its streaming payload hash", () => {
		expect(isChunked({ contentEncoding: "aws-chunked" })).toBe(true);
		expect(isChunked({ contentEncoding: "gzip, aws-chunked" })).toBe(true);
		expect(isChunked({ contentSha256: "STREAMING-UNSIGNED-PAYLOAD-TRAILER" })).toBe(true);
		expect(isChunked({ contentEncoding: "gzip", contentSha256: "UNSIGNED-PAYLOAD" })).toBe(false);
		expect(isChunked({})).toBe(false);
	});
});

describe("chunkSize", () => {
	it("reads a chunk's hex size, with or without its signature", () => {
		expect(chunkSize("5;chunk-signature=ab12")).toBe(5);
		expect(chunkSize("1a")).toBe(26);
		expect(chunkSize("0")).toBe(0);
	});

	it("refuses a line that is not a size", () => {
		expect(() => chunkSize("hello")).toThrow("Not an aws-chunked size line");
		expect(() => chunkSize("")).toThrow("Not an aws-chunked size line");
	});
});

describe("decodeChunked", () => {
	it("undoes signed chunks and drops the trailer", async () => {
		expect(await collect(decodeChunked(chunks(SIGNED)))).toBe("hello world");
	});

	it("gives the same bytes however the stream is split, even one byte at a time", async () => {
		expect(await collect(decodeChunked(chunks(...SIGNED)))).toBe("hello world");
	});

	it("undoes unsigned chunks", async () => {
		expect(await collect(decodeChunked(chunks("3\r\nabc\r\n0\r\n\r\n")))).toBe("abc");
	});

	it("refuses a chunk whose bytes run past its size", async () => {
		await expect(collect(decodeChunked(chunks("3\r\nabcd\r\n0\r\n\r\n")))).rejects.toThrow(
			"An aws-chunked chunk runs past its 3 bytes",
		);
	});

	it("refuses a body that ends before its last chunk", async () => {
		await expect(collect(decodeChunked(chunks("5\r\nhel")))).rejects.toThrow(
			"The stream ended 2 bytes short",
		);
	});
});
