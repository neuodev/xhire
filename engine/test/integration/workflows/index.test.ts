import { fileURLToPath } from "node:url";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { Worker } from "@temporalio/worker";
import { afterAll, beforeAll, expect, it } from "vitest";

import * as activities from "@/activities";
import { bundlerOptions } from "@/bundler";
import { BUILD_ID } from "@/version";
import type { ping } from "@/workflows";

const WORKFLOWS = fileURLToPath(new URL("../../../src/workflows/index.ts", import.meta.url));

/**
 * An in-process Temporal test server with a skippable clock; no real server needed. The
 * first run downloads it.
 */
let env: TestWorkflowEnvironment;

beforeAll(async () => {
	env = await TestWorkflowEnvironment.createTimeSkipping();
});

afterAll(async () => {
	await env.teardown();
});

it("runs ping end to end and answers with the build", async () => {
	const worker = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: "test",
		workflowsPath: WORKFLOWS,
		bundlerOptions,
		activities,
	});

	const reply = await worker.runUntil(
		env.client.workflow.execute<typeof ping>("ping", {
			taskQueue: "test",
			workflowId: crypto.randomUUID(),
			args: ["xhire"],
		}),
	);

	expect(reply).toBe(`pong xhire from build ${BUILD_ID}`);
});
