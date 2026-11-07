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

/** Points the engine's settings at values that reach nothing: D1_FILE empty picks the remote D1. */
export function stubWorkerEnv(): void {
	vi.stubEnv("TEMPORAL_ADDRESS", "localhost:7233");
	vi.stubEnv("TEMPORAL_API_KEY", "key");
	vi.stubEnv("REDIS_URL", "redis://localhost:6379");
	vi.stubEnv("R2_S3_ENDPOINT", "http://localhost:9100");
	vi.stubEnv("R2_ACCESS_KEY_ID", "devkey");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
	vi.stubEnv("R2_BUCKET", "xhire");
	vi.stubEnv("D1_FILE", "");
	vi.stubEnv("D1_DATABASE_ID", "database");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "account");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "token");
}
