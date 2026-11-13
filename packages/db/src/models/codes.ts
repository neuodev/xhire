import {
	asUserId,
	CODE_LIFETIME_MS,
	type EmailCodeId,
	type EmailCodePurpose,
	msOf,
	newEmailCodeId,
	type UserId,
} from "@xhire/common";

import { hashToken } from "@/cipher";
import { batch, db } from "@/db";
import type { CodeCheck } from "@/schemas/auth";

/** How many digits a code has: "048213". */
const CODE_DIGITS = 6;

/** The wrong guesses a code takes before it stops working. */
const MAX_ATTEMPTS = 5;

/** The wait before another code for the same user and purpose: 60 seconds. */
const RESEND_AFTER_MS = msOf("60s");

/**
 * The one-time codes we email (email_codes), each kept as a SHA-256 until used. A user has one
 * pending code per purpose: a new one replaces it.
 *
 *   await codes.start({ userId, purpose: "login" })              → { id: "0b6f…", code: "048213" }
 *   await codes.check({ id, purpose: "login", code: "111111" })  → { status: "wrong" }
 *   await codes.check({ id, purpose: "login", code: "048213" })  → { status: "accepted", userId }
 *   await codes.check({ id, purpose: "login", code: "048213" })  → { status: "expired" }
 */
export class EmailCodes {
	/**
	 * A new code for the user and purpose, shown only now; null while the last one is under a minute
	 * old. It replaces their pending one, and every expired code is deleted in the same batch.
	 */
	async start({
		userId,
		purpose,
	}: {
		userId: UserId;
		purpose: EmailCodePurpose;
	}): Promise<{ id: EmailCodeId; code: string } | null> {
		const now = Date.now();

		/** The pending code, sent 30 seconds ago → null; 2 minutes ago → replaced. */
		const pending = await db
			.selectFrom("emailCodes")
			.select("createdAt")
			.where("userId", "=", userId)
			.where("purpose", "=", purpose)
			.executeTakeFirst();
		if (pending !== undefined && now - pending.createdAt < RESEND_AFTER_MS) return null;

		const id = newEmailCodeId();
		const code = newCode();
		await batch([
			db
				.deleteFrom("emailCodes")
				.where((eb) =>
					eb.or([
						eb("expiresAt", "<=", now),
						eb.and([eb("userId", "=", userId), eb("purpose", "=", purpose)]),
					]),
				),
			db.insertInto("emailCodes").values({
				id,
				userId,
				purpose,
				hash: await hashToken(code),
				expiresAt: now + CODE_LIFETIME_MS,
				createdAt: now,
			}),
		]);
		return { id, code };
	}

	/**
	 * Checks a guess at the code: a right one is used up as it is accepted, so it works once even
	 * when two guesses race; a wrong one counts against the code's five, and the fifth expires it.
	 */
	async check({
		id,
		purpose,
		code,
	}: {
		id: EmailCodeId;
		purpose: EmailCodePurpose;
		code: string;
	}): Promise<CodeCheck> {
		/** The code itself, while it still works: live, and under five wrong guesses. */
		const live = db
			.selectFrom("emailCodes")
			.select("id")
			.where("id", "=", id)
			.where("purpose", "=", purpose)
			.where("expiresAt", ">", Date.now())
			.where("attempts", "<", MAX_ATTEMPTS);

		/** A right guess deletes the code and gives its user. */
		const used = await db
			.deleteFrom("emailCodes")
			.where("id", "in", live)
			.where("hash", "=", await hashToken(code))
			.returning("userId")
			.executeTakeFirst();
		if (used !== undefined) return { status: "accepted", userId: asUserId(used.userId) };

		/** A wrong one counts; with no live code to count against, or none left after it, it expired. */
		const counted = await db
			.updateTable("emailCodes")
			.set((eb) => ({ attempts: eb("attempts", "+", 1) }))
			.where("id", "in", live)
			.returning("attempts")
			.executeTakeFirst();
		if (counted === undefined || counted.attempts >= MAX_ATTEMPTS) return { status: "expired" };
		return { status: "wrong" };
	}

	/** Deletes the code, as when its email failed to send, so another can be sent at once. */
	async discard(id: EmailCodeId): Promise<void> {
		await db.deleteFrom("emailCodes").where("id", "=", id).execute();
	}
}

/**
 * CODE_DIGITS random digits, leading zeros kept: "048213". Each is a random 32-bit number modulo
 * 10: 2^32 = 429,496,729 × 10 + 6, so 0 to 5 are each 1 in 429 million likelier, too little to matter.
 */
function newCode(): string {
	return Array.from(crypto.getRandomValues(new Uint32Array(CODE_DIGITS)), (n) => n % 10).join("");
}
