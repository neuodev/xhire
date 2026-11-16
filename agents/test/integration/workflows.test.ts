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

it.each(["main", "preview"] as const)(
	"reaches the %s deployment's workflows over the Temporal agents/.env names",
	async (deployment) => {
		const { workflows, Workflows } = await freshWorkflows();
		expect(workflows(deployment)).toBeInstanceOf(Workflows);
	},
);

it("is not made without Temporal's settings", async () => {
	vi.stubEnv("TEMPORAL_API_KEY", "");
	const { workflows } = await freshWorkflows();
	expect(() => workflows("main")).toThrow();
});
