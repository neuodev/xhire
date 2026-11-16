import { afterEach, describe, expect, it, vi } from "vitest";

import { readCurrentDeployment } from "@/deployment/current";

/** Only OpenNext's Cloudflare context is faked, for the DEPLOYMENT worker.ts binds. */
const context = vi.hoisted(() => {
	const env: { DEPLOYMENT?: "main" | "preview" } = {};
	return { env };
});
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => context }));

afterEach(() => {
	context.env = {};
});

describe("readCurrentDeployment", () => {
	it("is the deployment worker.ts bound the request to", () => {
		context.env = { DEPLOYMENT: "preview" };
		expect(readCurrentDeployment()).toBe("preview");
	});

	it("is main under next dev, which binds none", () => {
		expect(readCurrentDeployment()).toBe("main");
	});
});
