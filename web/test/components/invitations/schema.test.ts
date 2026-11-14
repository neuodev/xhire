import { describe, expect, it } from "vitest";

import { InviteSchema } from "@/components/invitations/schema";

describe("InviteSchema", () => {
	it("keeps the email as we store it, with its role", () => {
		expect(InviteSchema.parse({ email: " Omar@Xhire.net", role: "admin" })).toEqual({
			email: "omar@xhire.net",
			role: "admin",
		});
	});

	it("refuses a partial email, or a role we don't have", () => {
		expect(InviteSchema.safeParse({ email: "omar@xhire", role: "member" }).success).toBe(false);
		expect(InviteSchema.safeParse({ email: "omar@xhire.net", role: "owner" }).success).toBe(false);
	});
});
