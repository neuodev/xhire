import {
	type EmailCodeId,
	type EmailCodePurpose,
	msOf,
	newEmailCodeId,
	newUserId,
	type UserId,
} from "@xhire/common";
import { constant, countBy, identity, times } from "remeda";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { EmailCodes } from "@/models/codes";

/** The emailed codes (src/models/codes.ts): started, waited for, capped, checked, discarded. */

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

/** A new code for the user and purpose, which must start: its id and code. */
async function startFor({ userId, purpose }: { userId: UserId; purpose: EmailCodePurpose }) {
	const started = await codes.start({ userId, purpose });
	if (started.status !== "started") throw new Error(`The code came to ${started.status}`);
	return { id: started.id, code: started.code };
}

/** A started code for a new user, to verify their email. */
async function startCode() {
	const userId = await newUser();
	return { userId, ...(await startFor({ userId, purpose: "verify-email" })) };
}

/** A login code for the user at `at` (milliseconds), the clock moved there first. */
async function advanceAndStart({ userId, at }: { userId: UserId; at: number }) {
	vi.setSystemTime(at);
	return startFor({ userId, purpose: "login" });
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

	it("waits a minute before another, giving the pending one's id, then replaces it", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const { userId, id } = await startCode();

		vi.setSystemTime(Date.now() + msOf("30s"));
		expect(await codes.start({ userId, purpose: "verify-email" })).toEqual({
			status: "waiting",
			id,
		});

		vi.setSystemTime(Date.now() + msOf("30s"));
		const next = await startFor({ userId, purpose: "verify-email" });
		const ids = await db
			.selectFrom("emailCodes")
			.select("id")
			.where("userId", "=", userId)
			.execute();
		expect(ids).toEqual([{ id: next.id }]);
		expect(next.id).not.toBe(id);
	});

	it("sends five codes an hour for a purpose, then none until the first is an hour old", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const userId = await newUser();
		const first = Date.now();
		await Array.fromAsync(times(5, identity()), (minute) =>
			advanceAndStart({ userId, at: first + msOf("1m") * minute }),
		);

		vi.setSystemTime(first + msOf("5m"));
		expect(await codes.start({ userId, purpose: "login" })).toEqual({ status: "capped" });
		await startFor({ userId, purpose: "verify-email" });
		vi.setSystemTime(first + msOf("1h"));
		await startFor({ userId, purpose: "login" });
	});

	it("does not count a code whose email failed, so discarded", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const userId = await newUser();
		const first = Date.now();
		await Array.fromAsync(times(4, identity()), (minute) =>
			advanceAndStart({ userId, at: first + msOf("1m") * minute }),
		);

		vi.setSystemTime(first + msOf("4m"));
		await codes.discard((await startFor({ userId, purpose: "login" })).id);
		await startFor({ userId, purpose: "login" });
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

		const wrong = await Array.fromAsync(times(4, identity()), () =>
			codes.check({ id, purpose: "verify-email", code: guess }),
		);
		expect(wrong).toEqual(times(4, constant({ status: "wrong" })));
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
		const login = await startFor({ userId, purpose: "login" });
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

describe("EmailCodes.check, over a day", () => {
	/**
	 * A new login code for the user, a minute after the last, so it is not refused for its wait;
	 * the test sends five, the hour's most.
	 */
	async function nextCode(userId: UserId) {
		return advanceAndStart({ userId, at: Date.now() + msOf("1m") });
	}

	/** The user's wrong guesses kept, for any purpose. */
	async function countFailures(userId: UserId): Promise<number> {
		const rows = await db
			.selectFrom("emailCodeFailures")
			.select("attempt")
			.where("userId", "=", userId)
			.execute();
		return rows.length;
	}

	/** Five wrong guesses at the code, one after another, its last expiring it. */
	async function failFive(started: { id: EmailCodeId; code: string }) {
		await Array.fromAsync(times(5, identity()), () =>
			codes.check({ id: started.id, purpose: "login", code: wrongGuess(started.code) }),
		);
	}

	it("locks the user's codes for a purpose after 20 wrong guesses a day, then lets them in", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const userId = await newUser();
		const verify = await startFor({ userId, purpose: "verify-email" });
		await Array.fromAsync(times(4, identity()), async () => failFive(await nextCode(userId)));
		expect(await countFailures(userId)).toBe(20);

		const locked = await nextCode(userId);
		expect(await codes.check({ id: locked.id, purpose: "login", code: locked.code })).toEqual({
			status: "locked",
		});
		expect(
			await codes.check({ id: verify.id, purpose: "verify-email", code: verify.code }),
		).toEqual({ status: "accepted", userId });

		vi.setSystemTime(Date.now() + msOf("1d"));
		const tomorrow = await nextCode(userId);
		expect(await countFailures(userId)).toBe(0);
		expect(await codes.check({ id: tomorrow.id, purpose: "login", code: tomorrow.code })).toEqual({
			status: "accepted",
			userId,
		});
	});

	it("keeps only the wrong guesses, not the right one", async () => {
		const { userId, id, code } = await startCode();

		await codes.check({ id, purpose: "verify-email", code: wrongGuess(code) });
		await codes.check({ id, purpose: "verify-email", code });
		expect(await countFailures(userId)).toBe(1);
	});
});

describe("EmailCodes.discard", () => {
	it("deletes the code, so another can be sent at once", async () => {
		const { userId, id, code } = await startCode();

		await codes.discard(id);
		expect(await codes.check({ id, purpose: "verify-email", code })).toEqual({
			status: "expired",
		});
		expect(await codes.start({ userId, purpose: "verify-email" })).toMatchObject({
			status: "started",
		});
	});
});
