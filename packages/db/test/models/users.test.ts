import { type EmailCodePurpose, msOf, newUserId, type UserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { hashPassword } from "@/cipher";
import { db } from "@/db";
import { EmailCodes } from "@/models/codes";
import { Users } from "@/models/users";
import { MAX_USER_NAME_LENGTH, type UserType } from "@/schemas/auth";

/**
 * The users (src/models/users.ts): signed up, signed in and verified, found for a reset and their
 * password replaced, listed, read by id, staff told apart, their name and photo saved and read.
 */

const users = new Users();

/** The codes a sign-up sends, to see which it spends. */
const codes = new EmailCodes();

afterEach(() => {
	vi.useRealTimers();
});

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

/** A new code for the user and purpose, which must start: its id and code. */
async function startFor({ userId, purpose }: { userId: UserId; purpose: EmailCodePurpose }) {
	const started = await codes.start({ userId, purpose });
	if (started.status !== "started") throw new Error(`The code came to ${started.status}`);
	return { id: started.id, code: started.code };
}

/** Verifies the user's email as signing up does: the code emailed to it, entered. */
async function verify(userId: UserId): Promise<void> {
	const started = await startFor({ userId, purpose: "verify-email" });
	const checked = await codes.check({
		id: started.id,
		purpose: "verify-email",
		code: started.code,
	});
	if (checked.status !== "accepted") throw new Error(`The code came to ${checked.status}`);
}

/** The user's password hash, type and verification, as stored. */
async function readSignUp(id: UserId) {
	return db
		.selectFrom("users")
		.select(["password", "type", "emailVerifiedAt"])
		.where("id", "=", id)
		.executeTakeFirstOrThrow();
}

describe("Users.register", () => {
	it("signs up a trimmed, lower case email, unverified", async () => {
		const user = await users.register({
			email: " Omar.Signup@Xhire.net ",
			password: "pbkdf2$100000$a$b",
			type: "recruiter",
		});

		expect(user).toEqual({ id: expect.any(String), email: "omar.signup@xhire.net" });
		if (user === null) throw new Error("The sign-up was refused");
		expect(await readSignUp(user.id)).toEqual({
			password: "pbkdf2$100000$a$b",
			type: "recruiter",
			emailVerifiedAt: null,
		});
	});

	it("takes the new password and type before the email is verified, and none after", async () => {
		const email = "ahmed.signup@xhire.net";
		const first = await users.register({ email, password: "pbkdf2$1$a$b", type: "recruiter" });
		const again = await users.register({ email, password: "pbkdf2$1$c$d", type: "candidate" });

		expect(again).toEqual(first);
		if (again === null) throw new Error("The sign-up was refused");
		expect(await readSignUp(again.id)).toMatchObject({
			password: "pbkdf2$1$c$d",
			type: "candidate",
		});

		await verify(again.id);
		expect(await readSignUp(again.id)).toMatchObject({ emailVerifiedAt: expect.any(Number) });
		expect(await users.register({ email, password: "pbkdf2$1$e$f", type: "recruiter" })).toBeNull();
		expect(await readSignUp(again.id)).toMatchObject({ password: "pbkdf2$1$c$d" });
	});

	it("spends the code sent for the old password, and no other", async () => {
		const email = "mahmoud.signup@xhire.net";
		const user = await users.register({ email, password: "pbkdf2$1$a$b", type: "candidate" });
		if (user === null) throw new Error("The sign-up was refused");
		const verify = await startFor({ userId: user.id, purpose: "verify-email" });
		const reset = await startFor({ userId: user.id, purpose: "reset-password" });

		await users.register({ email, password: "pbkdf2$1$c$d", type: "candidate" });
		await expect(
			codes.check({ id: verify.id, purpose: "verify-email", code: verify.code }),
		).resolves.toEqual({ status: "expired" });
		await expect(
			codes.check({ id: reset.id, purpose: "reset-password", code: reset.code }),
		).resolves.toEqual({ status: "accepted", userId: user.id });
	});

	it("keeps the minute's wait for a new code across signing up again", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const email = "ibrahim.signup@xhire.net";
		const user = await users.register({ email, password: "pbkdf2$1$a$b", type: "candidate" });
		if (user === null) throw new Error("The sign-up was refused");
		const first = await startFor({ userId: user.id, purpose: "verify-email" });

		vi.setSystemTime(Date.now() + msOf("20s"));
		await users.register({ email, password: "pbkdf2$1$c$d", type: "candidate" });
		expect(await codes.start({ userId: user.id, purpose: "verify-email" })).toEqual({
			status: "waiting",
			id: first.id,
		});
		vi.setSystemTime(Date.now() + msOf("40s"));
		await startFor({ userId: user.id, purpose: "verify-email" });
	});

	it("refuses a right guess counted before signing up again spent its code", async () => {
		const email = "yassin.signup@xhire.net";
		const user = await users.register({ email, password: "pbkdf2$1$a$b", type: "candidate" });
		if (user === null) throw new Error("The sign-up was refused");
		const verify = await startFor({ userId: user.id, purpose: "verify-email" });

		/**
		 * The guess is counted as the sign-up's batch goes out, and compared once it has spent the
		 * code; counted after it instead, it finds no guesses left. Either way, refused.
		 */
		const [checked] = await Promise.all([
			codes.check({ id: verify.id, purpose: "verify-email", code: verify.code }),
			users.register({ email, password: "pbkdf2$1$c$d", type: "candidate" }),
		]);
		expect(checked).toEqual({ status: "expired" });
	});

	it("refuses anything but an email", async () => {
		await expect(
			users.register({ email: "galal@xhire", password: "pbkdf2$1$a$b", type: "candidate" }),
		).rejects.toThrow();
	});
});

describe("Users.authenticate", () => {
	it("gives the user an email and password sign in, and whether the email is verified", async () => {
		const user = await users.register({
			email: "karim.signin@xhire.net",
			password: await hashPassword("correct horse"),
			type: "recruiter",
		});
		if (user === null) throw new Error("The sign-up was refused");
		const signIn = { email: " Karim.Signin@Xhire.net", password: "correct horse" };

		expect(await users.authenticate(signIn)).toEqual({
			...user,
			type: "recruiter",
			verified: false,
		});
		await verify(user.id);
		expect(await users.authenticate(signIn)).toEqual({
			...user,
			type: "recruiter",
			verified: true,
		});
	});

	it("gives null for a wrong password, an unknown email, or a user with no password", async () => {
		await users.register({
			email: "tarek.signin@xhire.net",
			password: await hashPassword("correct horse"),
			type: "candidate",
		});
		await newUser({ email: "youssef.signin@xhire.net" });

		const wrong = { email: "tarek.signin@xhire.net", password: "wrong horse" };
		const unknown = { email: "nobody.signin@xhire.net", password: "correct horse" };
		const none = { email: "youssef.signin@xhire.net", password: "correct horse" };
		expect(await users.authenticate(wrong)).toBeNull();
		expect(await users.authenticate(unknown)).toBeNull();
		expect(await users.authenticate(none)).toBeNull();
	});
});

describe("Users.findVerified", () => {
	it("gives the verified user with the email, and null for an unverified or unknown one", async () => {
		const user = await users.register({
			email: "hany.reset@xhire.net",
			password: await hashPassword("correct horse"),
			type: "recruiter",
		});
		if (user === null) throw new Error("The sign-up was refused");

		expect(await users.findVerified(" Hany.Reset@Xhire.net")).toBeNull();
		await verify(user.id);
		expect(await users.findVerified(" Hany.Reset@Xhire.net")).toEqual({
			...user,
			type: "recruiter",
		});
		expect(await users.findVerified("nobody.reset@xhire.net")).toBeNull();
	});
});

describe("Users.findByProvider and linkProvider", () => {
	it("finds the user a Google account is linked to, and none before", async () => {
		const id = await newUser({ email: "omar.google@xhire.net", type: "recruiter" });
		const account = { provider: "google", id: "1047-omar" } as const;

		expect(await users.findByProvider(account)).toBeNull();
		await users.linkProvider({ ...account, userId: id });
		expect(await users.findByProvider(account)).toEqual({ id, type: "recruiter" });
	});
});

describe("Users.registerWithProvider", () => {
	/** A Google account signing up as a candidate, with `email`. */
	const signUp = (email: string, id = "1047") =>
		users.registerWithProvider({
			provider: "google",
			id,
			email,
			type: "candidate",
			firstName: "Ahmed",
			lastName: null,
		});

	it("signs up the email verified, named and linked, with no password", async () => {
		const userId = await signUp(" Ahmed.Google@Xhire.net", "1047-ahmed");

		if (userId === null) throw new Error("The sign-up was refused");
		expect(await users.byId(userId)).toMatchObject({
			email: "ahmed.google@xhire.net",
			type: "candidate",
			firstName: "Ahmed",
			lastName: null,
		});
		expect(await readSignUp(userId)).toEqual({
			password: null,
			type: "candidate",
			emailVerifiedAt: expect.any(Number),
		});
		expect(await users.findByProvider({ provider: "google", id: "1047-ahmed" })).toEqual({
			id: userId,
			type: "candidate",
		});
	});

	it("keeps the provider's name as setName would, refusing one over MAX_USER_NAME_LENGTH", async () => {
		const signedUp = await users.registerWithProvider({
			provider: "google",
			id: "1047-yassin",
			email: "yassin.google@xhire.net",
			type: "recruiter",
			firstName: " Yassin ",
			lastName: null,
		});
		if (signedUp === null) throw new Error("The sign-up was refused");
		expect(await users.readName(signedUp)).toEqual({ firstName: "Yassin", lastName: null });

		await expect(
			users.registerWithProvider({
				provider: "google",
				id: "1047-long",
				email: "long.google@xhire.net",
				type: "recruiter",
				firstName: "Y".repeat(MAX_USER_NAME_LENGTH + 1),
				lastName: null,
			}),
		).rejects.toThrow();
		expect(await users.findVerified("long.google@xhire.net")).toBeNull();
	});

	it("takes over an unverified sign-up, clearing its password and deleting its code", async () => {
		const email = "mostafa.google@xhire.net";
		const pending = await users.register({ email, password: "pbkdf2$1$a$b", type: "recruiter" });
		if (pending === null) throw new Error("The sign-up was refused");
		const verify = await startFor({ userId: pending.id, purpose: "verify-email" });

		expect(await signUp(email, "1047-mostafa")).toBe(pending.id);
		expect(await readSignUp(pending.id)).toEqual({
			password: null,
			type: "candidate",
			emailVerifiedAt: expect.any(Number),
		});
		await expect(
			codes.check({ id: verify.id, purpose: "verify-email", code: verify.code }),
		).resolves.toEqual({ status: "expired" });
	});

	it("gives null for a verified email, which is taken", async () => {
		const email = "hassan.google@xhire.net";
		const user = await users.register({ email, password: "pbkdf2$1$a$b", type: "recruiter" });
		if (user === null) throw new Error("The sign-up was refused");
		await verify(user.id);

		expect(await signUp(email, "1047-hassan")).toBeNull();
		expect(await readSignUp(user.id)).toMatchObject({ password: "pbkdf2$1$a$b" });
	});
});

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

describe("Users.byIds and byId", () => {
	it("reads the users asked for, leaving out an id with no user", async () => {
		const id = await newUser({ email: "karim@xhire.net" });
		await users.setName(id, { firstName: "Karim" });

		expect(await users.byIds([id, newUserId()])).toEqual([
			{
				id,
				email: "karim@xhire.net",
				firstName: "Karim",
				lastName: null,
				photo: null,
				type: "candidate",
			},
		]);
		expect(await users.byId(id)).toMatchObject({ id, firstName: "Karim" });
		expect(await users.byId(newUserId())).toBeNull();
	});

	it("reads more users than one query of D1 binds, and none for no ids", async () => {
		/** 250 users, more than D1's 100 parameters a query: ⌈250 / 100⌉ = 3 queries. */
		const ids = await Promise.all(
			Array.from({ length: 250 }, (_, index) => newUser({ email: `bulk.${index}@xhire.net` })),
		);

		const read = await users.byIds(ids);

		expect(read.map((user) => user.id).sort()).toEqual([...ids].sort());
		expect(await users.byIds([])).toEqual([]);
	});
});

describe("Users.setPhoto", () => {
	it("sets the photo's key, and takes it off", async () => {
		const id = await newUser({ email: "mahmoud.photo@xhire.net" });
		expect(await users.readPhoto(id)).toBeNull();

		await users.setPhoto(id, `photos/${id}/8c2e.jpg`);
		expect(await users.readPhoto(id)).toBe(`photos/${id}/8c2e.jpg`);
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

	it("trims each part, and refuses an empty one or one over MAX_USER_NAME_LENGTH", async () => {
		const id = await newUser({ email: "tarek@xhire.net" });

		await users.setName(id, { firstName: " Tarek ", lastName: "Nabil" });
		await expect(users.setName(id, { firstName: " " })).rejects.toThrow();
		await expect(
			users.setName(id, { lastName: "N".repeat(MAX_USER_NAME_LENGTH + 1) }),
		).rejects.toThrow();
		expect(await users.readName(id)).toEqual({ firstName: "Tarek", lastName: "Nabil" });
	});
});
