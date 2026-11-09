import { gzippedTar } from "@test/tarball";
import { newApplicationId, storage } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { respondWithHead } from "@/server/technical/head";

/** What the bucket holds in each test, by key. */
const objects = vi.hoisted(() => new Map<string, Uint8Array<ArrayBuffer>>());

/** Next's server guard, and the Worker's bucket, which only Cloudflare has. */
vi.mock("server-only", () => ({}));
vi.mock("@opennextjs/cloudflare", () => ({
	getCloudflareContext: () => ({
		env: {
			BUCKET: {
				get: async (key: string) => {
					const bytes = objects.get(key);
					if (bytes === undefined) return null;
					return { body: new Response(bytes).body, size: bytes.length };
				},
			},
		},
	}),
}));

/** The application whose repository is served. */
const APPLICATION_ID = newApplicationId();

/** Keeps a repository of these files as the application's HEAD. */
function keep(files: Readonly<Record<string, string>>) {
	objects.set(storage.applications.assessment.head(APPLICATION_ID), gzippedTar(files));
}

beforeEach(() => {
	objects.clear();
});

describe("respondWithHead", () => {
	it("answers with the archive as it is kept, never cached", async () => {
		keep({ "a.ts": "one" });
		const response = await respondWithHead(APPLICATION_ID);
		expect(response.headers.get("Content-Type")).toBe("application/gzip");
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
		expect(new Uint8Array(await response.arrayBuffer())).toEqual(gzippedTar({ "a.ts": "one" }));
	});

	it("is not found with no archive", async () => {
		expect((await respondWithHead(APPLICATION_ID)).status).toBe(404);
	});
});
