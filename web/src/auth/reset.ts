"use server";

import { hashPassword, models } from "@xhire/db/worker";
import { z } from "zod";

import { findLanding, readBack, routeBack } from "@/auth/back";
import { checkCode, sendCode } from "@/auth/codes";
import { withinLimits } from "@/auth/limit";
import { isRecentSignIn, protect, readFirstCompany, startSession } from "@/auth/session";
import {
	type ConfirmResult,
	ConfirmSchema,
	type NewPasswordResult,
	NewPasswordSchema,
	ResetEmailSchema,
	type ResetResult,
} from "@/components/auth/schema";

/**
 * Resetting a forgotten password: the email, the code we email to it, then the new password. Every
 * export of a "use server" file is a public endpoint, so each parses what it is sent, and nothing
 * else is exported.
 */

/**
 * Emails a reset code to the email's verified account. The answer is the same whether or not it
 * has one, so it never tells which emails are ours:
 *   "galal@xhire.net" → "sent";  "nobody@xhire.net" → "sent"
 */
export async function askReset(form: unknown): Promise<ResetResult> {
	const values = ResetEmailSchema.parse(form);
	const allowed = await withinLimits(values.email);
	if (!allowed) return "limited";

	const user = await models.users.findVerified(values.email);
	if (user !== null) await sendCode({ user, purpose: "reset-password" });
	return "sent";
}

/**
 * Checks the code typed in this browser, within its limits (checkCode); the right one signs the
 * user in here, in the company they joined first, as signing in does, and goes on to the new
 * password:
 *   from /r/billing → { status: "accepted", next: "/reset-password?redirectUrl=%2Fr%2Fbilling" }
 */
export async function confirmReset(input: unknown): Promise<ConfirmResult> {
	const values = ConfirmSchema.parse(input);
	const checked = await checkCode({ purpose: "reset-password", code: values.code });
	if (checked.status !== "accepted") return { status: checked.status };

	await startSession({ userId: checked.userId, orgId: await readFirstCompany(checked.userId) });
	return { status: "accepted", next: routeBack("resetPassword", readBack(values.back)) };
}

/** What saving the new password is sent: it, and the page they came from (auth/back.ts). */
const SaveSchema = NewPasswordSchema.extend({ back: z.string().nullable() });

/**
 * Sets the signed-in user's new password and signs out every other browser, while the session is
 * one the reset code just started (isRecentSignIn); either way, gives the page to go on to
 * (findLanding):
 *   recruiter, 3 minutes after the code  → { status: "saved", next: "/r/jobs" }
 *   recruiter, 12 minutes after the code → { status: "expired", next: "/r/jobs" }, nothing changed
 */
export async function savePassword(input: unknown): Promise<NewPasswordResult> {
	const values = SaveSchema.parse(input);
	const signedIn = await protect();
	const next = findLanding({ type: signedIn.user.type, back: readBack(values.back) });
	if (!isRecentSignIn(signedIn.session)) return { status: "expired", next };

	await models.users.setPassword(signedIn.user.id, await hashPassword(values.password));
	await models.sessions.endOthers({ userId: signedIn.user.id, id: signedIn.session.id });
	return { status: "saved", next };
}
