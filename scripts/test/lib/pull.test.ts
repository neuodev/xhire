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

/** The one request a pull made. */
function only(requests: Request[]): Request {
	const request = requests.at(0);
	if (request === undefined) throw new Error("the pull should have asked the vault");
	return request;
}

/** What each pull asks for, unless the test is about it. */
const asked = { url: "https://xhire.net", token: "xv_abc", workspace: null, names: ["APP_URL"] };

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("pull", () => {
	it("asks /vault for the named settings of the workspace, with the token as a bearer", async () => {
		const body = {
			env: "local",
			workspace: "agents",
			values: { LIVEKIT_URL: "ws://livekit:7880" },
		};
		const requests = answer(body, 200);
		const pulled = await pull({ ...asked, workspace: "agents", names: ["LIVEKIT_URL", "APP_URL"] });
		expect(pulled).toEqual(body);
		const request = only(requests);
		expect(request.url).toBe(
			"https://xhire.net/vault?workspace=agents&names=LIVEKIT_URL%2CAPP_URL",
		);
		expect(new URL(request.url).searchParams.get("names")).toBe("LIVEKIT_URL,APP_URL");
		expect(request.headers.get("authorization")).toBe("Bearer xv_abc");
	});

	it("asks for no workspace when it has none", async () => {
		const requests = answer({ env: "local", workspace: null, values: {} }, 200);
		await pull(asked);
		expect(new URL(only(requests).url).searchParams.has("workspace")).toBe(false);
	});

	it("throws with the vault's reason when it refuses the token", async () => {
		answer({ error: "Unknown or revoked token" }, 401);
		await expect(pull(asked)).rejects.toThrow(
			"The vault at https://xhire.net answered 401: Unknown or revoked token",
		);
	});

	it("throws with the whole answer when the vault gives no reason", async () => {
		answer({ message: "Internal" }, 500);
		await expect(pull(asked)).rejects.toThrow('answered 500: {"message":"Internal"}');
	});

	it("throws on an answer that is not settings", async () => {
		answer({ env: "local", workspace: null, values: { APP_URL: 3000 } }, 200);
		await expect(pull(asked)).rejects.toThrow();
	});
});
