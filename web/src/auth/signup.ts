"use server";

import { SignUpTypeSchema } from "@xhire/db/schemas";
import { hashPassword, models } from "@xhire/db/worker";

import { findReturn, readBack, routeBack } from "@/auth/back";
import { checkCode, sendCode } from "@/auth/codes";
import { createGoogleAccount } from "@/auth/google";
import { withinLimits } from "@/auth/limit";
import { startSession } from "@/auth/session";
import {
	type ConfirmResult,
	ConfirmSchema,
	type GoogleSignupResult,
	GoogleSignupSchema,
	type SignUpResult,
	SignUpSchema,
} from "@/components/auth/schema";

/**
 * Signing up: the account, then the code emailed to confirm it, or, after Google, its type. Every
 * export of a "use server" file is a public endpoint, so each parses what it is sent, and nothing
 * else is exported.
 */

/**
 * Signs up the account, unverified, and emails its code. Sending it again, or again after changing
 * the email, signs up afresh, so it is also how a new code is asked for. A verified email is taken.
 */
export async function signUp(form: unknown): Promise<SignUpResult> {
	const values = SignUpSchema.parse(form);
	const allowed = await withinLimits(values.email);
	if (!allowed) return "limited";

	const user = await models.users.register({
		email: values.email,
		password: await hashPassword(values.password),
		type: values.type,
	});
	if (user === null) return "taken";
	return sendCode({ user, purpose: "verify-email" });
}

/**
 * Checks the code typed in this browser, within its limits (checkCode); the right one verifies the
 * email, in the same batch that uses it up (models/codes.ts), signs the user in, and gives their
 * onboarding, which then goes on to the page they came from, when it is their side's:
 *   candidate, from /c/jobs/so6qEt0 → /c/onboarding?redirectUrl=%2Fc%2Fjobs%2Fso6qEt0
 *   recruiter, from nowhere         → /r/onboarding?redirectUrl=%2Fr%2Fjobs
 */
export async function confirmEmail(input: unknown): Promise<ConfirmResult> {
	const values = ConfirmSchema.parse(input);
	const checked = await checkCode({ purpose: "verify-email", code: values.code });
	if (checked.status !== "accepted") return { status: checked.status };

	/** The user, gone only when deleted between the check and now, as deleting them deletes the code. */
	const user = await models.users.byId(checked.userId);
	if (user === null) return { status: "expired" };

	const type = SignUpTypeSchema.parse(user.type);
	await startSession({ userId: user.id, orgId: null });
	const back = findReturn({ type, back: readBack(values.back) });
	const onboarding = type === "candidate" ? "cOnboarding" : "rOnboarding";
	return { status: "accepted", next: routeBack(onboarding, back) };
}

/**
 * Makes the account Google's sign-in left to make, with no account for its email, as the type
 * picked after it (auth/google.ts): onboarding next, or sign-in when it expired.
 */
export async function signUpWithGoogle(input: unknown): Promise<GoogleSignupResult> {
	const values = GoogleSignupSchema.parse(input);
	return createGoogleAccount(values.type);
}
