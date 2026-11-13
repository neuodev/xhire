import { describe, expect, it } from "vitest";

import { EMAIL_CODE_PURPOSES } from "@/auth";

/** What signing in shares across workspaces (src/auth.ts). */

describe("EMAIL_CODE_PURPOSES", () => {
	it("names each purpose once, in lower kebab-case, as the database stores it", () => {
		expect(EMAIL_CODE_PURPOSES).toEqual(["verify-email", "login", "reset-password"]);
	});
});
