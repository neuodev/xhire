"use server";

import { hashPassword, models } from "@xhire/db/worker";
import { z } from "zod";

import { findLanding, readBack, routeBack } from "@/auth/back";
import { checkCode, sendCode } from "@/auth/codes";
import { withinLimits } from "@/auth/limit";
import { canReset, protect, readFirstCompany, startSession } from "@/auth/session";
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
 * Emails a reset code to the email's verified account, and says truly what came of it (sendCode):
 * a code asked for under a minute ago, by anyone, is "waiting", and works in this browser, so the
 * inbox's owner can use the code they got even when someone else asked for it; the hour's five
 * sent, "capped" (models/codes.ts), so no one can keep replacing another's code. An email with no
 * account is "sent", as if it had one:
 *   "galal@xhire.net" → "sent";  again 20 s later → "waiting";  a 6th in the hour → "capped"
 *   "nobody@xhire.net" → "sent"
 * "waiting" and "capped" come only for an account, so they tell that the email has one; sign-up
 * tells as much already ("taken"), so nothing that was hidden is given away.
 */
export async function askReset(form: unknown): Promise<ResetResult> {
	const values = ResetEmailSchema.parse(form);
	const allowed = await withinLimits(values.email);
	if (!allowed) return "limited";

	const user = await models.users.findVerified(values.email);
	if (user === null) return "sent";
	return sendCode({ user, purpose: "reset-password" });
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

	const orgId = await readFirstCompany(checked.userId);
	await startSession({ userId: checked.userId, orgId, reset: true });
	return { status: "accepted", next: routeBack("resetPassword", readBack(values.back)) };
}

/** What saving the new password is sent: it, and the page they came from (auth/back.ts). */
const SaveSchema = NewPasswordSchema.extend({ back: z.string().nullable() });

/**
 * Sets the signed-in user's new password and signs out every other browser, with the reset grant
 * the code gave this session (canReset), used up in the same batch, so it sets one password, once
 * (Sessions.resetPassword); then disconnects every app connected to our MCP server. Either way,
 * gives the page to go on to (findLanding):
 *   recruiter, 3 minutes after the code  → { status: "saved", next: "/r/jobs" }
 *   recruiter, 12 minutes after the code → { status: "expired", next: "/r/jobs" }, nothing changed
 *   saved already, or a password's session → { status: "expired", next: "/r/jobs" }, nothing changed
 */
export async function savePassword(input: unknown): Promise<NewPasswordResult> {
	const values = SaveSchema.parse(input);
	const signedIn = await protect();
	const next = findLanding({ type: signedIn.user.type, back: readBack(values.back) });
	if (!canReset(signedIn.session)) return { status: "expired", next };

	/** The new password, the other browsers signed out, and the grant used up, in one batch. */
	const saved = await models.sessions.resetPassword({
		id: signedIn.session.id,
		userId: signedIn.user.id,
		password: await hashPassword(values.password),
	});
	if (!saved) return { status: "expired", next };

	/** Nothing left of whoever had the old password: the apps they connected, whose tokens outlive it. */
	await models.connections.disconnectAll(signedIn.user.id);
	return { status: "saved", next };
}
