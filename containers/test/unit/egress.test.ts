/**
 * Egress's settings and health, and its container's methods called on its Durable Object directly.
 * The container extends a fake `Container` (test/setup.ts, test/container.ts): no container
 * runtime in workerd's tests.
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { answerNothing, readContainerByName, runtime } from "@test/container";
import { answerHealth, buildHealth } from "@test/egress";
import { newRoomId } from "@test/ids";
import { describe, expect, it, vi } from "vitest";

import { activeRecordings, egressConfig } from "@/egress";

describe("egressConfig", () => {
	it("points Egress at the local stack, through Docker's name for this machine, in development", () => {
		expect(JSON.parse(egressConfig(env))).toEqual({
			api_key: env.LIVEKIT_API_KEY,
			api_secret: env.LIVEKIT_API_SECRET,
			ws_url: "ws://host.docker.internal:7880",
			redis: {
				address: "host.docker.internal:6379",
				password: env.REDIS_PASSWORD,
				use_tls: false,
			},
			health_port: 8080,
			session_limits: { file_output_max_duration: "1h" },
			cpu_cost: { sdk_audio_room_composite_cpu_cost: 0.2, track_cpu_cost: 0.1 },
			storage: {
				s3: {
					access_key: env.R2_ACCESS_KEY_ID,
					secret: env.R2_SECRET_ACCESS_KEY,
					region: "auto",
					endpoint: "http://host.docker.internal:9100",
					bucket: "xhire",
					force_path_style: true,
				},
			},
			logging: { level: "info", json: true },
		});
	});

	it("points Egress at production's services, over TLS, in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		const config = JSON.parse(egressConfig(env));
		expect(config.ws_url).toBe("wss://livekit.xhire.net");
		expect(config.redis).toEqual({
			address: "redis.xhire.net:6380",
			password: env.REDIS_PASSWORD,
			use_tls: true,
		});
		expect(config.storage.s3.endpoint).toBe(
			"https://71ff617ac9880739917258ea4cde751b.r2.cloudflarestorage.com",
		);
	});
});

describe("activeRecordings", () => {
	it("counts the recordings Egress's health check lists", () => {
		expect(activeRecordings(buildHealth(0))).toBe(0);
		expect(activeRecordings(buildHealth(2))).toBe(2);
	});

	it("counts only the entries keyed by a recording's id", () => {
		expect(activeRecordings({ ...buildHealth(1), Version: "1.15.0" })).toBe(1);
	});

	it("throws on a health check without its CPU load", () => {
		expect(() => activeRecordings({ EG_0: {} })).toThrow();
	});
});

describe("EgressContainer", () => {
	it("wakes Egress with its settings, once, returning once its health port is up", async () => {
		const name = newRoomId();
		const stub = env.EGRESS.getByName(name);
		await runInDurableObject(stub, (egress) => egress.wake());
		await runInDurableObject(stub, (egress) => egress.wake());
		const container = readContainerByName(env.EGRESS, name);
		expect(container.starts).toEqual([{ envVars: { EGRESS_CONFIG_BODY: egressConfig(env) } }]);
		expect(container.status).toBe("healthy");
	});

	it("waits for the next check while Egress records", async () => {
		const name = newRoomId();
		runtime.answer = answerHealth(1);
		await runInDurableObject(env.EGRESS.getByName(name), (egress) => egress.onActivityExpired());
		const container = readContainerByName(env.EGRESS, name);
		expect(container.requests).toEqual(["http://egress:8080/"]);
		expect(container.renewals).toBe(1);
		expect(container.stops).toBe(0);
	});

	it("stops once Egress records nothing", async () => {
		const name = newRoomId();
		runtime.answer = answerHealth(0);
		await runInDurableObject(env.EGRESS.getByName(name), (egress) => egress.onActivityExpired());
		expect(readContainerByName(env.EGRESS, name).stops).toBe(1);
		expect(readContainerByName(env.EGRESS, name).renewals).toBe(0);
	});

	it("stops an Egress whose health check does not answer, or answers what it cannot read", async () => {
		const silent = newRoomId();
		runtime.answer = answerNothing;
		await runInDurableObject(env.EGRESS.getByName(silent), (egress) => egress.onActivityExpired());
		expect(readContainerByName(env.EGRESS, silent).stops).toBe(1);

		const garbled = newRoomId();
		runtime.answer = async () => new Response("starting");
		await runInDurableObject(env.EGRESS.getByName(garbled), (egress) => egress.onActivityExpired());
		expect(readContainerByName(env.EGRESS, garbled).stops).toBe(1);
	});

	it("logs an error and returns it", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const failure = new Error("exited with code 1");
		const returned = await runInDurableObject(env.EGRESS.getByName(newRoomId()), (egress) =>
			egress.onError(failure),
		);
		expect(returned).toBe(failure);
		expect(log).toHaveBeenCalledWith("egress container failed", failure);
	});
});
