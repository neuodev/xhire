import { addMember, newOrganization, newUser } from "@test/fixtures";
import { msOf } from "@xhire/common";
import { sql } from "kysely";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db";
import { Members } from "@/models/members";
import { Organizations } from "@/models/organizations";
import { Sessions } from "@/models/sessions";

/**
 * The sessions (src/models/sessions.ts): started, read from their token with the user's place in
 * their company, moved between companies, extended, ended.
 */

const sessions = new Sessions();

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
	it("reads the session its token opens, with its user and their place in its company, without the hash", async () => {
		const userId = await newUser({ firstName: "Galal" });
		const orgId = await newOrganization(userId);
		await new Organizations().setEarlyAccess({ id: orgId, on: true });
		const token = await sessions.start({ userId, orgId, device: "Chrome on macOS" });

		const signedIn = await sessions.read(token);
		expect(signedIn).toMatchObject({
			session: { userId, orgId, device: "Chrome on macOS" },
			user: { id: userId, type: "recruiter", firstName: "Galal" },
			member: { orgId, role: "admin", earlyAccess: true },
		});
		expect(signedIn?.session).not.toHaveProperty("tokenHash");
	});

	it("reads no member for a session in no company, or in one the user has left", async () => {
		const [galal, omar] = await Promise.all([newUser(), newUser()]);
		const orgId = await newOrganization(galal);
		await addMember({ orgId, userId: omar, role: "member" });
		const [nowhere, left] = await Promise.all([
			sessions.start({ userId: omar, orgId: null, device: "Chrome on macOS" }),
			sessions.start({ userId: omar, orgId, device: "Safari on iOS" }),
		]);
		await new Members().remove({ orgId, userId: omar });

		expect(await sessions.read(nowhere)).toMatchObject({ member: null });
		expect(await sessions.read(left)).toMatchObject({ session: { orgId }, member: null });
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

		const devices = (await sessions.list(galal)).map((session) => session.device);
		expect(devices).toEqual(["Chrome on macOS", "Firefox on Windows"]);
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
		const [ended, kept] = await Promise.all([newSession(), newSession()]);
		await sessions.end(ended);

		expect(await sessions.read(ended)).toBeNull();
		expect(await sessions.read(kept)).not.toBeNull();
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

describe("Sessions.endOthers", () => {
	it("ends every session of the user's but the one kept", async () => {
		const userId = await newUser();
		const [kept, ended] = await Promise.all([
			sessions.start({ userId, orgId: null, device: "Chrome on macOS" }),
			sessions.start({ userId, orgId: null, device: "Safari on iOS" }),
		]);
		const signedIn = await sessions.read(kept);
		if (signedIn === null) throw new Error("The session did not start");

		await sessions.endOthers({ userId, id: signedIn.session.id });
		expect(await sessions.read(kept)).not.toBeNull();
		expect(await sessions.read(ended)).toBeNull();
	});
});
