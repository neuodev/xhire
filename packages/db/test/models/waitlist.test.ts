import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Waitlist } from "@/models/waitlist";
import type { WaitlistEntry } from "@/schemas/waitlist";

const waitlist = new Waitlist();

/** The entries stored under an email, as the table holds them. */
function entries(email: string) {
	return db.selectFrom("waitlist").selectAll().where("email", "=", email).execute();
}

describe("Waitlist", () => {
	it("keeps an email trimmed and lower case, with its LinkedIn", async () => {
		await waitlist.join({ email: " Galal@Xhire.net ", linkedin: "galalmohamed" });

		expect(await entries("galal@xhire.net")).toEqual([
			{
				email: "galal@xhire.net",
				linkedin: "galalmohamed",
				createdAt: expect.any(Number),
			},
		]);
	});

	it("keeps the first entry when the same email joins again", async () => {
		await waitlist.join({ email: "ahmed@xhire.net", linkedin: "ahmedali" });
		const first = await entries("ahmed@xhire.net");
		await waitlist.join({ email: "Ahmed@Xhire.net", linkedin: "ahmed" });

		expect(await entries("ahmed@xhire.net")).toEqual(first);
	});

	it("refuses what is not an email or a LinkedIn username", async () => {
		await expect(waitlist.join({ email: "galal@", linkedin: "galalmohamed" })).rejects.toThrow();
		await expect(
			waitlist.join({ email: "omar@xhire.net", linkedin: "linkedin.com/in/omar" }),
		).rejects.toThrow();
		expect(await entries("galal@")).toEqual([]);
		expect(await entries("omar@xhire.net")).toEqual([]);
	});

	it("keeps a link out of the LinkedIn column even past the model", async () => {
		const row: Omit<WaitlistEntry, "linkedin"> = {
			email: "ali@xhire.net",
			createdAt: 1,
		};
		await expect(
			db
				.insertInto("waitlist")
				.values({ ...row, linkedin: "linkedin.com/in/ali" })
				.execute(),
		).rejects.toThrow();
		await db
			.insertInto("waitlist")
			.values({ ...row, linkedin: "ali-hassan" })
			.execute();
		expect(await entries("ali@xhire.net")).toEqual([{ ...row, linkedin: "ali-hassan" }]);
	});
});
