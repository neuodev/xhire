import { beforeEach, describe, expect, it, vi } from "vitest";

import { serveFile } from "@/server/files";

/** What the bucket holds in each test, and whether it loses a file between its two reads. */
const bucket = vi.hoisted(() => ({
	objects: new Map<string, Uint8Array<ArrayBuffer>>(),
	losing: false,
}));

/** Next's server guard, and the Worker's bucket, which only Cloudflare has. */
vi.mock("server-only", () => ({}));
vi.mock("@opennextjs/cloudflare", () => ({
	getCloudflareContext: () => ({
		env: {
			BUCKET: {
				head: async (key: string) => {
					const bytes = bucket.objects.get(key);
					return bytes === undefined ? null : { size: bytes.length };
				},
				get: async (key: string, options: { range?: { offset: number; length: number } }) => {
					const bytes = bucket.objects.get(key);
					if (bytes === undefined || bucket.losing) return null;
					const span = options.range;
					const body =
						span === undefined ? bytes : bytes.slice(span.offset, span.offset + span.length);
					return {
						body: new Response(body).body,
						size: bytes.length,
						writeHttpMetadata: (headers: Headers) => headers.set("Content-Type", "video/mp4"),
					};
				},
			},
		},
	}),
}));

/** The file served in each test: ten bytes, 0 to 9. */
const KEY = "applications/one/interviews/technical/calls/final.mp4";

/** A request for the file, with this Range header if any. */
function requestFor(range?: string): Request {
	return new Request("https://xhire.net/video", {
		headers: range === undefined ? {} : { range },
	});
}

beforeEach(() => {
	bucket.objects.clear();
	bucket.losing = false;
	bucket.objects.set(
		KEY,
		Uint8Array.from({ length: 10 }, (_, index) => index),
	);
});

describe("serveFile", () => {
	it("answers with the whole file, as its type, never cached", async () => {
		const response = await serveFile(requestFor(), KEY);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("video/mp4");
		expect(response.headers.get("Content-Length")).toBe("10");
		expect(response.headers.get("Accept-Ranges")).toBe("bytes");
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
		expect((await response.arrayBuffer()).byteLength).toBe(10);
	});

	it("answers a range with that span", async () => {
		const response = await serveFile(requestFor("bytes=2-4"), KEY);
		expect(response.status).toBe(206);
		expect(response.headers.get("Content-Length")).toBe("3");
		expect(response.headers.get("Content-Range")).toBe("bytes 2-4/10");
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(Uint8Array.from([2, 3, 4]));
	});

	it("is not found for a key the bucket does not hold", async () => {
		expect((await serveFile(requestFor(), "missing")).status).toBe(404);
	});

	it("is not found for a file gone between its two reads", async () => {
		bucket.losing = true;
		expect((await serveFile(requestFor(), KEY)).status).toBe(404);
	});
});
