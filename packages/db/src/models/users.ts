import { newUserId, type UserId } from "@xhire/common";

import { checkPassword } from "@/cipher";
import { batch, db } from "@/db";
import {
	EmailSchema,
	type SignUpType,
	SignUpTypeSchema,
	type User,
	type UserName,
	UserSchema,
	type UserType,
} from "@/schemas/auth";

/** Everyone who signs in (users): candidates, recruiters and our staff. */
export class Users {
	/**
	 * Signs up an email, unverified until its code is entered, and gives the user to send the code
	 * to. Signing up again before verifying takes the new password and type, so an abandoned sign-up
	 * can be finished; a verified email is taken, and gives null:
	 *   register({ email: " Galal@Xhire.net", password: "pbkdf2$…", type: "recruiter" })
	 *     → { id: "3f9a…", email: "galal@xhire.net" }
	 * In the same batch, signing up again deletes the code pending from before, which was sent for
	 * the old password: entered, it would verify the account with someone else's.
	 */
	async register({
		email,
		password,
		type,
	}: {
		email: string;
		/** Its hash: "pbkdf2$100000$<salt>$<hash>". */
		password: string;
		type: SignUpType;
	}): Promise<Pick<User, "id" | "email"> | null> {
		const kept = EmailSchema.parse(email);
		const unverified = db
			.selectFrom("users")
			.select("id")
			.where("email", "=", kept)
			.where("emailVerifiedAt", "is", null);

		const [, registered] = await batch([
			db
				.deleteFrom("emailCodes")
				.where("purpose", "=", "verify-email")
				.where("userId", "in", unverified),
			db
				.insertInto("users")
				.values({
					id: newUserId(),
					email: kept,
					password,
					type: SignUpTypeSchema.parse(type),
					createdAt: Date.now(),
				})
				.onConflict((conflict) =>
					conflict
						.column("email")
						.doUpdateSet((eb) => ({
							password: eb.ref("excluded.password"),
							type: eb.ref("excluded.type"),
						}))
						.where("users.emailVerifiedAt", "is", null),
				)
				.returning(["id", "email"]),
		]);
		const row = registered?.rows.at(0);
		if (row === undefined) return null;
		return UserSchema.pick({ id: true, email: true }).parse(row);
	}

	/** Marks the user's email verified, as its code was entered, and gives their type. */
	async verifyEmail(id: UserId): Promise<UserType> {
		const row = await db
			.updateTable("users")
			.set({ emailVerifiedAt: Date.now() })
			.where("id", "=", id)
			.returning("type")
			.executeTakeFirstOrThrow();
		return UserSchema.shape.type.parse(row.type);
	}

	/**
	 * The user the email and password sign in, and whether their email is verified; null for an
	 * unknown email, a wrong password, or a user with none. The hash is checked here, so it never
	 * leaves this package:
	 *   authenticate({ email: " Galal@Xhire.net", password: "correct horse" })
	 *     → { id: "3f9a…", email: "galal@xhire.net", type: "recruiter", verified: true }
	 */
	async authenticate({
		email,
		password,
	}: {
		email: string;
		password: string;
	}): Promise<(Pick<User, "id" | "email" | "type"> & { verified: boolean }) | null> {
		const row = await db
			.selectFrom("users")
			.select(["id", "email", "type", "password", "emailVerifiedAt"])
			.where("email", "=", EmailSchema.parse(email))
			.executeTakeFirst();
		if (row === undefined || row.password === null) return null;

		const matches = await checkPassword({ password, stored: row.password });
		if (!matches) return null;
		const user = UserSchema.pick({ id: true, email: true, type: true }).parse({
			id: row.id,
			email: row.email,
			type: row.type,
		});
		return { ...user, verified: row.emailVerifiedAt !== null };
	}

	/**
	 * The verified user with the email, to send a reset code to; null for an unknown or unverified one:
	 *   findVerified(" Galal@Xhire.net") → { id: "3f9a…", email: "galal@xhire.net" }
	 */
	async findVerified(email: string): Promise<Pick<User, "id" | "email"> | null> {
		const row = await db
			.selectFrom("users")
			.select(["id", "email"])
			.where("email", "=", EmailSchema.parse(email))
			.where("emailVerifiedAt", "is not", null)
			.executeTakeFirst();
		if (row === undefined) return null;
		return UserSchema.pick({ id: true, email: true }).parse(row);
	}

	/** Replaces the user's password with its hash: "pbkdf2$100000$<salt>$<hash>". */
	async setPassword(id: UserId, password: string): Promise<void> {
		await db.updateTable("users").set({ password }).where("id", "=", id).execute();
	}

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
}
