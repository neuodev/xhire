import { msOf, newEmailCodeId, newUserId, type UserId } from "@xhire/common";
import { countBy, times } from "remeda";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { EmailCodes } from "@/models/codes";

/** The emailed codes (src/models/codes.ts): started, checked, discarded. */

const codes = new EmailCodes();

afterEach(() => {
	vi.useRealTimers();
});

/** A user to send codes to. */
async function newUser(): Promise<UserId> {
	const id = newUserId();
	await db
		.insertInto("users")
		.values({ id, email: `${id}@xhire.net`, type: "candidate", createdAt: Date.now() })
		.execute();
	return id;
}

/** A started code for a new user, to verify their email. */
async function startCode() {
	const userId = await newUser();
	const started = await codes.start({ userId, purpose: "verify-email" });
	if (started === null) throw new Error("The code did not start");
	return { userId, ...started };
}

/** A guess that is not `code`: its first digit moved on by one. */
function wrongGuess(code: string): string {
	return `${(Number(code.at(0)) + 1) % 10}${code.slice(1)}`;
}

describe("EmailCodes.start", () => {
	it("gives six digits once and keeps only their hash", async () => {
		const { id, code } = await startCode();

		expect(code).toMatch(/^\d{6}$/);
		const row = await db
			.selectFrom("emailCodes")
			.select("hash")
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
		expect(row.hash).toMatch(/^[0-9a-f]{64}$/);
		expect(row.hash).not.toContain(code);
	});

	it("waits a minute before another, which replaces the first", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { userId, id } = await startCode();

		vi.setSystemTime(Date.now() + msOf("30s"));
		expect(await codes.start({ userId, purpose: "verify-email" })).toBeNull();

		vi.setSystemTime(Date.now() + msOf("30s"));
		const next = await codes.start({ userId, purpose: "verify-email" });
		const ids = await db
			.selectFrom("emailCodes")
			.select("id")
			.where("userId", "=", userId)
			.execute();
		expect(ids).toEqual([{ id: next?.id }]);
		expect(next?.id).not.toBe(id);
	});

	it("keeps the user's code for another purpose, and deletes every expired code", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const stale = await startCode();
		vi.setSystemTime(Date.now() + msOf("10m"));
		const { userId, id } = await startCode();

		await codes.start({ userId, purpose: "login" });
		const rows = await db.selectFrom("emailCodes").select("id").execute();
		const ids = rows.map((row) => row.id);
		expect(ids).toContain(id);
		expect(ids).not.toContain(stale.id);
	});
});

describe("EmailCodes.check", () => {
	it("accepts the code once, for the user it was sent to", async () => {
		const { userId, id, code } = await startCode();

		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "accepted",
			userId,
		});
		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
	});

	it("counts wrong guesses, expires the code on the fifth, then refuses even the right one", async () => {
		const { id, code } = await startCode();
		const guess = wrongGuess(code);

		for (const _ of Array.from({ length: 4 }))
			expect(await codes.check({ id, purpose: "verify-email", code: guess })).toEqual({
				status: "wrong",
			});
		expect(await codes.check({ id, purpose: "verify-email", code: guess })).toEqual({
			status: "expired",
		});
		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
	});

	it("counts only five of ten wrong guesses sent at once, then refuses the right one", async () => {
		const { id, code } = await startCode();
		const guess = wrongGuess(code);

		const checks = await Promise.all(
			times(10, () => codes.check({ id, purpose: "verify-email", code: guess })),
		);
		expect(countBy(checks, (check) => check.status)).toEqual({ wrong: 4, expired: 6 });
		const row = await db
			.selectFrom("emailCodes")
			.select("attempts")
			.where("id", "=", id)
			.executeTakeFirstOrThrow();
		expect(row.attempts).toBe(5);
		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
	});

	it("verifies the email as a verify-email code is used, and not for another purpose", async () => {
		const { userId, id, code } = await startCode();
		const login = await codes.start({ userId, purpose: "login" });
		if (login === null) throw new Error("The code did not start");
		const readVerified = async () =>
			(
				await db
					.selectFrom("users")
					.select("emailVerifiedAt")
					.where("id", "=", userId)
					.executeTakeFirstOrThrow()
			).emailVerifiedAt;

		await codes.check({ id: login.id, purpose: "login", code: login.code });
		expect(await readVerified()).toBeNull();
		await codes.check({ id, purpose: "verify-email", code });
		expect(await readVerified()).toEqual(expect.any(Number));
	});

	it("accepts only one of two right guesses sent at once", async () => {
		const { userId, id, code } = await startCode();

		const checks = await Promise.all(
			times(2, () => codes.check({ id, purpose: "verify-email", code })),
		);
		expect(checks).toContainEqual({ status: "accepted", userId });
		expect(checks).toContainEqual({ status: "expired" });
	});

	it("refuses it for another purpose, an unknown id, or after 10 minutes", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { id, code } = await startCode();

		expect(await codes.check({ id, purpose: "login", code })).toEqual({ status: "expired" });
		expect(await codes.check({ id: newEmailCodeId(), purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
		vi.setSystemTime(Date.now() + msOf("10m"));
		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
	});
});

describe("EmailCodes.discard", () => {
	it("deletes the code, so another can be sent at once", async () => {
		const { userId, id, code } = await startCode();

		await codes.discard(id);
		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
		expect(await codes.start({ userId, purpose: "verify-email" })).not.toBeNull();
	});
});
