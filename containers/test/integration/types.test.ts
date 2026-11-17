/**
 * The bodies the Worker's routes take, as its callers send them through its public route
 * (`exports.default.fetch`): what each body's defaults start, and what each schema refuses. The
 * containers extend a fake `Container` (test/setup.ts, test/container.ts): no container runtime in
 * workerd's tests.
 */
import { env, exports } from "cloudflare:workers";
import { containerById } from "@test/container";
import { newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { times } from "remeda";
import { describe, expect, it } from "vitest";

/** The largest pool the compute provider may ask for. */
const MAX_POOL_SIZE = 64;

/** The compute provider's request for a worker of the engine's build 1.0.1, without its options. */
const INVOKE = { namespace: "xhire", deployment: "engine-main", build_id: "1.0.1" };

/** Sends the compute provider's request for `body`, with its token. */
function invoke(body: Record<string, unknown>): Promise<Response> {
	const token = env.WORKER_CONTROLLER_TOKEN;
	return exports.default.fetch(buildRequest({ path: "/", token, body: JSON.stringify(body) }));
}

/** The Durable Object ids of every engine-main-1-0-1 worker in a pool of `size`: instance-0 … */
function listPoolIds(size: number): string[] {
	return times(size, (index) => env.ENGINE_MAIN_1_0_1.idFromName(`instance-${index}`).toString());
}

describe("the compute provider's body", () => {
	it("starts a worker from a pool of one when it gives no pool size", async () => {
		expect((await invoke(INVOKE)).status).toBe(202);
		expect([...containerById.keys()]).toEqual(listPoolIds(1));
	});

	it("starts a worker from the pool it asks for, up to 64", async () => {
		expect((await invoke({ ...INVOKE, pool_size: MAX_POOL_SIZE })).status).toBe(202);
		const [started] = [...containerById.keys()];
		expect(listPoolIds(MAX_POOL_SIZE)).toContain(started);
	});

	it("is refused 400 for a pool past 64, naming the field", async () => {
		const response = await invoke({ ...INVOKE, pool_size: MAX_POOL_SIZE + 1 });
		expect(response.status).toBe(400);
		expect(await response.text()).toMatch(/^pool_size: /u);
	});
});

describe("our agent's body", () => {
	it("is refused 400 for any field but the room", async () => {
		const body = JSON.stringify({ room: newRoomId(), track: "camera" });
		const request = buildRequest({ path: "/egress", token: env.EGRESS_TOKEN, body });
		const response = await exports.default.fetch(request);
		expect(response.status).toBe(400);
		expect(containerById.size).toBe(0);
	});
});
