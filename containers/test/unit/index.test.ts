/**
 * The Worker's fetch handler, called directly with the test's bindings: which route each request
 * takes, and the status it answers with. Its containers are fakes (test/setup.ts): no container
 * runtime in workerd's tests.
 */
import { env } from "cloudflare:workers";
import { readContainerByName, runtime } from "@test/container";
import { newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { describe, expect, it, vi } from "vitest";

import worker from "@/index";

/** The compute provider's request for a worker of the engine's build v1. */
const INVOKE = { namespace: "xhire", deployment: "engine-main", build_id: "v1" };

/** That request's body, as the provider sends it. */
const INVOKE_BODY = JSON.stringify(INVOKE);

/** The Durable Object every compute request lands on with a pool of one (getRandom). */
const FIRST_INSTANCE = "instance-0";

describe("fetch", () => {
	it("answers 405 to anything but POST", async () => {
		const response = await worker.fetch(buildRequest({ path: "/egress", method: "GET" }), env);
		expect(response.status).toBe(405);
	});
});

describe("POST /egress", () => {
	it("answers 403 without the agent's token", async () => {
		const requests = [
			buildRequest({ path: "/egress" }),
			buildRequest({ path: "/egress", authorization: `Basic ${env.EGRESS_TOKEN}` }),
			buildRequest({ path: "/egress", token: env.WORKER_CONTROLLER_TOKEN }),
			buildRequest({ path: "/egress", token: env.EGRESS_TOKEN.toUpperCase() }),
		];
		const responses = await Promise.all(requests.map((request) => worker.fetch(request, env)));
		expect(responses.map((response) => response.status)).toEqual([403, 403, 403, 403]);
	});

	it("answers 400 with the body's problems, for JSON that does not parse or a bad room", async () => {
		const unparsed = buildRequest({ path: "/egress", token: env.EGRESS_TOKEN, body: "{" });
		const unread = await worker.fetch(unparsed, env);
		expect(unread.status).toBe(400);
		expect(await unread.text()).toMatch(/^body: /u);

		const empty = JSON.stringify({ room: "" });
		const bad = buildRequest({ path: "/egress", token: env.EGRESS_TOKEN, body: empty });
		const refused = await worker.fetch(bad, env);
		expect(refused.status).toBe(400);
		expect(await refused.text()).toMatch(/^room: /u);
	});

	it("answers 204 once the room's Egress is up", async () => {
		const id = newRoomId();
		const body = JSON.stringify({ room: id });
		const request = buildRequest({ path: "/egress", token: env.EGRESS_TOKEN, body });
		const response = await worker.fetch(request, env);
		expect(response.status).toBe(204);
		expect(readContainerByName(env.EGRESS, id).status).toBe("healthy");
	});
});

describe("the compute provider's request", () => {
	it("answers 403 without the Worker Controller's token", async () => {
		const request = buildRequest({ path: "/", token: env.EGRESS_TOKEN, body: INVOKE_BODY });
		const response = await worker.fetch(request, env);
		expect(response.status).toBe(403);
	});

	it("answers 400 for a body that does not parse or lacks a field", async () => {
		const token = env.WORKER_CONTROLLER_TOKEN;
		const unread = await worker.fetch(buildRequest({ path: "/", token, body: "{" }), env);
		expect(unread.status).toBe(400);
		expect(await unread.text()).toMatch(/^body: /u);

		const partial = JSON.stringify({ namespace: "xhire", deployment: "engine-main" });
		const refused = await worker.fetch(buildRequest({ path: "/", token, body: partial }), env);
		expect(refused.status).toBe(400);
		expect(await refused.text()).toMatch(/^build_id: /u);
	});

	it("answers 404 for a build with no container class", async () => {
		const body = JSON.stringify({ namespace: "xhire", deployment: "engine-main", build_id: "v9" });
		const request = buildRequest({ path: "/", token: env.WORKER_CONTROLLER_TOKEN, body });
		const response = await worker.fetch(request, env);
		expect(response.status).toBe(404);
		expect(await response.text()).toBe("no container class for engine-main:v9");
	});

	it("answers 204 to a validation, starting nothing", async () => {
		const body = JSON.stringify({ ...INVOKE, validate: true });
		const request = buildRequest({ path: "/", token: env.WORKER_CONTROLLER_TOKEN, body });
		const response = await worker.fetch(request, env);
		expect(response.status).toBe(204);
		expect(readContainerByName(env.ENGINE_MAIN_V1, FIRST_INSTANCE).starts).toEqual([]);
	});

	it("answers 202 once it has started a worker of the build's deployment", async () => {
		const token = env.WORKER_CONTROLLER_TOKEN;
		const engine = await worker.fetch(buildRequest({ path: "/", token, body: INVOKE_BODY }), env);
		expect(engine.status).toBe(202);
		expect(readContainerByName(env.ENGINE_MAIN_V1, FIRST_INSTANCE).status).toBe("running");

		const body = JSON.stringify({ ...INVOKE, deployment: "engine-media" });
		const media = await worker.fetch(buildRequest({ path: "/", token, body }), env);
		expect(media.status).toBe(202);
		expect(readContainerByName(env.ENGINE_MEDIA_V1, FIRST_INSTANCE).status).toBe("running");
	});

	it("answers 202 for build v2 too, starting its own classes' workers", async () => {
		const token = env.WORKER_CONTROLLER_TOKEN;
		const bodies = ["engine-main", "engine-media"].map((deployment) =>
			JSON.stringify({ ...INVOKE, deployment, build_id: "v2" }),
		);
		const responses = await Promise.all(
			bodies.map((body) => worker.fetch(buildRequest({ path: "/", token, body }), env)),
		);
		expect(responses.map((response) => response.status)).toEqual([202, 202]);
		expect(readContainerByName(env.ENGINE_MAIN_V2, FIRST_INSTANCE).status).toBe("running");
		expect(readContainerByName(env.ENGINE_MEDIA_V2, FIRST_INSTANCE).status).toBe("running");
	});

	it("answers 202 for build v3 too, starting its own classes' workers", async () => {
		const token = env.WORKER_CONTROLLER_TOKEN;
		const bodies = ["engine-main", "engine-media"].map((deployment) =>
			JSON.stringify({ ...INVOKE, deployment, build_id: "v3" }),
		);
		const responses = await Promise.all(
			bodies.map((body) => worker.fetch(buildRequest({ path: "/", token, body }), env)),
		);
		expect(responses.map((response) => response.status)).toEqual([202, 202]);
		expect(readContainerByName(env.ENGINE_MAIN_V3, FIRST_INSTANCE).status).toBe("running");
		expect(readContainerByName(env.ENGINE_MEDIA_V3, FIRST_INSTANCE).status).toBe("running");
	});

	it("fails when the worker's container would not start", async () => {
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		runtime.failure = new Error("no capacity");
		const token = env.WORKER_CONTROLLER_TOKEN;
		const request = buildRequest({ path: "/", token, body: INVOKE_BODY });
		await expect(worker.fetch(request, env)).rejects.toThrow("no capacity");
	});
});
