import { Workflows } from "@xhire/workflows/client";
import { afterEach, expect, it, vi } from "vitest";

import { workflows } from "@/clients/temporal";

afterEach(() => {
	vi.unstubAllEnvs();
});

it("reaches the workflows over Temporal's HTTP API", () => {
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");

	expect(workflows()).toBeInstanceOf(Workflows);
});
