import { chunks, collect } from "@test/state";
import { describe, expect, it } from "vitest";

import { ByteReader } from "@/reader";

describe("ByteReader", () => {
	it("reads lines and counted bytes, however the stream is split", async () => {
		for (const split of [["5\r\nhello\r\nend\r\n"], [..."5\r\nhello\r\nend\r\n"]]) {
			const reader = new ByteReader(chunks(...split));

			expect(await reader.line()).toBe("5");
			expect(await collect(reader.bytes(5))).toBe("hello");
			expect(await reader.line()).toBe("");
			expect(await reader.line()).toBe("end");
		}
	});

	it("passes bytes on as they arrive, piece by piece", async () => {
		const pieces: string[] = [];
		for await (const piece of new ByteReader(chunks("hel", "lo")).bytes(5))
			pieces.push(Buffer.from(piece).toString());

		expect(pieces).toEqual(["hel", "lo"]);
	});

	it("fails when the stream ends in a line, or short of the bytes asked for", async () => {
		await expect(new ByteReader(chunks("no line break")).line()).rejects.toThrow(
			"The stream ended in the middle of a line",
		);
		await expect(collect(new ByteReader(chunks("hel")).bytes(5))).rejects.toThrow(
			"The stream ended 2 bytes short",
		);
	});

	it("reads to the end of the stream when told to skip the rest", async () => {
		const source = chunks("a", "b", "c");
		const reader = new ByteReader(source);

		await reader.skipRest();

		expect(await source.next()).toEqual({ done: true, value: undefined });
	});
});
