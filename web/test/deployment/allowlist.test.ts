import { describe, expect, it } from "vitest";

import { isPreviewEmail, PREVIEW_EMAILS } from "@/deployment/allowlist";

describe("isPreviewEmail", () => {
	it("allows every email on the list, whatever its case", () => {
		expect([...PREVIEW_EMAILS].every(isPreviewEmail)).toBe(true);
		expect(isPreviewEmail("Me@AhmedGhait.com")).toBe(true);
	});

	it("allows no other email, a + alias of one on the list included", () => {
		expect(isPreviewEmail("galal@example.com")).toBe(false);
		expect(isPreviewEmail("me+candidate@ahmedghait.com")).toBe(false);
	});
});
