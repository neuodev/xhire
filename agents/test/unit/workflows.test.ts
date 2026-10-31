import { expect, it, vi } from "vitest";

/**
 * workflows.ts imported anew, so its client is made again from the environment stubbed now, with
 * the Workflows class of the same import: a reset loads @xhire/workflows anew too.
 */
async function freshWorkflows() {
	vi.resetModules();
	const [module, client] = await Promise.all([
		import("@/workflows"),
		import("@xhire/workflows/client"),
	]);
	return { workflows: module.workflows, Workflows: client.Workflows };
}

it("reaches the engine's workflows over Temporal's HTTP API, made once", async () => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	const { workflows, Workflows } = await freshWorkflows();
	const client = workflows();
	expect(client).toBeInstanceOf(Workflows);
	expect(workflows()).toBe(client);
});

it("is not made without Temporal's settings", async () => {
	vi.stubEnv("TEMPORAL_HTTP_URL", undefined);
	vi.stubEnv("TEMPORAL_API_KEY", undefined);
	const { workflows } = await freshWorkflows();
	expect(() => workflows()).toThrow();
});
