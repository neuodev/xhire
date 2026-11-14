import { addMember, newOrganization, newUser } from "@test/fixtures";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Members } from "@/models/members";

/** Who works in each company (src/models/members.ts), which always keeps an admin. */

const members = new Members();

afterEach(() => {
	vi.useRealTimers();
});

describe("Members.listForUser", () => {
	it("lists the user's companies, the first joined first", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		const xsocial = await newOrganization(omar, "Xsocial");
		await addMember({ orgId: xsocial, userId: galal, role: "member" });
		vi.setSystemTime(Date.now() + 1);
		const xhire = await newOrganization(galal);

		expect(await members.listForUser(galal)).toEqual([
			{ orgId: xsocial, orgName: "Xsocial", role: "member" },
			{ orgId: xhire, orgName: "Xhire", role: "admin" },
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
});
