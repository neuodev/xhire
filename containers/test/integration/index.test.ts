/**
 * The Worker's public route, as our agent and Temporal's Worker Controller reach it
 * (`exports.default.fetch`): every status it answers, and the containers each request wakes. The
 * containers extend a fake `Container` (test/setup.ts, test/container.ts): no container runtime in
 * workerd's tests.
 */
import { env, exports } from "cloudflare:workers";
import { readContainerByName } from "@test/container";
import { newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { describe, expect, it } from "vitest";

/** The compute provider's request for a worker of the engine's build v1. */
const INVOKE = { namespace: "xhire", deployment: "engine-main", build_id: "v1" };

/** The Durable Object every compute request lands on with a pool of one (getRandom). */
const FIRST_INSTANCE = "instance-0";

/** Sends `request` to the Worker, as its callers do. */
function send(request: Request): Promise<Response> {
	return exports.default.fetch(request);
}

/** Our agent's POST /egress for `body`, with its token. */
function wakeEgress(body: string): Request {
	return buildRequest({ path: "/egress", token: env.EGRESS_TOKEN, body });
}

/** The compute provider's request for `body`, with its token. */
function invoke(body: string): Request {
	return buildRequest({ path: "/", token: env.WORKER_CONTROLLER_TOKEN, body });
}

describe("the Worker's route", () => {
	it("answers 405 to anything but POST, on either path", async () => {
		const requests = [
			buildRequest({ path: "/egress", method: "GET", token: env.EGRESS_TOKEN }),
			buildRequest({ path: "/", method: "PUT", token: env.WORKER_CONTROLLER_TOKEN }),
		];
		const responses = await Promise.all(requests.map(send));
		expect(responses.map((response) => response.status)).toEqual([405, 405]);
	});
});

describe("our agent waking an interview's Egress", () => {
	it("is refused 403 with the Worker Controller's token, or none", async () => {
		const body = JSON.stringify({ room: newRoomId() });
		const requests = [
			buildRequest({ path: "/egress", token: env.WORKER_CONTROLLER_TOKEN, body }),
			buildRequest({ path: "/egress", body }),
		];
		const responses = await Promise.all(requests.map(send));
		expect(responses.map((response) => response.status)).toEqual([403, 403]);
	});

	it("is refused 400 for a body that does not parse, or has no room", async () => {
		const unread = await send(wakeEgress("not json"));
		expect(unread.status).toBe(400);
		expect(await unread.text()).toMatch(/^body: /u);

		const empty = await send(wakeEgress(JSON.stringify({})));
		expect(empty.status).toBe(400);
		expect(await empty.text()).toMatch(/^room: /u);
	});

	it("gets 204 once the room's Egress is up, the same container for the same room", async () => {
		const id = newRoomId();
		const first = await send(wakeEgress(JSON.stringify({ room: id })));
		const again = await send(wakeEgress(JSON.stringify({ room: id })));
		expect([first.status, again.status]).toEqual([204, 204]);
		expect(readContainerByName(env.EGRESS, id).status).toBe("healthy");
		expect(readContainerByName(env.EGRESS, id).starts).toHaveLength(1);
	});
});

describe("the Worker Controller asking for an engine worker", () => {
	it("is refused 403 with our agent's token, or a token of another length", async () => {
		const body = JSON.stringify(INVOKE);
		const requests = [
			buildRequest({ path: "/", token: env.EGRESS_TOKEN, body }),
			buildRequest({ path: "/", token: `${env.WORKER_CONTROLLER_TOKEN}-old`, body }),
		];
		const responses = await Promise.all(requests.map(send));
		expect(responses.map((response) => response.status)).toEqual([403, 403]);
	});

	it("is refused 400 for a body that does not parse or misses its deployment", async () => {
		const unread = await send(invoke("{"));
		expect(unread.status).toBe(400);
		expect(await unread.text()).toMatch(/^body: /u);

		const partial = await send(invoke(JSON.stringify({ namespace: "xhire", build_id: "v1" })));
		expect(partial.status).toBe(400);
		expect(await partial.text()).toMatch(/^deployment: /u);
	});

	it("gets 404 for a deployment or build with no container class", async () => {
		const unknown = [
			{ ...INVOKE, deployment: "engine-gpu" },
			{ ...INVOKE, build_id: "v9" },
		];
		const responses = await Promise.all(unknown.map((body) => send(invoke(JSON.stringify(body)))));
		expect(responses.map((response) => response.status)).toEqual([404, 404]);
		expect(await responses.at(1)?.text()).toBe("no container class for engine-main:v9");
	});

	it("gets 204 to a validation of either deployment, which starts nothing", async () => {
		const checks = ["engine-main", "engine-media"].map((deployment) => ({
			...INVOKE,
			deployment,
			validate: true,
		}));
		const responses = await Promise.all(checks.map((body) => send(invoke(JSON.stringify(body)))));
		expect(responses.map((response) => response.status)).toEqual([204, 204]);
		expect(readContainerByName(env.ENGINE_MAIN_V1, FIRST_INSTANCE).starts).toEqual([]);
		expect(readContainerByName(env.ENGINE_MEDIA_V1, FIRST_INSTANCE).starts).toEqual([]);
	});

	it("gets 202 once a worker of the deployment's build is starting", async () => {
		const media = { ...INVOKE, deployment: "engine-media" };
		const engine = await send(invoke(JSON.stringify(INVOKE)));
		const render = await send(invoke(JSON.stringify(media)));
		expect([engine.status, render.status]).toEqual([202, 202]);
		expect(readContainerByName(env.ENGINE_MAIN_V1, FIRST_INSTANCE).status).toBe("running");
		expect(readContainerByName(env.ENGINE_MEDIA_V1, FIRST_INSTANCE).status).toBe("running");
	});

	it("gets 202 for build v2 too, starting its own classes' workers", async () => {
		const bodies = ["engine-main", "engine-media"].map((deployment) =>
			JSON.stringify({ ...INVOKE, deployment, build_id: "v2" }),
		);
		const responses = await Promise.all(bodies.map((body) => send(invoke(body))));
		expect(responses.map((response) => response.status)).toEqual([202, 202]);
		expect(readContainerByName(env.ENGINE_MAIN_V2, FIRST_INSTANCE).status).toBe("running");
		expect(readContainerByName(env.ENGINE_MEDIA_V2, FIRST_INSTANCE).status).toBe("running");
	});

	it("gets 202 for build v3 too, starting its own classes' workers", async () => {
		const bodies = ["engine-main", "engine-media"].map((deployment) =>
			JSON.stringify({ ...INVOKE, deployment, build_id: "v3" }),
		);
		const responses = await Promise.all(bodies.map((body) => send(invoke(body))));
		expect(responses.map((response) => response.status)).toEqual([202, 202]);
		expect(readContainerByName(env.ENGINE_MAIN_V3, FIRST_INSTANCE).status).toBe("running");
		expect(readContainerByName(env.ENGINE_MEDIA_V3, FIRST_INSTANCE).status).toBe("running");
	});
});
