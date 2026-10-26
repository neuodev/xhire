"use server";

import { models } from "@xhire/db/worker";

import { JoinSchema } from "@/components/join/schema";

/**
 * /join's server action. Every export of a "use server" file is a public endpoint the browser
 * can call; this one is meant to be, since anyone can join the waitlist.
 */

/**
 * Puts the email and LinkedIn on the waitlist. The form checks them before sending, so values
 * that do not check out here came from elsewhere, and are an error.
 */
export async function joinWaitlist(form: unknown): Promise<void> {
	await models.waitlist.join(JoinSchema.parse(form));
}
