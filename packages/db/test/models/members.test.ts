import { addMember, newOrganization, newUser } from "@test/fixtures";
import type { OrgId, UserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Invitations } from "@/models/invitations";
import { Members } from "@/models/members";
import { Organizations } from "@/models/organizations";
import { Sessions } from "@/models/sessions";

/**
 * Who works in each company (src/models/members.ts), which always keeps an admin, and whose
 * sessions move on, and invitations go, when they leave one.
 */

const members = new Members();

/** The invitations a member sent, which a removal deletes. */
const invitations = new Invitations();

/** The companies' early access, set as /admin does. */
const organizations = new Organizations();

/** The browsers that work in a company, which a removal moves on. */
const sessions = new Sessions();

/** A page larger than any company these tests make, so one page holds all its members. */
const WHOLE_PAGE = 50;

afterEach(() => {
	vi.useRealTimers();
});

/** Every member of the company, as one page of listForOrg. */
async function membersOf(orgId: OrgId) {
	return (await members.listForOrg({ orgId, limit: WHOLE_PAGE, after: null })).items;
}

describe("Members.listForUser", () => {
	it("lists the user's companies, the first joined first, with their early access", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const xsocial = await newOrganization(omar, "Xsocial");
		await addMember({ orgId: xsocial, userId: galal, role: "member" });
		vi.setSystemTime(Date.now() + 1);
		const xhire = await newOrganization(galal);
		await organizations.setEarlyAccess({ id: xhire, on: true });

		expect(await members.listForUser(galal)).toEqual([
			{ orgId: xsocial, orgName: "Xsocial", role: "member", earlyAccess: false },
			{ orgId: xhire, orgName: "Xhire", role: "admin", earlyAccess: true },
		]);
	});
});

describe("Members.listForOrg", () => {
	it("lists the company's members, the earliest first, with their names and emails", async () => {
		const [galal, omar] = await Promise.all([
			newUser({ firstName: "Galal", lastName: "Mohamed" }),
			newUser({ firstName: "Omar" }),
		]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const orgId = await newOrganization(galal);
		vi.setSystemTime(Date.now() + 1);
		await addMember({ orgId, userId: omar, role: "member" });

		expect(await membersOf(orgId)).toMatchObject([
			{
				userId: galal,
				email: `${galal}@xhire.net`,
				firstName: "Galal",
				lastName: "Mohamed",
				role: "admin",
			},
			{ userId: omar, firstName: "Omar", lastName: null, role: "member" },
		]);
	});

	it("pages through the members, each page after the cursor the last gave", async () => {
		const [galal, omar, karim] = await Promise.all([newUser(), newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const orgId = await newOrganization(galal);
		vi.setSystemTime(Date.now() + 1);
		await addMember({ orgId, userId: omar, role: "member" });
		vi.setSystemTime(Date.now() + 1);
		await addMember({ orgId, userId: karim, role: "member" });

		const first = await members.listForOrg({ orgId, limit: 2, after: null });
		expect(first.items.map((member) => member.userId)).toEqual([galal, omar]);
		if (first.next === null) throw new Error("The first page gave no cursor");
		const second = await members.listForOrg({ orgId, limit: 2, after: first.next });
		expect(second).toMatchObject({ items: [{ userId: karim }], next: null });
	});

	it("refuses a cursor that is not one of its own", async () => {
		const orgId = await newOrganization(await newUser());
		await expect(members.listForOrg({ orgId, limit: 2, after: btoa("{}") })).rejects.toThrow(
			"Not a cursor of this list",
		);
	});
});

describe("Members.countAdmins", () => {
	it("counts the company's admins, across every page of its members", async () => {
		const [galal, omar, karim] = await Promise.all([newUser(), newUser(), newUser()]);
		const orgId = await newOrganization(galal);
		await addMember({ orgId, userId: omar, role: "member" });
		expect(await members.countAdmins(orgId)).toBe(1);

		await addMember({ orgId, userId: karim, role: "admin" });
		expect(await members.countAdmins(orgId)).toBe(2);
	});
});

describe("Members.setRole", () => {
	it("changes a member's role, but never leaves the company without an admin", async () => {
		const [galal, omar, stranger] = await Promise.all([newUser(), newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const orgId = await newOrganization(galal);
		vi.setSystemTime(Date.now() + 1);
		await addMember({ orgId, userId: omar, role: "member" });

		expect(await members.setRole({ orgId, userId: galal, role: "member" })).toBe(false);
		expect(await members.setRole({ orgId, userId: stranger, role: "admin" })).toBe(false);
		expect(await members.setRole({ orgId, userId: omar, role: "admin" })).toBe(true);
		expect(await members.setRole({ orgId, userId: galal, role: "member" })).toBe(true);
		expect(await membersOf(orgId)).toMatchObject([
			{ userId: galal, role: "member" },
			{ userId: omar, role: "admin" },
		]);
	});
});

describe("Members.remove", () => {
	it("takes a member out, but never the company's last admin", async () => {
		const [galal, omar, youssef, stranger] = await Promise.all([
			newUser(),
			newUser(),
			newUser(),
			newUser(),
		]);
		const orgId = await newOrganization(galal);
		await addMember({ orgId, userId: omar, role: "member" });

		expect(await members.remove({ orgId, userId: galal })).toBe(false);
		expect(await members.remove({ orgId, userId: stranger })).toBe(false);
		expect(await members.remove({ orgId, userId: omar })).toBe(true);

		await addMember({ orgId, userId: youssef, role: "admin" });
		expect(await members.remove({ orgId, userId: galal })).toBe(true);
		expect(await membersOf(orgId)).toMatchObject([{ userId: youssef, role: "admin" }]);
	});

	it("moves the member's sessions there to the company they joined first of those left, or none", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const [xhire, xsocial, zeta] = await Promise.all([
			newOrganization(galal),
			newOrganization(galal, "Xsocial"),
			newOrganization(galal, "Zeta"),
		]);
		await addMember({ orgId: xhire, userId: omar, role: "member" });
		vi.setSystemTime(Date.now() + 1);
		await addMember({ orgId: xsocial, userId: omar, role: "member" });
		vi.setSystemTime(Date.now() + 1);
		await addMember({ orgId: zeta, userId: omar, role: "member" });
		const [inXsocial, inZeta, admin] = await Promise.all([
			sessions.start({ userId: omar, orgId: xsocial, device: "Chrome on macOS" }),
			sessions.start({ userId: omar, orgId: zeta, device: "Safari on iOS" }),
			sessions.start({ userId: galal, orgId: xhire, device: "Chrome on macOS" }),
		]);

		await members.remove({ orgId: xsocial, userId: omar });
		expect(await readOrg(inXsocial)).toBe(xhire);
		expect(await readOrg(inZeta)).toBe(zeta);

		await members.remove({ orgId: xhire, userId: omar });
		await members.remove({ orgId: zeta, userId: omar });
		expect(await readOrg(inXsocial)).toBeNull();
		expect(await readOrg(inZeta)).toBeNull();

		expect(await members.remove({ orgId: xhire, userId: galal })).toBe(false);
		expect(await readOrg(admin)).toBe(xhire);
	});

	it("deletes the invitations the member sent to the company, but no one else's, nor elsewhere", async () => {
		const [galal, youssef] = await Promise.all([newUser(), newUser()]);
		const [xhire, xsocial] = await Promise.all([
			newOrganization(galal),
			newOrganization(galal, "Xsocial"),
		]);
		await addMember({ orgId: xhire, userId: youssef, role: "admin" });
		await Promise.all([
			sendInvitation({ orgId: xhire, email: "omar@xhire.net", invitedBy: galal }),
			sendInvitation({ orgId: xhire, email: "hassan@xhire.net", invitedBy: youssef }),
			sendInvitation({ orgId: xsocial, email: "omar@xhire.net", invitedBy: galal }),
		]);

		await members.remove({ orgId: xhire, userId: galal });

		expect(await readInvitedEmails(xhire)).toEqual(["hassan@xhire.net"]);
		expect(await readInvitedEmails(xsocial)).toEqual(["omar@xhire.net"]);
	});

	it("keeps the last admin's invitations, as they stay", async () => {
		const galal = await newUser();
		const orgId = await newOrganization(galal);
		await sendInvitation({ orgId, email: "omar@xhire.net", invitedBy: galal });

		expect(await members.remove({ orgId, userId: galal })).toBe(false);
		expect(await readInvitedEmails(orgId)).toEqual(["omar@xhire.net"]);
	});
});

/** Invites the email to the company as a member, from `invitedBy`. */
async function sendInvitation({
	orgId,
	email,
	invitedBy,
}: {
	orgId: OrgId;
	email: string;
	invitedBy: UserId;
}): Promise<void> {
	const created = await invitations.create({ orgId, email, role: "member", invitedBy });
	if (created.status !== "created") throw new Error(`Not invited: ${created.status}`);
}

/** The emails the company's invitations wait for. */
async function readInvitedEmails(orgId: OrgId): Promise<string[]> {
	return (await invitations.listForOrg(orgId)).map((invitation) => invitation.email);
}

/** The company the session the token opens works in. */
async function readOrg(token: string) {
	const signedIn = await sessions.read(token);
	if (signedIn === null) throw new Error("The session ended");
	return signedIn.session.orgId;
}
