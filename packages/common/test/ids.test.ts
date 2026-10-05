import { describe, expect, it } from "vitest";

import { asOrgId, asUserId } from "@/ids";

describe("asOrgId", () => {
	it("accepts a Clerk organization id", () => {
		expect(asOrgId("org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa")).toBe("org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa");
	});

	it("rejects anything else", () => {
		expect(asOrgId("user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa")).toBeNull();
		expect(asOrgId("org_")).toBeNull();
		expect(asOrgId("org_with-dash")).toBeNull();
	});
});

describe("asUserId", () => {
	it("accepts a Clerk user id", () => {
		expect(asUserId("user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa")).toBe("user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa");
	});

	it("rejects anything else", () => {
		expect(asUserId("org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa")).toBeNull();
		expect(asUserId("user_")).toBeNull();
	});
});
