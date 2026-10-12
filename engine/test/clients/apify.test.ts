import { ApplicationFailure } from "@temporalio/activity";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runActor } from "@/clients/apify";

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, body: unknown) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

beforeEach(() => {
	vi.stubEnv("APIFY_TOKEN", "apify-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("runActor", () => {
	it("runs the actor and returns its items, with the token and the input as JSON", async () => {
		const fetch = respond(200, [{ id: 1 }, { id: 2 }]);

		const items = await runActor("harvestapi/linkedin-profile-scraper", { queries: ["a"] });

		expect(items).toEqual([{ id: 1 }, { id: 2 }]);
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			"https://api.apify.com/v2/acts/harvestapi~linkedin-profile-scraper/run-sync-get-dataset-items",
		);
		expect(init).toMatchObject({
			method: "POST",
			headers: { authorization: "Bearer apify-token" },
		});
		expect(JSON.parse(String(init?.body))).toEqual({ queries: ["a"] });
	});

	it("gives up at once on a request Apify refuses, such as a bad token", async () => {
		respond(401, { error: { message: "User was not found or authentication token is not valid" } });

		const error = await runActor("harvestapi/linkedin-profile-posts", {}).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "ApifyRequestRejected" });
	});

	it("lets Temporal retry a passing failure, such as a rate limit", async () => {
		respond(429, { error: { message: "Too many requests" } });

		const error = await runActor("harvestapi/linkedin-profile-posts", {}).catch((e) => e);

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error.message).toMatch(/Apify \(harvestapi\/linkedin-profile-posts\) answered HTTP 429/);
	});
});
