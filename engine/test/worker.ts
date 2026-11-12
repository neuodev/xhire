/**
 * Temporal's worker SDK and Redis, faked for tests of what starts the engine's workers, so none
 * reaches a server:
 *
 *   vi.mock("@temporalio/worker", () => import("@test/worker"));
 *   vi.mock("ioredis", () => import("@test/worker"));
 *   stubWorkerEnv();
 *   await import("@/media");
 *   expect(Worker.create).toHaveBeenCalledWith(
 *     expect.objectContaining({ taskQueue: "engine-media" }),
 *   );
 */
import type { WorkerOptions } from "@temporalio/worker";
import { vi } from "vitest";

/** The connection a worker is given. */
export const connection = { close: vi.fn(async () => undefined) };

/** Answers every connection with the fake. */
export const NativeConnection = { connect: vi.fn(async () => connection) };

/** Runs the worker: it ends at once. */
export const run = vi.fn(async () => undefined);

/** Takes the worker's options, which a test reads. */
export const Worker = { create: vi.fn(async (_options: WorkerOptions) => ({ run })) };

/** A Redis client that never connected, all that closing the payload cache needs. */
export class Redis {
	/** What ioredis says of a client that never connected. */
	status = "wait";
	/** Takes the error listener. */
	on = vi.fn();
	/** Drops the connection. */
	disconnect = vi.fn();
}

/**
 * Gives the engine the secrets a worker starts with, in production, so its database is D1 over
 * the REST API, which nothing calls until an activity runs: development's would open web's local
 * file. Temporal and Redis are the fakes above, so production's hosts are never reached.
 */
export function stubWorkerEnv(): void {
	vi.stubEnv("NODE_ENV", "production");
	vi.stubEnv("TEMPORAL_API_KEY", "key");
	vi.stubEnv("REDIS_PASSWORD", "secret");
	vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
}
