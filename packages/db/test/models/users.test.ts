import { msOf, newUserId, type UserId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Users } from "@/models/users";
import type { UserType } from "@/schemas/auth";

/** The users (src/models/users.ts): listed, their name saved and read, their type read. */

const users = new Users();

/** A user of `type` (a candidate by default) with `email` and no name, made `at`: their id. */
async function newUser({
	email,
	type = "candidate",
	at = Date.now(),
}: {
	email: string;
	type?: UserType;
	at?: number;
}): Promise<UserId> {
	const id = newUserId();
	await db.insertInto("users").values({ id, email, type, createdAt: at }).execute();
	return id;
}

describe("Users.listStaff", () => {
	it("lists our staff only, and tells who is on it", async () => {
		const recruiter = await newUser({ email: "mahmoud@xhire.net", type: "recruiter" });
		const id = await newUser({ email: "muhammad@xhire.net", type: "staff" });

		expect(await users.listStaff()).toEqual([
			{
				id,
				email: "muhammad@xhire.net",
				firstName: null,
				lastName: null,
				photo: null,
				type: "staff",
			},
		]);
		expect(await users.isStaff(id)).toBe(true);
		expect(await users.isStaff(recruiter)).toBe(false);
		expect(await users.isStaff(newUserId())).toBe(false);
	});
});

describe("Users.list", () => {
	it("lists the newest users first, as many as asked", async () => {
		await newUser({ email: "omar@xhire.net", at: Date.now() + msOf("1d") });
		const id = await newUser({ email: "ahmed@xhire.net", at: Date.now() + msOf("2d") });

		expect(await users.list(1)).toEqual([
			{
				id,
				email: "ahmed@xhire.net",
				firstName: null,
				lastName: null,
				photo: null,
				type: "candidate",
			},
		]);
	});
});

describe("Users.setPhoto", () => {
	it("sets the photo's key, and takes it off", async () => {
		const id = await newUser({ email: "mahmoud.photo@xhire.net" });
		expect(await users.readPhoto(id)).toBeNull();

		await users.setPhoto(id, `photos/${id}/8c2e.webp`);
		expect(await users.readPhoto(id)).toBe(`photos/${id}/8c2e.webp`);
		await users.setPhoto(id, null);
		expect(await users.readPhoto(id)).toBeNull();
	});
});

describe("Users.setName", () => {
	it("saves both parts, or one, keeping the other", async () => {
		const id = await newUser({ email: "hassan@xhire.net" });
		expect(await users.readName(id)).toEqual({ firstName: null, lastName: null });

		await users.setName(id, { firstName: "Omar", lastName: "Hassan" });
		await users.setName(id, { firstName: "Ahmed" });
		expect(await users.readName(id)).toEqual({ firstName: "Ahmed", lastName: "Hassan" });
	});
});

describe("Users.readType", () => {
	it("reads the user's type, and throws for an unknown user", async () => {
		const id = await newUser({ email: "galal@xhire.net" });

		expect(await users.readType(id)).toBe("candidate");
		await expect(users.readType(newUserId())).rejects.toThrow();
	});
});
