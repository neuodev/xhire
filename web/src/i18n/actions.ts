"use server";

/**
 * The language switcher's server action: it switches the page's language, and remembers a
 * signed-in candidate's choice for the emails we write them.
 */

import { safe } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";

import { auth } from "@/auth/session";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";

/** How long the language cookie lasts, in seconds: 60 × 60 × 24 × 365 = 31,536,000. */
const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Called from the language switcher. Setting a cookie in a server action makes Next
 * re-render the current route, so the page comes back in the new language with no reload. A
 * signed-in candidate's choice is saved too, for the emails we write them; a save that fails is
 * logged, and the switch stands all the same.
 */
export async function setLocale(locale: string): Promise<void> {
	if (!isLocale(locale)) return;
	(await cookies()).set(LOCALE_COOKIE, locale, {
		path: "/",
		maxAge: ONE_YEAR,
		sameSite: "lax",
	});
	const signedIn = await auth();
	if (signedIn === null) return;
	/** Saved for the emails we write them; the switch above stands even when this fails. */
	const saved = await safe(models.candidates.setLocale(signedIn.user.id, locale));
	if (saved.errored()) console.error("could not save the candidate's language", saved.error());
}
