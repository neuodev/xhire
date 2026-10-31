import { expect, it, vi } from "vitest";

/** workflows.ts imported anew, with the Workflows class of the same import. */
async function freshWorkflows() {
	vi.resetModules();
	const [module, client] = await Promise.all([
		import("@/workflows"),
		import("@xhire/workflows/client"),
	]);
	return { workflows: module.workflows, Workflows: client.Workflows };
}

it("reaches the engine's workflows over the Temporal agents/.env names, made once", async () => {
	const { workflows, Workflows } = await freshWorkflows();
	const client = workflows();
	expect(client).toBeInstanceOf(Workflows);
	expect(workflows()).toBe(client);
});

it("is not made without Temporal's settings", async () => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "");
	const { workflows } = await freshWorkflows();
	expect(() => workflows()).toThrow();
});
