import { afterEach, describe, expect, it, vi } from "vitest";

import { pull } from "@/lib/pull";

/** Answers every fetch with the body and status, and keeps the requests made. */
function answer(body: unknown, status: number) {
	const requests: Request[] = [];
	vi.stubGlobal("fetch", async (url: URL, init: RequestInit) => {
		requests.push(new Request(url, init));
		return Response.json(body, { status });
	});
	return requests;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("pull", () => {
	it("gets the token's settings from /vault, with the token as a bearer", async () => {
		const requests = answer({ env: "local", values: { APP_URL: "http://localhost:3000" } }, 200);
		const pulled = await pull({ url: "https://xhire.net", token: "xv_abc" });
		expect(pulled).toEqual({ env: "local", values: { APP_URL: "http://localhost:3000" } });
		expect(requests.at(0)?.url).toBe("https://xhire.net/vault");
		expect(requests.at(0)?.headers.get("authorization")).toBe("Bearer xv_abc");
	});

	it("throws with the vault's reason when it refuses the token", async () => {
		answer({ error: "Unknown or revoked token" }, 401);
		await expect(pull({ url: "https://xhire.net", token: "xv_old" })).rejects.toThrow(
			"The vault at https://xhire.net answered 401: Unknown or revoked token",
		);
	});

	it("throws with the whole answer when the vault gives no reason", async () => {
		answer({ message: "Internal" }, 500);
		await expect(pull({ url: "https://xhire.net", token: "xv_abc" })).rejects.toThrow(
			'answered 500: {"message":"Internal"}',
		);
	});

	it("throws on an answer that is not settings", async () => {
		answer({ env: "local", values: { APP_URL: 3000 } }, 200);
		await expect(pull({ url: "https://xhire.net", token: "xv_abc" })).rejects.toThrow();
	});
});
