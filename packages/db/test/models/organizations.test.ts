import { addMember, newOrganization, newUser, newWord } from "@test/fixtures";
import { newOrgId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Members } from "@/models/members";
import { Organizations } from "@/models/organizations";

/** The companies (src/models/organizations.ts): set up, read, edited, let in, listed for /admin. */

const organizations = new Organizations();

afterEach(() => {
	vi.useRealTimers();
});

describe("Organizations.create", () => {
	it("sets up a company with the user as its first admin, its name trimmed", async () => {
		const admin = await newUser();
		const id = await organizations.create({
			admin,
			details: { name: " Xhire ", website: "https://xhire.net", size: "11-50" },
		});

		expect(await organizations.read(id)).toMatchObject({
			id,
			name: "Xhire",
			website: "https://xhire.net",
			size: "11-50",
			earlyAccess: false,
		});
		expect(await new Members().listForOrg({ orgId: id, limit: 2, after: null })).toMatchObject({
			items: [{ userId: admin, role: "admin" }],
			next: null,
		});
	});

	it("refuses a company with no name, and sets up nothing", async () => {
		const admin = await newUser();
		await expect(
			organizations.create({ admin, details: { name: " ", website: null, size: "1-10" } }),
		).rejects.toThrow();
		expect(await new Members().listForUser(admin)).toEqual([]);
	});
});

describe("Organizations.read", () => {
	it("reads nothing for an unknown company", async () => {
		expect(await organizations.read(newOrgId())).toBeNull();
	});
});

describe("Organizations.update", () => {
	it("saves the details given, and keeps the rest", async () => {
		const id = await newOrganization(await newUser());
		await organizations.update(id, { name: "Xhire Labs" });

		expect(await organizations.read(id)).toMatchObject({
			name: "Xhire Labs",
			website: null,
			size: "11-50",
		});
	});
});

describe("Organizations.setEarlyAccess", () => {
	it("lets a company in from the waitlist, and back onto it", async () => {
		const id = await newOrganization(await newUser());

		await organizations.setEarlyAccess({ id, on: true });
		expect(await organizations.read(id)).toMatchObject({ earlyAccess: true });
		await organizations.setEarlyAccess({ id, on: false });
		expect(await organizations.read(id)).toMatchObject({ earlyAccess: false });
	});
});

describe("Organizations.list", () => {
	it("pages the companies the search finds, the newest first, with their members counted", async () => {
		const word = newWord();
		const admin = await newUser();
		vi.useFakeTimers({ toFake: ["Date"] });
		const first = await newOrganization(admin, `Xhire ${word}`);
		vi.setSystemTime(Date.now() + 1);
		const second = await newOrganization(admin, `Xsocial ${word}`);
		vi.setSystemTime(Date.now() + 1);
		const third = await newOrganization(admin, `Xhire Labs ${word}`);
		await addMember({ orgId: third, userId: await newUser(), role: "member" });
		await newOrganization(admin, "Elsewhere");

		const page = await organizations.list({ query: word, limit: 2, after: null });
		expect(page.items).toMatchObject([
			{ id: third, memberCount: 2 },
			{ id: second, memberCount: 1 },
		]);
		if (page.next === null) throw new Error("No next page");
		expect(await organizations.list({ query: word, limit: 2, after: page.next })).toMatchObject({
			items: [{ id: first }],
			next: null,
		});
		expect(
			(await organizations.list({ query: `${word} xhire`, limit: 5, after: null })).items,
		).toMatchObject([{ id: third }, { id: first }]);
	});
});

describe("Organizations.count", () => {
	it("counts the companies the search finds, every one for none", async () => {
		const word = newWord();
		const admin = await newUser();
		await Promise.all([
			newOrganization(admin, `Xhire ${word}`),
			newOrganization(admin, `Xsocial ${word}`),
		]);

		expect(await organizations.count(word)).toBe(2);
		expect(await organizations.count("")).toBeGreaterThanOrEqual(2);
	});
});
