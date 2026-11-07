import { connection, run, stubWorkerEnv, Worker } from "@test/worker";
import { safe } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { runWorker } from "@/runner";
import { BUILD_ID } from "@/version";

vi.mock("@temporalio/worker", () => import("@test/worker"));
vi.mock("ioredis", () => import("@test/worker"));

beforeEach(() => {
	vi.clearAllMocks();
	stubWorkerEnv();
});

describe("runWorker", () => {
	it("pins the worker to its deployment and the image's build", async () => {
		await runWorker({ deployment: "engine-media", taskQueue: "engine-media" });

		expect(Worker.create).toHaveBeenCalledWith(
			expect.objectContaining({
				namespace: "default",
				taskQueue: "engine-media",
				workerDeploymentOptions: {
					useWorkerVersioning: true,
					version: { deploymentName: "engine-media", buildId: BUILD_ID },
					defaultVersioningBehavior: "PINNED",
				},
			}),
		);
		expect(run).toHaveBeenCalledOnce();
		expect(connection.close).toHaveBeenCalledOnce();
	});

	it("closes the connection when the worker fails, and rethrows", async () => {
		run.mockRejectedValueOnce(new Error("lost"));

		const ran = await safe(runWorker({ deployment: "engine-media", taskQueue: "engine-media" }));

		expect(ran.error()?.message).toBe("lost");
		expect(connection.close).toHaveBeenCalledOnce();
	});
});
