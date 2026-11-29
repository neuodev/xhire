import {
	CODE_DIGITS,
	CODE_LIFETIME_MS,
	CODE_RESEND_AFTER_MS,
	type EmailCodeId,
	EmailCodeIdSchema,
	type EmailCodePurpose,
	msOf,
	newEmailCodeId,
	type UserId,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

import { hashToken, isSameHash } from "@/cipher";
import { batch, db } from "@/db";
import type { CodeCheck, CodeStart } from "@/schemas/auth";

/** The guesses a code takes before it stops working. */
export const MAX_ATTEMPTS = 5;

/**
 * What a spent code's hash is replaced with, as signing up again spends the pending one
 * (models/users.ts): no SHA-256 in hex is five characters, so no guess ever matches it.
 */
export const SPENT_HASH = "spent";

/**
 * The wrong guesses a user's codes for one purpose take between them over FAILURE_WINDOW_MS,
 * however many codes are sent: at a million codes, 20 wrong guesses a day find one 1 time in
 * 1,000,000 / 20 = 50,000, where five per code, a code a minute, would allow 5 × 1,440 = 7,200.
 */
const MAX_FAILURES = 20;

/** How far back wrong guesses count against MAX_FAILURES: a day. */
const FAILURE_WINDOW_MS = msOf("1d");

/**
 * The codes a user is sent for one purpose over SEND_WINDOW_MS, whoever asks for them: with the
 * minute's wait alone, anyone could send 60 an hour to anyone's inbox, each replacing the last.
 */
const MAX_SENDS = 5;

/** How far back codes sent count against MAX_SENDS: an hour. */
const SEND_WINDOW_MS = msOf("1h");

/**
 * The one-time codes we email (email_codes), each kept as a SHA-256 until used. A user has one
 * pending code per purpose: a new one replaces it. Their wrong guesses are kept a day longer
 * (email_code_failures), so a user's codes for one purpose take MAX_FAILURES a day between them,
 * and the codes sent an hour (email_code_sends), so they are sent MAX_SENDS an hour.
 *
 *   await codes.start({ userId, purpose: "login" })              → { status: "started", id, code }
 *   await codes.start({ userId, purpose: "login" }), 20 s later  → { status: "waiting", id }
 *   await codes.check({ id, purpose: "login", code: "111111" })  → { status: "wrong" }
 *   await codes.check({ id, purpose: "login", code: "048213" })  → { status: "accepted", userId }
 *   await codes.check({ id, purpose: "login", code: "048213" })  → { status: "expired" }
 *   20 wrong guesses at their login codes today, then any guess → { status: "locked" }
 *   a 6th login code within the hour                            → { status: "capped" }
 */
export class EmailCodes {
	/**
	 * A new code for the user and purpose, shown only now (CodeStart); while the last one is under
	 * a minute old, that one's id instead, so the browser asking can take the code already sent; or
	 * none past the hour's five. A new one replaces their pending one, and is noted as sent, and
	 * every expired code, wrong guess over a day old and send over an hour old is deleted, all in
	 * the same batch. The two caps are read before that batch, so two asks at the same moment may
	 * both pass them: the most a cap is passed by is the asks that land in that moment, which the
	 * request limits (web's auth/limit.ts) keep to a handful.
	 *   last code 30 s ago → { status: "waiting", id: its id };  2 minutes ago → replaced
	 *   5 codes sent in the last hour → { status: "capped" }
	 */
	async start({
		userId,
		purpose,
	}: {
		userId: UserId;
		purpose: EmailCodePurpose;
	}): Promise<CodeStart> {
		const now = Date.now();

		/** The pending code, sent 30 seconds ago → waiting for it; 2 minutes ago → replaced. */
		const pending = await db
			.selectFrom("emailCodes")
			.select(["id", "createdAt"])
			.where("userId", "=", userId)
			.where("purpose", "=", purpose)
			.executeTakeFirst();
		if (pending !== undefined && now - pending.createdAt < CODE_RESEND_AFTER_MS)
			return { status: "waiting", id: EmailCodeIdSchema.parse(pending.id) };

		const sent = await countSends({ userId, purpose, since: now - SEND_WINDOW_MS });
		if (sent >= MAX_SENDS) return { status: "capped" };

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
			db.deleteFrom("emailCodeFailures").where("createdAt", "<=", now - FAILURE_WINDOW_MS),
			db.deleteFrom("emailCodeSends").where("createdAt", "<=", now - SEND_WINDOW_MS),
			db.insertInto("emailCodes").values({
				id,
				userId,
				purpose,
				hash: await hashToken(code),
				expiresAt: now + CODE_LIFETIME_MS,
				createdAt: now,
			}),
			db.insertInto("emailCodeSends").values({ codeId: id, userId, purpose, createdAt: now }),
		]);
		return { status: "started", id, code };
	}

	/**
	 * Checks a guess at the code. Every guess, right or wrong, is first counted, as a wrong one,
	 * against the code's five and the user's day (countGuess), in one atomic batch that takes it
	 * only while both have room, so guesses sent at once cannot slip in over either limit: ten at
	 * once → five counted, five refused. The guess is then compared in constant time, and a right
	 * one is used up as it is accepted, taking back its count against the day, so it works once
	 * even when two right guesses race; a right verify-email code verifies its user's email as it
	 * is used up (acceptCode). The fifth wrong guess expires the code.
	 *   1st to 4th wrong → { status: "wrong" };  5th wrong → { status: "expired" }
	 *   right, under five → { status: "accepted", userId };  any guess after → { status: "expired" }
	 *   a live code, the day's 20 wrong guesses taken → { status: "locked" }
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
		const counted = await countGuess({ id, purpose });
		if (counted === null) return refuseGuess({ id, purpose });

		const right = isSameHash(counted.hash, await hashToken(code));
		if (right) return acceptCode({ id, purpose, counted });
		if (counted.attempts >= MAX_ATTEMPTS) return { status: "expired" };
		return { status: "wrong" };
	}

	/**
	 * Deletes the code, as when its email failed to send, so another can be sent at once; its send
	 * goes with it in the same batch, as no email went, so it counts against no cap.
	 */
	async discard(id: EmailCodeId): Promise<void> {
		await batch([
			db.deleteFrom("emailCodes").where("id", "=", id),
			db.deleteFrom("emailCodeSends").where("codeId", "=", id),
		]);
	}
}

/** The codes sent to the user for `purpose` since then: 3 in the last hour → 3. */
async function countSends({
	userId,
	purpose,
	since,
}: {
	userId: UserId;
	purpose: EmailCodePurpose;
	/** In milliseconds. */
	since: number;
}): Promise<number> {
	const row = await db
		.selectFrom("emailCodeSends")
		.select((eb) => eb.fn.countAll().as("sent"))
		.where("userId", "=", userId)
		.where("purpose", "=", purpose)
		.where("createdAt", ">", since)
		.executeTakeFirstOrThrow();
	return z.number().int().parse(row.sent);
}

/** A guess counted against its code: the code's hash, its user, and its guesses with this one. */
const CountedSchema = z.strictObject({
	hash: z.string(),
	userId: UserIdSchema,
	attempts: z.number().int(),
});

type Counted = z.infer<typeof CountedSchema>;

/**
 * Counts a guess against the code and its user's day, and gives what the guess is checked against;
 * null when either has no room left, or the code is gone, used or replaced. It is one batch, which
 * D1 runs atomically, so no other guess comes between its two statements:
 *   1. a wrong guess written (email_code_failures), numbered the code's next, only while the code
 *      is live (for `purpose`, unexpired, under five guesses) and its user's wrong guesses for the
 *      purpose over the last day are under twenty;
 *   2. the code's guesses counted, only when that guess was written, so the two counts move as one.
 *   attempts 2, 7 wrong today → attempts 3, 8 today: { hash: "9b1e…", userId: "3f9a…", attempts: 3 }
 *   attempts 5 → null;  attempts 1, 20 wrong today → null
 */
async function countGuess({
	id,
	purpose,
}: {
	id: EmailCodeId;
	purpose: EmailCodePurpose;
}): Promise<Counted | null> {
	const now = Date.now();

	/** The code's next guess, written as a wrong one while the code and the day have room. */
	const fail = db
		.insertInto("emailCodeFailures")
		.columns(["codeId", "attempt", "userId", "purpose", "createdAt"])
		.expression((eb) =>
			eb
				.selectFrom("emailCodes")
				.select((select) => [
					"id",
					select("attempts", "+", 1).as("attempt"),
					"userId",
					"purpose",
					select.val(now).as("createdAt"),
				])
				.where("id", "=", id)
				.where("purpose", "=", purpose)
				.where("expiresAt", ">", now)
				.where("attempts", "<", MAX_ATTEMPTS)
				.where((where) =>
					where(
						where
							.selectFrom("emailCodeFailures")
							.select((count) => count.fn.countAll().as("failures"))
							.whereRef("emailCodeFailures.userId", "=", "emailCodes.userId")
							.where("emailCodeFailures.purpose", "=", purpose)
							.where("emailCodeFailures.createdAt", ">", now - FAILURE_WINDOW_MS),
						"<",
						MAX_FAILURES,
					),
				),
		);

	/** The code's guesses counted, when the guess numbered its next was just written. */
	const count = db
		.updateTable("emailCodes")
		.set((eb) => ({ attempts: eb("attempts", "+", 1) }))
		.where("id", "=", id)
		.where((eb) =>
			eb.exists(
				eb
					.selectFrom("emailCodeFailures")
					.select("emailCodeFailures.codeId")
					.where("emailCodeFailures.codeId", "=", id)
					.where("emailCodeFailures.attempt", "=", eb("emailCodes.attempts", "+", 1)),
			),
		)
		.returning(["hash", "userId", "attempts"]);

	const [, counted] = await batch([fail, count]);
	const row = counted?.rows.at(0);
	if (row === undefined) return null;
	return CountedSchema.parse(row);
}

/**
 * What a guess no code took comes to: locked when the code is still live, as then only its user's
 * day of wrong guesses refused it; expired otherwise. The code is read again, after the guess was
 * refused, but its state only moves one way (guesses up, then gone), so a live code here was live
 * when it refused the guess.
 */
async function refuseGuess({
	id,
	purpose,
}: {
	id: EmailCodeId;
	purpose: EmailCodePurpose;
}): Promise<CodeCheck> {
	const live = await db
		.selectFrom("emailCodes")
		.select("id")
		.where("id", "=", id)
		.where("purpose", "=", purpose)
		.where("expiresAt", ">", Date.now())
		.where("attempts", "<", MAX_ATTEMPTS)
		.executeTakeFirst();
	if (live === undefined) return { status: "expired" };
	return { status: "locked" };
}

/** A used code's row, as the batch that deletes it returns it. */
const UsedSchema = z.strictObject({ userId: UserIdSchema });

/**
 * Accepts the code a right guess named for its user, using it up: it is deleted while it is still
 * the code the guess was compared against (its hash); expired when another right guess used it
 * first, or signing up again spent it (models/users.ts). The guess's count against the day goes
 * in the same batch, as it was right. A verify-email code verifies its user's email in the same
 * batch too, on the same condition, so nothing can change the account between the code being used
 * and the email verified: a sign-up again either spends the code first, and neither happens, or
 * comes after, and finds the email verified, so taken.
 */
async function acceptCode({
	id,
	purpose,
	counted,
}: {
	id: EmailCodeId;
	purpose: EmailCodePurpose;
	counted: Counted;
}): Promise<CodeCheck> {
	/** The code's user, while it is still the code compared: none once used or spent. */
	const holder = db
		.selectFrom("emailCodes")
		.select("userId")
		.where("id", "=", id)
		.where("hash", "=", counted.hash);

	/** The guess, written as a wrong one as it was counted, taken back. */
	const unfail = db
		.deleteFrom("emailCodeFailures")
		.where("codeId", "=", id)
		.where("attempt", "=", counted.attempts);

	/** For a verify-email code, its user's email marked verified, unless it already was. */
	const verify = db
		.updateTable("users")
		.set({ emailVerifiedAt: Date.now() })
		.where("id", "in", holder)
		.where("emailVerifiedAt", "is", null);

	/** The code deleted, with the user it was for. */
	const use = db
		.deleteFrom("emailCodes")
		.where("id", "=", id)
		.where("hash", "=", counted.hash)
		.returning("userId");

	const results = await batch(purpose === "verify-email" ? [unfail, verify, use] : [unfail, use]);
	const used = results.at(-1)?.rows.at(0);
	if (used === undefined) return { status: "expired" };
	return { status: "accepted", userId: UsedSchema.parse(used).userId };
}

/** How many values a decimal digit takes: 0 to 9. */
const DIGIT_VALUES = 10;

/**
 * CODE_DIGITS random digits, leading zeros kept: "048213". Each is a random 32-bit number modulo
 * DIGIT_VALUES: 2^32 = 429,496,729 × 10 + 6, so 0 to 5 are each 1 in 429 million likelier, too
 * little to matter.
 */
function newCode(): string {
	return Array.from(
		crypto.getRandomValues(new Uint32Array(CODE_DIGITS)),
		(n) => n % DIGIT_VALUES,
	).join("");
}
