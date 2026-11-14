"use server";

import { models } from "@xhire/db/worker";

import { requireRecruiterAccount } from "@/auth/recruiter";
import { NameFormSchema } from "@/components/recruiters/schema";

/**
 * A recruiter's server actions on their own account. Every export of a "use server" file is a
 * public endpoint the browser can call, so each re-checks who is calling, and nothing else is
 * exported from here.
 */

/**
 * Saves the signed-in recruiter's name, onboarding's first step. The form checks it before sending
 * it, so a name that does not check out here came from elsewhere, and is an error.
 */
export async function saveName(form: unknown): Promise<void> {
	const signedIn = await requireRecruiterAccount();
	await models.users.setName(signedIn.user.id, NameFormSchema.parse(form));
}
