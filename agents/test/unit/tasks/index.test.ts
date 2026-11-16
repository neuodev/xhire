/**
 * The agent's tasks by name, and the plan of the one a dispatch names: the playground's, which reads
 * nothing to prepare.
 */
import { job } from "@test/livekit";
import { DEFAULT_SETUP, PlaygroundCallIdSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { prepareTask, TASKS } from "@/tasks";
import { playground } from "@/tasks/playground";
import { screening } from "@/tasks/screening";
import { technical } from "@/tasks/technical";

describe("TASKS", () => {
	it("holds every task the agent is dispatched to, by its name", () => {
		expect(TASKS).toEqual({
			"screening-interview": screening,
			"technical-interview": technical,
			"playground-call": playground,
		});
	});
});

describe("prepareTask", () => {
	it("prepares the task the dispatch names: a playground call's, with end-call", async () => {
		const { ctx } = job({ name: "playground", people: [] });

		const plan = await prepareTask(ctx, {
			task: "playground-call",
			deployment: "main",
			callId: PlaygroundCallIdSchema.parse("5d1c8e2a-3b4f-4a6d-9c7e-1f2a3b4c5d6e"),
			locale: "en",
			voice: DEFAULT_SETUP,
			container: null,
			caller: { name: "Galal" },
		});

		expect(plan.tools.map(({ id }) => id)).toEqual(["end-call"]);
		expect(plan.instructions).toContain("on a short test call");
	});
});
