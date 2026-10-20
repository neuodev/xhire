import { once } from "node:events";
import { localState } from "@test/state";
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
	vi.restoreAllMocks();
});

describe("main", () => {
	it("serves the bucket its settings name, logging each request", async () => {
		vi.stubEnv("R2_DIR", localState("xhire").dir);
		vi.stubEnv("R2_BUCKET", "xhire");
		vi.stubEnv("PORT", "0");
		const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

		const { server } = await import("@/main");
		if (!server.listening) await once(server, "listening");
		const address = server.address();
		if (address === null || typeof address === "string") throw new Error("Not on a TCP port");
		const response = await fetch(`http://127.0.0.1:${address.port}/xhire`, { method: "HEAD" });
		server.close();

		expect(response.status).toBe(200);
		expect(log).toHaveBeenCalledWith(expect.stringContaining("r2dev serves"));
		expect(log).toHaveBeenCalledWith("HEAD /xhire 200");
	});

	it("logs the code it exits with", async () => {
		vi.stubEnv("R2_DIR", localState("xhire").dir);
		vi.stubEnv("R2_BUCKET", "xhire");
		vi.stubEnv("PORT", "0");
		const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

		const { server, logExit } = await import("@/main");
		server.close();
		process.off("exit", logExit);
		logExit(1);

		expect(log).toHaveBeenCalledWith("r2dev exits with code 1");
	});

	it("refuses to start without its settings", async () => {
		vi.stubEnv("R2_DIR", "");
		vi.stubEnv("R2_BUCKET", "xhire");
		vi.stubEnv("PORT", "9100");

		await expect(import("@/main")).rejects.toThrow();
	});
});
