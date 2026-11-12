import { afterEach, describe, expect, it, vi } from "vitest";

import {
	buildRedisUrl,
	CLOUDFLARE,
	env,
	HOSTS_BY_ENVIRONMENT,
	hosts,
	isDev,
	isProd,
	reachFromDocker,
} from "@/hosts";

afterEach(() => {
	vi.unstubAllEnvs();
});

describe("env", () => {
	it("is production only when NODE_ENV says so", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(env()).toBe("production");
	});

	it("is development for anything else", () => {
		vi.stubEnv("NODE_ENV", "development");
		expect(env()).toBe("development");
		vi.stubEnv("NODE_ENV", "test");
		expect(env()).toBe("development");
		vi.stubEnv("NODE_ENV", undefined);
		expect(env()).toBe("development");
	});
});

describe("isProd and isDev", () => {
	it("are production's in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(isProd()).toBe(true);
		expect(isDev()).toBe(false);
	});

	it("are development's otherwise", () => {
		vi.stubEnv("NODE_ENV", "test");
		expect(isProd()).toBe(false);
		expect(isDev()).toBe(true);
	});
});

describe("hosts", () => {
	it("reads production's services on *.xhire.net", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(hosts()).toBe(HOSTS_BY_ENVIRONMENT.production);
		expect(hosts().livekit).toBe("wss://livekit.xhire.net");
		expect(hosts().r2).toBe(`https://${CLOUDFLARE.account}.r2.cloudflarestorage.com`);
	});

	it("reads the local stack's otherwise", () => {
		expect(hosts()).toBe(HOSTS_BY_ENVIRONMENT.development);
		expect(hosts().livekit).toBe("ws://localhost:7880");
	});
});

describe("reachFromDocker", () => {
	it("names this machine as Docker does", () => {
		expect(reachFromDocker("ws://localhost:7880")).toBe("ws://host.docker.internal:7880");
		expect(reachFromDocker("localhost:6379")).toBe("host.docker.internal:6379");
	});

	it("leaves a public address as it is", () => {
		expect(reachFromDocker("wss://livekit.xhire.net")).toBe("wss://livekit.xhire.net");
	});
});

describe("buildRedisUrl", () => {
	it("gives the password behind TLS", () => {
		expect(buildRedisUrl({ address: "redis.xhire.net:6380", tls: true }, "s3/cret")).toBe(
			"rediss://:s3%2Fcret@redis.xhire.net:6380",
		);
	});

	it("gives no credentials for an empty password", () => {
		expect(buildRedisUrl({ address: "localhost:6379", tls: false }, "")).toBe(
			"redis://localhost:6379",
		);
	});
});
