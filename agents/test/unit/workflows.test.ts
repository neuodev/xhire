import { PlaygroundCallIdSchema } from "@xhire/common";
import { expect, it, vi } from "vitest";

/** The test call whose end the workflow is told. */
const CALL_ID = PlaygroundCallIdSchema.parse("5d1c8e2a-3b4f-4a6d-9c7e-1f2a3b4c5d6e");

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

it("reaches the engine's workflows over Temporal's HTTP API", async () => {
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	const { workflows, Workflows } = await freshWorkflows();
	expect(workflows("main")).toBeInstanceOf(Workflows);
});

/**
 * Each deployment's workflows, by their id's prefix, its colon escaped in the URL:
 *   main    → /workflows/main%3Acall-playground-5d1c…/signal-with-start/call-ended
 *   preview → /workflows/preview%3Acall-playground-5d1c…/signal-with-start/call-ended
 */
it.each(["main", "preview"] as const)(
	"reaches only the %s deployment's workflows, for a call on it",
	async (deployment) => {
		vi.stubEnv("TEMPORAL_API_KEY", "jwt");
		const fetch = vi.fn(async () => new Response(JSON.stringify({ runId: "run" })));
		vi.stubGlobal("fetch", fetch);
		const { workflows } = await freshWorkflows();

		await workflows(deployment).callPlayground.end({ callId: CALL_ID });

		const url = vi.mocked(fetch).mock.calls.at(0)?.at(0);
		expect(String(url)).toMatch(
			new RegExp(
				`/workflows/${deployment}%3Acall-playground-${CALL_ID}/signal-with-start/call-ended$`,
			),
		);
	},
);

it("is not made without Temporal's settings", async () => {
	vi.stubEnv("TEMPORAL_API_KEY", undefined);
	const { workflows } = await freshWorkflows();
	expect(() => workflows("main")).toThrow();
});
