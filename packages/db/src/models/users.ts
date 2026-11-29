import { batch as inGroups, newUserId, type UserId } from "@xhire/common";

import { checkPassword } from "@/cipher";
import { batch, db } from "@/db";
import { MAX_ATTEMPTS, SPENT_HASH } from "@/models/codes";
import {
	EmailSchema,
	type OAuthProvider,
	type SignUpType,
	SignUpTypeSchema,
	type User,
	type UserName,
	UserNameWriteSchema,
	UserSchema,
} from "@/schemas/auth";

/** The most ids one query of byIds binds: D1 takes at most 100 parameters a query. */
const IDS_PER_QUERY = 100;

/** The column a provider's account is linked in: "google" → googleId (google_id). */
function providerColumn(provider: OAuthProvider) {
	return `${provider}Id` as const;
}

/** Everyone who signs in (users): candidates, recruiters and our staff. */
export class Users {
	/**
	 * Signs up an email, unverified until its code is entered, and gives the user to send the code
	 * to. Signing up again before verifying takes the new password and type, so an abandoned sign-up
	 * can be finished; a verified email is taken, and gives null:
	 *   register({ email: " Galal@Xhire.net", password: "pbkdf2$…", type: "recruiter" })
	 *     → { id: "3f9a…", email: "galal@xhire.net" }
	 * In the same batch, signing up again spends the code pending from before, which was sent for
	 * the old password: entered, it would verify the account with someone else's. It is spent, not
	 * deleted, so it still holds the minute's wait before the next code (EmailCodes.start): signing
	 * up again is no way round the wait. Its hash no longer matches any guess, even one counted
	 * before it was spent, and it takes no more guesses:
	 *   code sent 20 s ago, signed up again → the code spent; a new one only 40 s from now
	 */
	async register({
		email,
		password,
		type,
	}: {
		/** The email they sign up with, normalized here: " Galal@Xhire.net" → "galal@xhire.net". */
		email: string;
		/** Its hash: "pbkdf2$100000$<salt>$<hash>". */
		password: string;
		/** The type sign-up picked. */
		type: SignUpType;
	}): Promise<Pick<User, "id" | "email"> | null> {
		const normalized = EmailSchema.parse(email);

		/** The unverified sign-up of the email, if any: the one signing up again takes over. */
		const unverified = db
			.selectFrom("users")
			.select("id")
			.where("email", "=", normalized)
			.where("emailVerifiedAt", "is", null);

		/**
		 * Its pending code spent, then the user added, or the unverified one given the new password
		 * and type; a verified email's row is left alone, so nothing is returned.
		 */
		const [, registered] = await batch([
			db
				.updateTable("emailCodes")
				.set({ hash: SPENT_HASH, attempts: MAX_ATTEMPTS })
				.where("purpose", "=", "verify-email")
				.where("userId", "in", unverified),
			db
				.insertInto("users")
				.values({
					id: newUserId(),
					email: normalized,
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
		/** The email typed, normalized here. */
		email: string;
		/** The password typed, in plain text, checked against the hash kept. */
		password: string;
	}): Promise<(Pick<User, "id" | "email" | "type"> & { verified: boolean }) | null> {
		const row = await db
			.selectFrom("users")
			.select(["id", "email", "type", "password", "emailVerifiedAt"])
			.where("email", "=", EmailSchema.parse(email))
			.executeTakeFirst();
		if (row === undefined || row.password === null) return null;

		/** The password checked against its hash; a wrong one signs nobody in. */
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
	 * The verified user with the email, to send a reset code to or link a provider to; null for an
	 * unknown or unverified one:
	 *   findVerified(" Galal@Xhire.net") → { id: "3f9a…", email: "galal@xhire.net", type: "recruiter" }
	 */
	async findVerified(email: string): Promise<Pick<User, "id" | "email" | "type"> | null> {
		const row = await db
			.selectFrom("users")
			.select(["id", "email", "type"])
			.where("email", "=", EmailSchema.parse(email))
			.where("emailVerifiedAt", "is not", null)
			.executeTakeFirst();
		if (row === undefined) return null;
		return UserSchema.pick({ id: true, email: true, type: true }).parse(row);
	}

	/**
	 * The user the provider's account is linked to; null for none:
	 *   findByProvider({ provider: "google", id: "1047…" }) → { id: "3f9a…", type: "recruiter" }
	 */
	async findByProvider({
		provider,
		id,
	}: {
		/** The provider that signed them in. */
		provider: OAuthProvider;
		/** Their id there: Google's `sub`. */
		id: string;
	}): Promise<Pick<User, "id" | "type"> | null> {
		const row = await db
			.selectFrom("users")
			.select(["id", "type"])
			.where(providerColumn(provider), "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;
		return UserSchema.pick({ id: true, type: true }).parse(row);
	}

	/** Links the provider's account to the user, replacing any linked before. */
	async linkProvider({
		provider,
		id,
		userId,
	}: {
		/** The provider whose account is linked. */
		provider: OAuthProvider;
		/** Their id there: Google's `sub`. */
		id: string;
		/** The user it is linked to. */
		userId: UserId;
	}): Promise<void> {
		await db
			.updateTable("users")
			.set({ [providerColumn(provider)]: id })
			.where("id", "=", userId)
			.execute();
	}

	/**
	 * Signs up with a provider, which verified the email: a user of `type`, verified, named and
	 * linked to its account, and their id. An unverified sign-up of the email is taken over, its
	 * password cleared, as it was never proven theirs, and its pending code deleted: the email is
	 * verified now, so no code is asked for again, and no wait is left to keep (unlike `register`,
	 * which spends it). A name part the provider sent is kept as setName keeps one, so an empty or
	 * over-long part throws. A verified email is taken, and gives null:
	 *   registerWithProvider({ provider: "google", id: "1047…", email: "galal@xhire.net",
	 *     type: "recruiter", firstName: "Galal", lastName: null }) → "3f9a…"
	 */
	async registerWithProvider({
		provider,
		id,
		email,
		type,
		firstName,
		lastName,
	}: {
		/** The provider that signed them in. */
		provider: OAuthProvider;
		/** Their id there: Google's `sub`. */
		id: string;
		/** The type sign-up picked, or the one they picked after (auth/google.ts). */
		type: SignUpType;
	} & Pick<User, "email" | "firstName" | "lastName">): Promise<UserId | null> {
		const normalized = EmailSchema.parse(email);
		const now = Date.now();

		/**
		 * What the user is given, new or taken over: verified now, linked, named as setName keeps a
		 * name (UserNameSchema), and no password.
		 */
		const user = {
			password: null,
			type: SignUpTypeSchema.parse(type),
			emailVerifiedAt: now,
			[providerColumn(provider)]: id,
			...UserNameWriteSchema.required().parse({ firstName, lastName }),
		};

		/** The unverified sign-up of the email, if any, which this one takes over. */
		const unverified = db
			.selectFrom("users")
			.select("id")
			.where("email", "=", normalized)
			.where("emailVerifiedAt", "is", null);

		/**
		 * Its pending code deleted, then the user added, or the unverified one taken over; a verified
		 * email's row is left alone, so nothing is returned.
		 */
		const [, registered] = await batch([
			db
				.deleteFrom("emailCodes")
				.where("purpose", "=", "verify-email")
				.where("userId", "in", unverified),
			db
				.insertInto("users")
				.values({ id: newUserId(), email: normalized, createdAt: now, ...user })
				.onConflict((conflict) =>
					conflict.column("email").doUpdateSet(user).where("users.emailVerifiedAt", "is", null),
				)
				.returning("id"),
		]);
		const row = registered?.rows.at(0);
		if (row === undefined) return null;
		return UserSchema.shape.id.parse(row.id);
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

	/**
	 * The newest `limit` users, newest first, for the development tools' account switcher alone
	 * (web/src/server/accounts.ts, refused on xhire.net): a palette of the latest accounts to
	 * become, not a list of everyone, so it pages through nothing.
	 */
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
	 * The users with these ids, as many queries as D1 needs; an id with no user (a deleted
	 * account) is left out, and none ask nothing:
	 *   byIds(["3f9a…", "9c0d…"]), 9c0d… deleted → [{ id: "3f9a…", firstName: "Omar", … }]
	 *   250 ids → ⌈250 / 100⌉ = 3 queries, of 100, 100 and 50
	 */
	async byIds(ids: readonly UserId[]): Promise<User[]> {
		const pages = await Promise.all(
			inGroups(ids, IDS_PER_QUERY).map((group) =>
				db
					.selectFrom("users")
					.select(UserSchema.keyof().options)
					.where("id", "in", group)
					.execute(),
			),
		);
		return pages.flat().map((row) => UserSchema.parse(row));
	}

	/** The user with this id; null for none, a deleted account. */
	async byId(id: UserId): Promise<User | null> {
		const row = await db
			.selectFrom("users")
			.select(UserSchema.keyof().options)
			.where("id", "=", id)
			.executeTakeFirst();
		if (row === undefined) return null;
		return UserSchema.parse(row);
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
	 *   setName("3f9a…", { firstName: " Omar " }) → "Omar", the last name kept
	 * Each part is trimmed and at most MAX_USER_NAME_LENGTH characters (UserNameSchema), whatever
	 * form sent it; a longer or empty one throws, and nothing is saved.
	 */
	async setName(id: UserId, name: Partial<UserName>): Promise<void> {
		await db
			.updateTable("users")
			.set(UserNameWriteSchema.parse(name))
			.where("id", "=", id)
			.execute();
	}

	/**
	 * The user's photo's key, null for none; throws for an unknown user:
	 *   readPhoto("3f9a…") → "photos/3f9a…/8c2e….jpg"
	 */
	async readPhoto(id: UserId): Promise<string | null> {
		const row = await db
			.selectFrom("users")
			.select("photo")
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
		return row.photo;
	}

	/** Sets the user's photo to its key in the private bucket, or none for null. */
	async setPhoto(id: UserId, photo: string | null): Promise<void> {
		await db.updateTable("users").set({ photo }).where("id", "=", id).execute();
	}
}
