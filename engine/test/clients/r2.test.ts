import { ApplicationFailure } from "@temporalio/activity";
import { localBucket } from "@test/bucket";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getLocalObject, getRemoteObject } from "@/clients/r2";

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, body: string | Uint8Array<ArrayBuffer>) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status }));
}

/** The REST API's envelope for a failed request, with R2's error code. */
function errors(code: number, message: string): string {
	return JSON.stringify({ success: false, errors: [{ code, message }], messages: [] });
}

afterEach(() => {
	vi.restoreAllMocks();
});

const remote = { accountId: "account", token: "cloudflare-token", bucket: "xhire" };

describe("getRemoteObject", () => {
	it("fetches the object's bytes, its key's segments escaped and its slashes kept", async () => {
		const fetch = respond(200, new Uint8Array([37, 80, 68, 70]));

		const bytes = await getRemoteObject({ ...remote, key: "cvs/user_2Z/a b.pdf" });

		expect(bytes).toEqual(new Uint8Array([37, 80, 68, 70]));
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			"https://api.cloudflare.com/client/v4/accounts/account/r2/buckets/xhire/objects/cvs/user_2Z/a%20b.pdf",
		);
		expect(init).toMatchObject({ headers: { authorization: "Bearer cloudflare-token" } });
	});

	it("reads a key the bucket does not hold as null", async () => {
		respond(404, errors(10007, "The specified key does not exist."));

		expect(await getRemoteObject({ ...remote, key: "cvs/gone.pdf" })).toBeNull();
	});

	it("gives up at once on a bucket that does not exist, rather than read it as no object", async () => {
		respond(404, errors(10006, "The specified bucket does not exist."));

		const error = await getRemoteObject({ ...remote, key: "cvs/a.pdf" }).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "R2RequestRejected" });
	});

	it("gives up at once on a refused token", async () => {
		respond(403, errors(10000, "Authentication error"));

		const error = await getRemoteObject({ ...remote, key: "cvs/a.pdf" }).catch((e) => e);

		expect(error).toMatchObject({ nonRetryable: true, type: "R2RequestRejected" });
	});

	it("lets Temporal retry a passing failure, such as a 5xx", async () => {
		respond(503, "Service Unavailable");

		const error = await getRemoteObject({ ...remote, key: "cvs/a.pdf" }).catch((e) => e);

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error.message).toMatch(/R2 answered HTTP 503/);
	});
});

describe("getLocalObject", () => {
	it("reads the object's bytes from Miniflare's files", async () => {
		const { dir, put } = localBucket("xhire");
		put("cvs/user_2Z/cv.pdf", new Uint8Array([37, 80, 68, 70]));

		const bytes = await getLocalObject({ dir, bucket: "xhire", key: "cvs/user_2Z/cv.pdf" });

		expect(bytes).toEqual(new Uint8Array([37, 80, 68, 70]));
	});

	it("reads a key the bucket does not hold as null", async () => {
		const { dir, put } = localBucket("xhire");
		put("cvs/user_2Z/cv.pdf", new Uint8Array([37]));

		expect(await getLocalObject({ dir, bucket: "xhire", key: "cvs/other.pdf" })).toBeNull();
	});

	it("reads a bucket nothing was ever stored in as holding nothing", async () => {
		const dir = "/nonexistent/.wrangler/state/v3/r2";

		expect(await getLocalObject({ dir, bucket: "xhire", key: "cvs/a.pdf" })).toBeNull();
	});
});
