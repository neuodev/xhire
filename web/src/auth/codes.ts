import "server-only";

import {
	CODE_LIFETIME_MS,
	type EmailCodeId,
	EmailCodeIdSchema,
	type EmailCodePurpose,
	safe,
	secondsOf,
} from "@xhire/common";
import type { CodeCheck, User } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";
import { renderEmail } from "@xhire/email";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";

import { withinLimits } from "@/auth/limit";
import { CODE_COOKIE, clearedCookie, serverCookie } from "@/auth/session";
import { toLocale } from "@/i18n/config";
import { sendEmail } from "@/server/email";

/**
 * The one-time codes we email (models/codes.ts): to verify an email, confirm a new browser, or
 * reset a password. The pending code's id rides in a cookie, so a code works only in the browser
 * that asked for it (CODE_COOKIE, auth/session.ts). For server actions, which check who is asking,
 * and their limits (auth/limit.ts), before sending a code; checking one keeps its own limits
 * (checkCode).
 */

/**
 * What sending came to (CodeStart): sent; waiting, as the last code is under a minute old, which
 * this browser can now take; or capped, as the user was sent the hour's codes for the purpose.
 */
export type CodeSend = "sent" | "waiting" | "capped";

/**
 * Emails the user a new code for `purpose`, in the reader's language. One whose email fails to
 * send is discarded, so another can be asked for at once, and the failure is thrown. While the
 * last code is under a minute old, none is sent, but this browser is given that code's id, so the
 * code already in the inbox works here: someone else asking for it (a reset of another's email)
 * can no longer leave the inbox's owner with a code their browser cannot use.
 *   first ask → "sent";  again 20 s later → "waiting", the first code usable here;  6th in an hour → "capped"
 */
export async function sendCode({
	user,
	purpose,
}: {
	user: Pick<User, "id" | "email">;
	purpose: EmailCodePurpose;
}): Promise<CodeSend> {
	const started = await models.emailCodes.start({ userId: user.id, purpose });
	if (started.status === "capped") return "capped";
	if (started.status === "waiting") {
		await keepCode(started.id);
		return "waiting";
	}

	const email = await renderEmail({
		template: `auth-${purpose}` as const,
		locale: toLocale(await getLocale()),
		code: started.code,
	});
	/** A failed send is the error thrown, even when discarding its code fails too. */
	const sent = await safe(sendEmail({ to: user.email, ...email }));
	if (sent.errored()) await safe(models.emailCodes.discard(started.id));
	sent.unwrap();

	await keepCode(started.id);
	return "sent";
}

/** Keeps the pending code's id in this browser, for as long as a code lasts, to check it here. */
async function keepCode(id: EmailCodeId): Promise<void> {
	(await cookies()).set(CODE_COOKIE, id, serverCookie(secondsOf(CODE_LIFETIME_MS)));
}

/** What checking a code came to (CodeCheck), or limited: too many guesses this minute (auth/limit.ts). */
export type CodeConfirm = CodeCheck | { status: "limited" };

/**
 * Checks a code typed in this browser against its pending one for `purpose`, within the limits
 * for the code's id and the IP (auth/limit.ts), which every confirm action goes through; an
 * accepted one clears the cookie.
 *   right → { status: "accepted", userId };  wrong → { status: "wrong" }
 *   none pending here, used, or past its time or guesses → { status: "expired" }
 *   the code's 6th guess this minute, or the IP's 11th request → { status: "limited" }
 */
export async function checkCode({
	purpose,
	code,
}: {
	purpose: EmailCodePurpose;
	code: string;
}): Promise<CodeConfirm> {
	const jar = await cookies();
	const id = EmailCodeIdSchema.safeParse(jar.get(CODE_COOKIE)?.value);
	if (!id.success) return { status: "expired" };
	const allowed = await withinLimits(id.data);
	if (!allowed) return { status: "limited" };

	const checked = await models.emailCodes.check({ id: id.data, purpose, code });
	if (checked.status === "accepted") jar.delete(clearedCookie(CODE_COOKIE));
	return checked;
}
