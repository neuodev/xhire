import type { UserId } from "@xhire/common";

import { db } from "@/db";
import { type User, type UserName, UserSchema, type UserType } from "@/schemas/auth";

/** Everyone who signs in (users): candidates, recruiters and our staff. */
export class Users {
	/** Our staff, who run the platform from /admin (users.type "staff", set by hand in D1). */
	async listStaff(): Promise<User[]> {
		const rows = await db
			.selectFrom("users")
			.select(UserSchema.keyof().options)
			.where("type", "=", "staff")
			.execute();
		return rows.map((row) => UserSchema.parse(row));
	}

	/** Whether the user is on our staff; false for anyone else, or a user since deleted. */
	async isStaff(id: UserId): Promise<boolean> {
		const row = await db.selectFrom("users").select("type").where("id", "=", id).executeTakeFirst();
		return row?.type === "staff";
	}

	/** The newest `limit` users, newest first. */
	async list(limit: number): Promise<User[]> {
		const rows = await db
			.selectFrom("users")
			.select(UserSchema.keyof().options)
			.orderBy("createdAt", "desc")
			.limit(limit)
			.execute();
		return rows.map((row) => UserSchema.parse(row));
	}

	/**
	 * The user's name; throws for an unknown user, as only a signed-in one is asked about:
	 *   readName("3f9a…") → { firstName: "Omar", lastName: null }
	 */
	async readName(id: UserId): Promise<UserName> {
		return db
			.selectFrom("users")
			.select(["firstName", "lastName"])
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
	}

	/**
	 * Saves the user's name, both parts or one:
	 *   setName("3f9a…", { firstName: "Omar" }) → the last name kept
	 */
	async setName(id: UserId, name: Partial<UserName>): Promise<void> {
		await db
			.updateTable("users")
			.set(UserSchema.partial().parse(name))
			.where("id", "=", id)
			.execute();
	}

	/**
	 * The user's photo's key, null for none; throws for an unknown user:
	 *   readPhoto("3f9a…") → "photos/3f9a…/8c2e….webp"
	 */
	async readPhoto(id: UserId): Promise<string | null> {
		const row = await db
			.selectFrom("users")
			.select("photo")
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
		return row.photo;
	}

	/** Sets the user's photo to the key, or none for null. */
	async setPhoto(id: UserId, photo: string | null): Promise<void> {
		await db.updateTable("users").set({ photo }).where("id", "=", id).execute();
	}

	/**
	 * The user's type; throws for an unknown user, as only a signed-in one is asked about:
	 *   readType("3f9a…") → "candidate"
	 */
	async readType(id: UserId): Promise<UserType> {
		const row = await db
			.selectFrom("users")
			.select("type")
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
		return row.type;
	}
}
