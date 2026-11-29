import { newOrganization, newUser } from "@test/fixtures";
import { msOf } from "@xhire/common";
import { sql } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";

import { hashPassword } from "@/cipher";
import { db } from "@/db";
import { Organizations } from "@/models/organizations";
import { Sessions } from "@/models/sessions";
import { Users } from "@/models/users";

/**
 * The sessions (src/models/sessions.ts): started, read from their token with the user's place in
 * their company, moved between companies, extended, a reset's password set, ended.
 */

const sessions = new Sessions();

/** The users a reset's password is set for. */
const users = new Users();

afterEach(() => {
	vi.useRealTimers();
});

/** A session for a new user, in no organization, on Chrome on macOS: its token. */
async function newSession(): Promise<string> {
	return sessions.start({ userId: await newUser(), orgId: null, device: "Chrome on macOS" });
}

describe("Sessions.start", () => {
	it("gives a token once and keeps only its hash", async () => {
		const userId = await newUser();
		const token = await sessions.start({ userId, orgId: null, device: "Chrome on macOS" });

		/** "xs_" and 43 base64url characters. */
		expect(token).toMatch(/^xs_[A-Za-z0-9_-]{43}$/);
		const row = await db
			.selectFrom("sessions")
			.select("tokenHash")
			.where("userId", "=", userId)
			.executeTakeFirstOrThrow();
		expect(row.tokenHash).not.toContain(token.slice(3));
	});

	it("deletes every expired session, whoever's it is", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		await sessions.start({ userId: galal, orgId: null, device: "Firefox on Windows" });
		vi.setSystemTime(Date.now() + msOf("31d"));
		await sessions.start({ userId: omar, orgId: null, device: "Chrome on macOS" });

		const rows = await db
			.selectFrom("sessions")
			.select("userId")
			.where("userId", "in", [galal, omar])
			.execute();
		expect(rows).toEqual([{ userId: omar }]);
	});
});

describe("Sessions.read", () => {
	it("keeps the user agent as the browser sent it, and none when it sent none", async () => {
		const agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0.0.0";
		const sent = await sessions.start({ userId: await newUser(), orgId: null, device: agent });
		const unsent = await sessions.start({ userId: await newUser(), orgId: null, device: null });

		expect((await sessions.read(sent))?.session.device).toBe(agent);
		expect((await sessions.read(unsent))?.session.device).toBeNull();
	});

	it("reads the session its token opens, with its user and their place in its company, without the hash", async () => {
		const userId = await newUser({ firstName: "Galal" });
		const orgId = await newOrganization(userId);
		await new Organizations().setEarlyAccess({ id: orgId, on: true });
		const token = await sessions.start({ userId, orgId, device: "Chrome on macOS" });

		const signedIn = await sessions.read(token);
		expect(signedIn).toMatchObject({
			session: { userId, orgId, device: "Chrome on macOS" },
			user: {
				id: userId,
				email: `${userId}@xhire.net`,
				type: "recruiter",
				firstName: "Galal",
				lastName: null,
				photo: null,
			},
			member: { orgId, role: "admin", earlyAccess: true },
		});
		expect(signedIn?.session).not.toHaveProperty("tokenHash");
	});

	it("reads no member for a session in no company, or in one the user is not in", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const orgId = await newOrganization(galal);
		const [nowhere, outside] = await Promise.all([
			sessions.start({ userId: omar, orgId: null, device: "Chrome on macOS" }),
			sessions.start({ userId: omar, orgId, device: "Safari on iOS" }),
		]);

		expect(await sessions.read(nowhere)).toMatchObject({ member: null });
		expect(await sessions.read(outside)).toMatchObject({ session: { orgId }, member: null });
	});

	it("reads nothing for an unknown token, or after 30 days unused", async () => {
		const token = await newSession();
		expect(await sessions.read("xs_nope")).toBeNull();

		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(Date.now() + msOf("30d"));
		expect(await sessions.read(token)).toBeNull();
	});

	it("extends a session used a day or more after it was last extended", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const token = await newSession();
		const started = await sessions.read(token);

		/** Three hours on: as it was. */
		vi.setSystemTime(Date.now() + msOf("3h"));
		expect(await sessions.read(token)).toEqual(started);

		/** Two days on: seen now, and good for 30 days from now. */
		vi.setSystemTime(Date.now() + msOf("2d"));
		const now = Date.now();
		expect(await sessions.read(token)).toMatchObject({
			session: { lastSeenAt: now, expiresAt: now + msOf("30d") },
		});
	});

	it("reads a session it fails to extend as it was, and extends it on the next read", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const token = await newSession();
		const started = await sessions.read(token);
		vi.setSystemTime(Date.now() + msOf("2d"));

		/** Every write to sessions failing, as D1 would mid-outage. */
		await sql`CREATE TRIGGER sessions_down BEFORE UPDATE ON sessions BEGIN SELECT RAISE(ABORT, 'down'); END`.execute(
			db,
		);
		expect(await sessions.read(token)).toEqual(started);

		/** Writes back: extended now. */
		await sql`DROP TRIGGER sessions_down`.execute(db);
		expect(await sessions.read(token)).toMatchObject({ session: { lastSeenAt: Date.now() } });
	});
});

describe("Sessions.list", () => {
	it("lists the user's live sessions, the most recently used first", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		vi.useFakeTimers({ toFake: ["Date"] });
		await sessions.start({ userId: galal, orgId: null, device: "Safari on iOS" });
		vi.setSystemTime(Date.now() + msOf("31d"));
		await sessions.start({ userId: galal, orgId: null, device: "Firefox on Windows" });
		await sessions.start({ userId: omar, orgId: null, device: "Edge on Windows" });
		vi.setSystemTime(Date.now() + msOf("1h"));
		await sessions.start({ userId: galal, orgId: null, device: "Chrome on macOS" });

		const page = await sessions.list({ userId: galal, limit: 2, after: null });
		expect(page.items.map((session) => session.device)).toEqual([
			"Chrome on macOS",
			"Firefox on Windows",
		]);
		expect(page.next).toBeNull();
	});

	it("pages through the sessions, each page after the cursor the last gave", async () => {
		const userId = await newUser();
		vi.useFakeTimers({ toFake: ["Date"] });
		await sessions.start({ userId, orgId: null, device: "Safari on iOS" });
		vi.setSystemTime(Date.now() + 1);
		await sessions.start({ userId, orgId: null, device: "Firefox on Windows" });
		vi.setSystemTime(Date.now() + 1);
		await sessions.start({ userId, orgId: null, device: "Chrome on macOS" });

		const first = await sessions.list({ userId, limit: 2, after: null });
		expect(first.items.map((session) => session.device)).toEqual([
			"Chrome on macOS",
			"Firefox on Windows",
		]);
		if (first.next === null) throw new Error("The first page gave no cursor");
		const second = await sessions.list({ userId, limit: 2, after: first.next });
		expect(second).toMatchObject({ items: [{ device: "Safari on iOS" }], next: null });
	});
});

describe("Sessions.setOrg", () => {
	it("moves the user's session into a company they are in, and never into another", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const [xhire, xsocial] = await Promise.all([
			newOrganization(galal),
			newOrganization(omar, "Xsocial"),
		]);
		const token = await sessions.start({ userId: galal, orgId: null, device: "Chrome on macOS" });
		const signedIn = await sessions.read(token);
		if (signedIn === null) throw new Error("The session did not start");
		const id = signedIn.session.id;

		expect(await sessions.setOrg({ id, userId: galal, orgId: xsocial })).toBe(false);
		expect(await sessions.setOrg({ id, userId: omar, orgId: xsocial })).toBe(false);
		expect(await sessions.setOrg({ id, userId: galal, orgId: xhire })).toBe(true);
		expect(await sessions.read(token)).toMatchObject({ member: { orgId: xhire, role: "admin" } });
	});
});

describe("Sessions.end", () => {
	it("ends the session its token opens, and only that one", async () => {
		const [ended, remaining] = await Promise.all([newSession(), newSession()]);
		await sessions.end(ended);

		expect(await sessions.read(ended)).toBeNull();
		expect(await sessions.read(remaining)).not.toBeNull();
	});
});

describe("Sessions.endOne", () => {
	it("ends one of the user's sessions, and never another user's", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const token = await sessions.start({ userId: galal, orgId: null, device: "Chrome on macOS" });
		const signedIn = await sessions.read(token);
		if (signedIn === null) throw new Error("The session did not start");

		await sessions.endOne({ userId: omar, id: signedIn.session.id });
		expect(await sessions.read(token)).not.toBeNull();
		await sessions.endOne({ userId: galal, id: signedIn.session.id });
		expect(await sessions.read(token)).toBeNull();
	});
});

describe("Sessions.resetPassword", () => {
	/** A user with a password, the browser a reset code signed in, and another browser of theirs. */
	async function newReset() {
		const user = await users.register({
			email: `${crypto.randomUUID()}@xhire.net`,
			password: await hashPassword("correct horse"),
			type: "candidate",
		});
		if (user === null) throw new Error("The sign-up was refused");
		const [reset, other] = await Promise.all([
			sessions.start({ userId: user.id, orgId: null, device: "Chrome on macOS", reset: true }),
			sessions.start({ userId: user.id, orgId: null, device: "Safari on iOS" }),
		]);
		const signedIn = await sessions.read(reset);
		if (signedIn === null) throw new Error("The session did not start");
		return { user, reset, other, session: signedIn.session };
	}

	/** Whether the password signs the user in. */
	async function signsIn(email: string, password: string): Promise<boolean> {
		return (await users.authenticate({ email, password })) !== null;
	}

	it("grants only a reset code's session, for 10 minutes", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { session, other } = await newReset();

		expect(session.resetExpiresAt).toBe(Date.now() + msOf("10m"));
		expect((await sessions.read(other))?.session.resetExpiresAt).toBeNull();
	});

	it("sets the password and ends every other session, once", async () => {
		const { user, reset, other, session } = await newReset();
		const password = await hashPassword("battery staple");

		expect(await sessions.resetPassword({ id: session.id, userId: user.id, password })).toBe(true);
		expect(await signsIn(user.email, "correct horse")).toBe(false);
		expect(await signsIn(user.email, "battery staple")).toBe(true);
		expect(await sessions.read(other)).toBeNull();
		expect((await sessions.read(reset))?.session.resetExpiresAt).toBeNull();

		const again = await hashPassword("horse battery");
		expect(await sessions.resetPassword({ id: session.id, userId: user.id, password: again })).toBe(
			false,
		);
		expect(await signsIn(user.email, "battery staple")).toBe(true);
	});

	it("changes nothing past the grant's 10 minutes, or for a session with none", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { user, other, session } = await newReset();
		const password = await hashPassword("battery staple");
		const unreset = await sessions.read(other);
		if (unreset === null) throw new Error("The session did not start");

		expect(
			await sessions.resetPassword({ id: unreset.session.id, userId: user.id, password }),
		).toBe(false);
		vi.setSystemTime(Date.now() + msOf("10m"));
		expect(await sessions.resetPassword({ id: session.id, userId: user.id, password })).toBe(false);
		expect(await signsIn(user.email, "correct horse")).toBe(true);
		expect(await sessions.read(other)).not.toBeNull();
	});
});

describe("Sessions.endOthers", () => {
	it("ends every session of the user's but the one kept", async () => {
		const userId = await newUser();
		const [remaining, ended] = await Promise.all([
			sessions.start({ userId, orgId: null, device: "Chrome on macOS" }),
			sessions.start({ userId, orgId: null, device: "Safari on iOS" }),
		]);
		const signedIn = await sessions.read(remaining);
		if (signedIn === null) throw new Error("The session did not start");

		await sessions.endOthers({ userId, id: signedIn.session.id });
		expect(await sessions.read(remaining)).not.toBeNull();
		expect(await sessions.read(ended)).toBeNull();
	});
});
