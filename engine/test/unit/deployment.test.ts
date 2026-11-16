import { MockActivityEnvironment } from "@temporalio/testing";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readDeploymentBucket } from "@/clients/r2";
import { config } from "@/config";
import { readCurrentDeployment } from "@/deployment";

/** Temporal's activity context, for an activity of the workflow with this id. */
function activityOf(workflowId: string): MockActivityEnvironment {
	return new MockActivityEnvironment({
		workflowExecution: { workflowId, runId: "7f3c2a10-0000-4000-8000-000000000000" },
	});
}

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("readCurrentDeployment", () => {
	it("is preview, with its bucket and address, for a preview workflow's activity in production", async () => {
		vi.stubEnv("NODE_ENV", "production");

		const read = await activityOf("preview:application-0b6f2c9e").run(async () => ({
			deployment: readCurrentDeployment(),
			bucket: readDeploymentBucket(),
			app: config.app().url,
		}));

		expect(read).toEqual({
			deployment: "preview",
			bucket: "xhire-preview",
			app: "https://p.xhire.net",
		});
	});

	it("is main, with its bucket and address, for a main workflow's activity in production", async () => {
		vi.stubEnv("NODE_ENV", "production");

		const read = await activityOf("main:job-7c9e6679").run(async () => ({
			deployment: readCurrentDeployment(),
			bucket: readDeploymentBucket(),
			app: config.app().url,
		}));

		expect(read).toEqual({ deployment: "main", bucket: "xhire", app: "https://xhire.net" });
	});

	it("throws outside any activity in production, where no deployment can be told", () => {
		vi.stubEnv("NODE_ENV", "production");

		expect(() => readCurrentDeployment()).toThrow();
	});

	it("is main on the local stack, even outside any activity", () => {
		expect(readCurrentDeployment()).toBe("main");
	});
});
