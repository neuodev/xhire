"use server";

import { renderEmail } from "@xhire/email";
import { getLocale } from "next-intl/server";

import { withinContactLimits } from "@/auth/limit";
import { type ContactResult, ContactSchema } from "@/components/contact/schema";
import { SUPPORT } from "@/components/landing/footer";
import { toLocale } from "@/i18n/config";
import { sendEmail } from "@/server/email";

/**
 * Emails a message from /contact to our support inbox, replies going to its sender. Anyone can call
 * it, so it parses what it is sent. A bot that filled the hidden website field is told it was sent,
 * so it learns nothing:
 *   { name: "Galal", email: "galal@xhire.net", message: "Hi", website: "" } → "sent", emailed
 *   the same with website: "https://spam.example" → "sent", dropped
 */
export async function sendMessage(form: unknown): Promise<ContactResult> {
	/** A bot's message dropped, then one over /contact's own limits refused (auth/limit.ts). */
	const values = ContactSchema.parse(form);
	if (values.website !== "") return "sent";
	const allowed = await withinContactLimits(values.email);
	if (!allowed) return "limited";

	/** The message emailed to support in the sender's language, replies going back to them. */
	const email = await renderEmail({
		template: "contact-message",
		locale: toLocale(await getLocale()),
		name: values.name,
		email: values.email,
		message: values.message,
	});
	await sendEmail({ to: SUPPORT, replyTo: values.email, ...email });
	return "sent";
}
