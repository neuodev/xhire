/** The bodies the Worker's routes take, as their schemas parse them. */
import { describe, expect, it } from "vitest";

import { invokeRequestSchema, wakeEgressSchema } from "@/types";

/** The largest pool the compute provider may ask for. */
const MAX_POOL_SIZE = 64;

describe("wakeEgressSchema", () => {
	it("takes the room our agent is about to record", () => {
		expect(wakeEgressSchema.parse({ room: "9c1e" })).toEqual({ room: "9c1e" });
	});

	it("refuses an empty room, and any other field", () => {
		expect(wakeEgressSchema.safeParse({ room: "" }).success).toBe(false);
		expect(wakeEgressSchema.safeParse({ room: "9c1e", track: "a" }).success).toBe(false);
	});
});

describe("invokeRequestSchema", () => {
	it("reads the provider's snake_case keys as camelCase, a pool of one and no validation by default", () => {
		const parsed = invokeRequestSchema.parse({
			namespace: "xhire",
			deployment: "engine-main",
			build_id: "1.0.1",
		});
		expect(parsed).toEqual({
			namespace: "xhire",
			deployment: "engine-main",
			buildId: "1.0.1",
			poolSize: 1,
			validate: false,
		});
	});

	it("keeps the pool size and validation the provider sends", () => {
		const parsed = invokeRequestSchema.parse({
			namespace: "xhire",
			deployment: "engine-media",
			build_id: "1.0.1",
			pool_size: MAX_POOL_SIZE,
			validate: true,
		});
		expect(parsed.poolSize).toBe(MAX_POOL_SIZE);
		expect(parsed.validate).toBe(true);
	});

	it("refuses a pool of none, one past the largest, or a fraction of one", () => {
		const body = { namespace: "xhire", deployment: "engine-main", build_id: "1.0.1" };
		const sizes = [0, MAX_POOL_SIZE + 1, 1.5];
		const results = sizes.map((size) =>
			invokeRequestSchema.safeParse({ ...body, pool_size: size }),
		);
		expect(results.map((result) => result.success)).toEqual([false, false, false]);
	});

	it("refuses an empty namespace, deployment or build", () => {
		const body = { namespace: "xhire", deployment: "engine-main", build_id: "1.0.1" };
		const emptied = ["namespace", "deployment", "build_id"].map((key) => ({ ...body, [key]: "" }));
		const results = emptied.map((invalid) => invokeRequestSchema.safeParse(invalid));
		expect(results.map((result) => result.success)).toEqual([false, false, false]);
	});
});
