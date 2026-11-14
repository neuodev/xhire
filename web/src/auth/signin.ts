"use server";

import type { OrgId, UserId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { z } from "zod";

import { findLanding, readBack } from "@/auth/back";
import { sendCode } from "@/auth/codes";
import { withinLimits } from "@/auth/limit";
import { startSession } from "@/auth/session";
import { type SignInResult, SignInSchema } from "@/components/auth/schema";

/**
 * Signing in with an email and password. Every export of a "use server" file is a public endpoint,
 * so it parses what it is sent, and nothing else is exported.
 */

/** What signing in is sent: the form, and the page they came from (auth/back.ts). */
const SignInInputSchema = SignInSchema.extend({ back: z.string().nullable() });

/**
 * Signs the user in on this browser, in the company they joined first, so their first page opens
 * there without moving them into it, and gives the page to go on to (findLanding). A user whose
 * email was never verified is emailed a new code instead, which confirmEmail (auth/signup.ts)
 * checks, so signing in again asks for another:
 *   recruiter, from /r/billing → { status: "signed-in", next: "/r/billing" }
 *   never verified             → { status: "unverified", sent: "sent" }
 */
export async function signIn(input: unknown): Promise<SignInResult> {
	const values = SignInInputSchema.parse(input);
	const allowed = await withinLimits(values.email);
	if (!allowed) return { status: "limited" };

	const user = await models.users.authenticate({ email: values.email, password: values.password });
	if (user === null) return { status: "wrong" };
	if (!user.verified)
		return { status: "unverified", sent: await sendCode({ user, purpose: "verify-email" }) };

	await startSession({ userId: user.id, orgId: await readFirstCompany(user.id) });
	return {
		status: "signed-in",
		next: findLanding({ type: user.type, back: readBack(values.back) }),
	};
}

/** The company the user joined first; none for a candidate, or a recruiter yet to set one up. */
async function readFirstCompany(userId: UserId): Promise<OrgId | null> {
	const first = (await models.members.listForUser(userId)).at(0);
	if (first === undefined) return null;
	return first.orgId;
}
