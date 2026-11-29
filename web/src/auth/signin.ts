"use server";

import { models } from "@xhire/db/worker";
import { z } from "zod";

import { findLanding, readBack } from "@/auth/back";
import { checkCode, sendCode } from "@/auth/codes";
import { withinLimits } from "@/auth/limit";
import { isConfirmedBrowser, readFirstCompany, startSession } from "@/auth/session";
import {
	type ConfirmResult,
	ConfirmSchema,
	type SignInResult,
	SignInSchema,
} from "@/components/auth/schema";

/**
 * Signing in with an email and password, then the code a new browser is emailed. Every export of a
 * "use server" file is a public endpoint, so each parses what it is sent, and nothing else is
 * exported.
 */

/** What signing in is sent: the form, and the page they came from (auth/back.ts). */
const SignInInputSchema = SignInSchema.extend({ back: z.string().nullable() });

/**
 * Signs the user in on this browser, in the company they joined first, so their first page opens
 * there without moving them into it, and gives the page to go on to (findLanding). A user whose
 * email was never verified is emailed a code to verify it (confirmEmail, auth/signup.ts), and one
 * on a browser they never confirmed a code to sign in (confirmLogin); signing in again asks for
 * another:
 *   recruiter, from /r/billing → { status: "signed-in", next: "/r/billing" }
 *   never verified             → { status: "code", purpose: "verify-email", sent: "sent" }
 *   on a new browser           → { status: "code", purpose: "login", sent: "sent" }
 */
export async function signIn(input: unknown): Promise<SignInResult> {
	const values = SignInInputSchema.parse(input);
	const allowed = await withinLimits(values.email);
	if (!allowed) return { status: "limited" };

	const user = await models.users.authenticate({ email: values.email, password: values.password });
	if (user === null) return { status: "wrong" };
	if (!user.verified) {
		const sent = await sendCode({ user, purpose: "verify-email" });
		return { status: "code", purpose: "verify-email", sent };
	}
	const confirmed = await isConfirmedBrowser(user.id);
	if (!confirmed) {
		const sent = await sendCode({ user, purpose: "login" });
		return { status: "code", purpose: "login", sent };
	}

	await startSession({ userId: user.id, orgId: await readFirstCompany(user.id) });
	return {
		status: "signed-in",
		next: findLanding({ type: user.type, back: readBack(values.back) }),
	};
}

/**
 * Checks the code a new browser was emailed, within its limits (checkCode); the right one signs
 * the user in there, as signIn does, which confirms the browser, so it asks for no code again:
 *   recruiter, from nowhere → { status: "accepted", next: "/r/jobs" }
 */
export async function confirmLogin(input: unknown): Promise<ConfirmResult> {
	const values = ConfirmSchema.parse(input);
	const checked = await checkCode({ purpose: "login", code: values.code });
	if (checked.status !== "accepted") return { status: checked.status };

	/** The user, gone only when deleted between the check and now, as deleting them deletes the code. */
	const user = await models.users.byId(checked.userId);
	if (user === null) return { status: "expired" };

	await startSession({ userId: user.id, orgId: await readFirstCompany(user.id) });
	return {
		status: "accepted",
		next: findLanding({ type: user.type, back: readBack(values.back) }),
	};
}
