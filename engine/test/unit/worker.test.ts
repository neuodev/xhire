import { stubWorkerEnv, Worker } from "@test/worker";
import { describe, expect, it, vi } from "vitest";

import { BUILD_ID } from "@/version";

vi.mock("@temporalio/worker", () => import("@test/worker"));
vi.mock("ioredis", () => import("@test/worker"));

describe("the engine worker", () => {
	it("polls the main queue for the workflows, leaving the video activities out", async () => {
		stubWorkerEnv();

		await import("@/worker");

		expect(Worker.create).toHaveBeenCalledWith(
			expect.objectContaining({
				taskQueue: "main",
				workflowsPath: expect.any(String),
				activities: expect.not.objectContaining({ planVideo: expect.any(Function) }),
				workerDeploymentOptions: expect.objectContaining({
					version: { deploymentName: "engine-main", buildId: BUILD_ID },
				}),
			}),
		);
	});
});
