import { describe, expect, it } from "vitest";

import {
	MAX_ORGANIZATION_NAME_LENGTH,
	OrganizationDetailsSchema,
	ReceivedInvitationSchema,
} from "@/schemas/organizations";

/** A company's details and an invitation as its invitee reads it (src/schemas/organizations.ts). */

/** An invitation's row as listForUser reads it, before its sender's name is joined. */
const ROW = {
	id: "5e2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c",
	orgId: "7c1d2e3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f",
	email: "omar@xhire.net",
	role: "member",
	invitedBy: "3f9a1b2c-4d5e-4f6a-8b7c-9d0e1f2a3b4c",
	createdAt: 1_761_500_000_000,
	expiresAt: 1_762_104_800_000,
	orgName: "Xhire",
};

describe("OrganizationDetailsSchema", () => {
	it("trims the name and keeps an https website, or none", () => {
		const website = "https://xhire.net";
		const sized = { website, size: "11-50" };
		expect(OrganizationDetailsSchema.parse({ name: " Xhire ", ...sized })).toEqual({
			name: "Xhire",
			...sized,
		});
		const none = { name: "Xhire", website: null, size: "1-10" };
		expect(OrganizationDetailsSchema.parse(none)).toEqual(none);
	});

	it("refuses an empty or too long name, an http website, and a size we don't have", () => {
		const valid = { name: "Xhire", website: null, size: "1-10" };
		const refused = [
			{ ...valid, name: " " },
			{ ...valid, name: "X".repeat(MAX_ORGANIZATION_NAME_LENGTH + 1) },
			{ ...valid, website: "http://xhire.net" },
			{ ...valid, size: "1-5" },
		];
		const taken = refused.filter((details) => OrganizationDetailsSchema.safeParse(details).success);
		expect(taken).toEqual([]);
	});
});

describe("ReceivedInvitationSchema", () => {
	it("joins the sender's names into one, either alone, and none for a deleted sender", () => {
		const named = (inviterFirstName: string | null, inviterLastName: string | null) =>
			ReceivedInvitationSchema.parse({ ...ROW, inviterFirstName, inviterLastName }).inviter;

		expect(named("Galal", "Mohamed")).toBe("Galal Mohamed");
		expect(named("Galal", null)).toBe("Galal");
		expect(named(null, null)).toBeNull();
	});

	it("keeps the invitation's own fields and its company's name", () => {
		expect(
			ReceivedInvitationSchema.parse({ ...ROW, inviterFirstName: "Galal", inviterLastName: null }),
		).toEqual({
			id: ROW.id,
			orgId: ROW.orgId,
			email: ROW.email,
			role: ROW.role,
			invitedBy: ROW.invitedBy,
			createdAt: ROW.createdAt,
			expiresAt: ROW.expiresAt,
			orgName: "Xhire",
			inviter: "Galal",
		});
	});
});
