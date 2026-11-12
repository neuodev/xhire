import { msOf, newOrgId, newUserId, type UserId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { Sessions } from "@/models/sessions";

/** The sessions (src/models/sessions.ts): started, read from their token, extended, ended. */

const sessions = new Sessions();

afterEach(() => {
	vi.useRealTimers();
});

/** A user to sign in, as sessions belong to one. */
async function newUser(): Promise<UserId> {
	const id = newUserId();
	await db
		.insertInto("users")
		.values({ id, email: `${id}@xhire.net`, type: "recruiter", createdAt: Date.now() })
		.execute();
	return id;
}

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
	it("reads the session its token opens, in its organization, without the hash", async () => {
		const userId = await newUser();
		const orgId = newOrgId();
		const token = await sessions.start({ userId, orgId, device: "Chrome on macOS" });

		const session = await sessions.read(token);
		expect(session).toMatchObject({ userId, orgId, device: "Chrome on macOS" });
		expect(session).not.toHaveProperty("tokenHash");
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
			lastSeenAt: now,
			expiresAt: now + msOf("30d"),
		});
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
