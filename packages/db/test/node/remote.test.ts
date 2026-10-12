import { afterEach, describe, expect, it, vi } from "vitest";

import type { Statement } from "@/database";
import { remote } from "@/node/remote";

const credentials = { accountId: "account", databaseId: "database", token: "token" };

const ENDPOINT = "https://api.cloudflare.com/client/v4/accounts/account/d1/database/database/query";

/** One statement's result, as D1's REST API returns it. */
function result(results: unknown[], changes = 0) {
	return { results, meta: { changes, last_row_id: 7, duration: 1 }, success: true };
}

/** Answers the next request with the envelope, and returns the mock to inspect the request. */
function respond(body: object, status = 200) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

/** The JSON body of the request the mock received. */
function sent(fetch: ReturnType<typeof respond>): unknown {
	const init = fetch.mock.calls.at(0)?.at(1);
	if (typeof init !== "object" || init === null || !("body" in init)) throw new Error("no body");
	return JSON.parse(String(init.body));
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("remote", () => {
	it("runs a statement over the REST API, with the token, and returns its rows and meta", async () => {
		const fetch = respond({ success: true, errors: [], result: [result([{ id: 1 }], 1)] });

		const rows = await remote(credentials).prepare("select ?").bind(1).all();

		expect(rows).toEqual({ results: [{ id: 1 }], meta: { changes: 1, last_row_id: 7 } });
		expect(fetch.mock.calls.at(0)?.at(0)).toBe(ENDPOINT);
		expect(fetch.mock.calls.at(0)?.at(1)).toMatchObject({
			method: "POST",
			headers: { authorization: "Bearer token" },
		});
		expect(sent(fetch)).toEqual({ sql: "select ?", params: [1] });
	});

	it("sends a batch as one request, and returns each statement's rows", async () => {
		const fetch = respond({
			success: true,
			errors: [],
			result: [result([], 1), result([{ id: 2 }])],
		});
		const database = remote(credentials);

		const rows = await database.batch([
			database.prepare("insert into t values (?)").bind(2),
			database.prepare("select id from t").bind(),
		]);

		expect(rows.map(({ results }) => results)).toEqual([[], [{ id: 2 }]]);
		expect(sent(fetch)).toEqual({
			batch: [
				{ sql: "insert into t values (?)", params: [2] },
				{ sql: "select id from t", params: [] },
			],
		});
	});

	it("refuses a statement it did not prepare in a batch", async () => {
		const foreign: Statement = {
			all: async () => ({ results: [], meta: { changes: 0, last_row_id: 0 } }),
		};

		await expect(remote(credentials).batch([foreign])).rejects.toThrow(
			"A remote batch takes only statements it prepared",
		);
	});

	it("throws D1's own messages when the query fails", async () => {
		respond({ success: false, errors: [{ code: 7500, message: "no such table: t" }] }, 400);

		await expect(remote(credentials).prepare("select * from t").bind().all()).rejects.toThrow(
			"D1 query failed (HTTP 400): 7500: no such table: t",
		);
	});

	it("throws when D1 returns no result for a statement", async () => {
		respond({ success: true, errors: [], result: [] });

		await expect(remote(credentials).prepare("select 1").bind().all()).rejects.toThrow(
			"D1 returned no result for the statement",
		);
	});
});
