import { describe, expect, it } from "vitest";

import { CLOUDFLARE_ACCOUNT_ID } from "@/cloudflare";

describe("CLOUDFLARE_ACCOUNT_ID", () => {
	it("is a Cloudflare account id: 32 hex characters", () => {
		expect(CLOUDFLARE_ACCOUNT_ID).toMatch(/^[0-9a-f]{32}$/);
	});
});
