import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import { localeFromAcceptLanguage } from "@/i18n/accept-language";
import { defaultLocale, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/config";

/**
 * Resolution order: the user's explicit choice (cookie), then the browser's languages
 * (Accept-Language), then Arabic.
 */
async function resolveLocale(): Promise<Locale> {
	const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
	if (isLocale(chosen)) return chosen;

	const negotiated = localeFromAcceptLanguage((await headers()).get("accept-language"));
	if (negotiated !== null) return negotiated;

	return defaultLocale;
}

export default getRequestConfig(async () => {
	const locale = await resolveLocale();
	return {
		locale,
		messages: (await import(`../../messages/${locale}.json`)).default,
	};
});
