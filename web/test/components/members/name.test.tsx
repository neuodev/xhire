import { renderInEnglish } from "@test/intl";
import { UserIdSchema } from "@xhire/common";
import type { Member } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";
import { useMemberName } from "@/components/members/name";

/** A member with the names given. */
function memberNamed(firstName: string | null, lastName: string | null): Member {
	return {
		userId: UserIdSchema.parse("3f9a1b2c-4d5e-4f6a-8b7c-9d0e1f2a3b4c"),
		email: "galal@xhire.net",
		firstName,
		lastName,
		role: "admin",
		createdAt: 1_761_500_000_000,
	};
}

/** The member's name as a list of members shows it. */
function Name({ member }: { member: Member }) {
	return useMemberName(member);
}

describe("useMemberName", () => {
	it("joins the names the member gave", () => {
		expect(renderInEnglish(<Name member={memberNamed("Galal", "Mohamed")} />)).toBe(
			"Galal Mohamed",
		);
		expect(renderInEnglish(<Name member={memberNamed("Galal", null)} />)).toBe("Galal");
	});

	it("says so for a member with no name", () => {
		expect(renderInEnglish(<Name member={memberNamed(null, null)} />)).toBe("No name");
	});
});
