import { stubWorkerEnv, Worker } from "@test/worker";
import { describe, expect, it, vi } from "vitest";

import { BUILD_ID } from "@/version";

vi.mock("@temporalio/worker", () => import("@test/worker"));
vi.mock("ioredis", () => import("@test/worker"));

describe("the engine-media worker", () => {
	it("polls the engine-media queue for the video activities, one at a time", async () => {
		stubWorkerEnv();

		await import("@/media");

		expect(Worker.create).toHaveBeenCalledWith(
			expect.objectContaining({
				taskQueue: "engine-media",
				maxConcurrentActivityTaskExecutions: 1,
				activities: expect.objectContaining({
					storeSlate: expect.any(Function),
					storeUserSlate: expect.any(Function),
					planVideo: expect.any(Function),
					renderSegment: expect.any(Function),
					renderAudio: expect.any(Function),
					composeVideo: expect.any(Function),
				}),
				workerDeploymentOptions: expect.objectContaining({
					version: { deploymentName: "engine-media", buildId: BUILD_ID },
				}),
			}),
		);
	});
});
