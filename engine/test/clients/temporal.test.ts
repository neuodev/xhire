import { Workflows } from "@xhire/workflows/client";
import { afterEach, expect, it, vi } from "vitest";

import { workflows } from "@/clients/temporal";

afterEach(() => {
	vi.unstubAllEnvs();
});

it("reaches the workflows over Temporal's HTTP API, made once", () => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");

	const client = workflows();

	expect(client).toBeInstanceOf(Workflows);
	expect(workflows()).toBe(client);
});
