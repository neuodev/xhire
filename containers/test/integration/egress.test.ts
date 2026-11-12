/**
 * An interview's Egress, as our agent wakes it through the Worker's public route
 * (`exports.default.fetch`) and its idle check runs from its alarm (`runDurableObjectAlarm`). The
 * container extends a fake `Container` (test/setup.ts, test/container.ts): no container runtime in
 * workerd's tests, so what Egress's health check answers is the test's (test/egress.ts).
 */
import { runDurableObjectAlarm } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { answerNothing, readContainerByName, runtime } from "@test/container";
import { answerHealth } from "@test/egress";
import { newRoomId } from "@test/ids";
import { buildRequest } from "@test/request";
import { describe, expect, it, vi } from "vitest";

/** Egress's health check, which its idle check reads. */
const HEALTH_URL = "http://egress:8080/";

/** Wakes the Egress of a new room, as our agent does before recording it: returns the room. */
async function wakeEgress(): Promise<string> {
	const id = newRoomId();
	const body = JSON.stringify({ room: id });
	const request = buildRequest({ path: "/egress", token: env.EGRESS_TOKEN, body });
	const response = await exports.default.fetch(request);
	expect(response.status).toBe(204);
	return id;
}

/** The settings the Egress woken for `id` was started with, as Egress reads them. */
function readConfig(id: string) {
	const config = readContainerByName(env.EGRESS, id).starts.at(0)?.envVars?.EGRESS_CONFIG_BODY;
	if (config === undefined) throw new Error(`the Egress of ${id} was not started`);
	return JSON.parse(config);
}

describe("an Egress woken", () => {
	it("records to the local stack from local Docker, in development", async () => {
		const config = readConfig(await wakeEgress());
		expect(config.ws_url).toBe("ws://host.docker.internal:7880");
		expect(config.redis).toEqual({
			address: "host.docker.internal:6379",
			password: env.REDIS_PASSWORD,
			use_tls: false,
		});
		expect(config.storage.s3).toMatchObject({
			access_key: env.R2_ACCESS_KEY_ID,
			secret: env.R2_SECRET_ACCESS_KEY,
			endpoint: "http://host.docker.internal:9100",
			bucket: "xhire",
		});
	});

	it("records to production's services, over TLS, in production", async () => {
		vi.stubEnv("NODE_ENV", "production");
		const config = readConfig(await wakeEgress());
		expect(config.ws_url).toBe("wss://livekit.xhire.net");
		expect(config.redis.address).toBe("redis.xhire.net:6380");
		expect(config.redis.use_tls).toBe(true);
		expect(config.storage.s3.endpoint).toBe(
			"https://71ff617ac9880739917258ea4cde751b.r2.cloudflarestorage.com",
		);
	});

	it("fails the request when it would not start, its error logged", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		runtime.failure = new Error("no capacity");
		await expect(wakeEgress()).rejects.toThrow("no capacity");
		expect(log).toHaveBeenCalledWith("egress container failed", runtime.failure);
	});
});

describe("an Egress's idle check", () => {
	it("leaves it running while it records, however many recordings", async () => {
		const id = await wakeEgress();
		runtime.answer = answerHealth(2);
		expect(await runDurableObjectAlarm(env.EGRESS.getByName(id))).toBe(true);
		const egress = readContainerByName(env.EGRESS, id);
		expect(egress.requests).toEqual([HEALTH_URL]);
		expect(egress.renewals).toBe(1);
		expect(egress.status).toBe("healthy");
	});

	it("stops it once it records nothing", async () => {
		const id = await wakeEgress();
		runtime.answer = answerHealth(0);
		await runDurableObjectAlarm(env.EGRESS.getByName(id));
		expect(readContainerByName(env.EGRESS, id).status).toBe("stopped");
	});

	it("stops it when its health check does not answer", async () => {
		const id = await wakeEgress();
		runtime.answer = answerNothing;
		await runDurableObjectAlarm(env.EGRESS.getByName(id));
		expect(readContainerByName(env.EGRESS, id).status).toBe("stopped");
		expect(readContainerByName(env.EGRESS, id).renewals).toBe(0);
	});
});
