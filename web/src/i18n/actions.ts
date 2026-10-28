"use server";

import { auth } from "@clerk/nextjs/server";
import { asUserId } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { cookies } from "next/headers";

import { isLocale, LOCALE_COOKIE } from "@/i18n/config";

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Called from the language switcher. Setting a cookie in a server action makes Next
 * re-render the current route, so the page comes back in the new language with no reload. A
 * signed-in candidate's choice is saved too, for the emails we write them.
 */
export async function setLocale(locale: string): Promise<void> {
	if (!isLocale(locale)) return;
	(await cookies()).set(LOCALE_COOKIE, locale, {
		path: "/",
		maxAge: ONE_YEAR,
		sameSite: "lax",
	});
	const { userId } = await auth();
	const candidate = userId === null ? null : asUserId(userId);
	if (candidate !== null) await models.candidates.setLocale(candidate, locale);
}
