import { afterEach, describe, expect, it, vi } from "vitest";

import {
	buildRedisUrl,
	CLOUDFLARE,
	DATABASE_BY_DEPLOYMENT,
	DeploymentSchema,
	env,
	findDeploymentByOrigin,
	HOSTS_BY_ENVIRONMENT,
	hosts,
	isDev,
	isProd,
	reachFromDocker,
	readOrigin,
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

describe("deployments", () => {
	it("are main and preview", () => {
		expect(DeploymentSchema.parse("preview")).toBe("preview");
		expect(() => DeploymentSchema.parse("staging")).toThrow();
	});

	it("keep their own database", () => {
		expect(DATABASE_BY_DEPLOYMENT.main).toBe("2d45adc9-2496-4b3f-b501-8a7b380b3a5d");
		expect(DATABASE_BY_DEPLOYMENT.preview).toBe("ed9c7543-e1a1-479e-ad07-9ef0e8915b45");
	});

	it("answer on their own URLs in production", () => {
		expect(HOSTS_BY_ENVIRONMENT.production.appUrlByDeployment).toEqual({
			main: "https://xhire.net",
			preview: "https://p.xhire.net",
		});
	});
});

describe("readOrigin", () => {
	it("is the scheme and host, without the path or query", () => {
		expect(readOrigin({ url: "https://p.xhire.net/r/jobs?tab=open" })).toBe("https://p.xhire.net");
	});

	it("keeps a port", () => {
		expect(readOrigin({ url: "http://localhost:3000/" })).toBe("http://localhost:3000");
	});
});

describe("findDeploymentByOrigin", () => {
	it("is preview on p.xhire.net in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(findDeploymentByOrigin("https://p.xhire.net")).toBe("preview");
	});

	it("is main on xhire.net in production", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(findDeploymentByOrigin("https://xhire.net")).toBe("main");
	});

	it("is main on any other origin", () => {
		vi.stubEnv("NODE_ENV", "production");
		expect(findDeploymentByOrigin("https://xhire.galal.workers.dev")).toBe("main");
	});

	it("is main on the local stack, where both deployments are one address", () => {
		expect(findDeploymentByOrigin("http://localhost:3000")).toBe("main");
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
