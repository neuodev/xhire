import { addMember, newOrganization, newUser } from "@test/fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Members } from "@/models/members";
import { Organizations } from "@/models/organizations";
import { Sessions } from "@/models/sessions";

/**
 * Who works in each company (src/models/members.ts), which always keeps an admin, and whose
 * sessions move on when they leave one.
 */

const members = new Members();

/** The companies' early access, set as /admin does. */
const organizations = new Organizations();

/** The browsers that work in a company, which a removal moves on. */
const sessions = new Sessions();

afterEach(() => {
	vi.useRealTimers();
});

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

		expect(await members.listForOrg(orgId)).toMatchObject([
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
		expect(await members.listForOrg(orgId)).toMatchObject([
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
		expect(await members.listForOrg(orgId)).toMatchObject([{ userId: youssef, role: "admin" }]);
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
});

/** The company the session the token opens works in. */
async function readOrg(token: string) {
	const signedIn = await sessions.read(token);
	if (signedIn === null) throw new Error("The session ended");
	return signedIn.session.orgId;
}
