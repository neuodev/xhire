import { getLocale, getTranslations } from "next-intl/server";

import { LanguageButton } from "@/components/landing/switch";
import { setLocale } from "@/i18n/actions";

/**
 * The language switch, in the header and the footer: the other language's code ("en" on the
 * Arabic page), named in full for screen readers. A form posting to a server action, so it
 * works before hydration and without JavaScript; once the page runs, it switches as the rest of
 * the app does, saying so until the page comes back in the language (landing/switch.tsx).
 */
export async function Language() {
	const next = (await getLocale()) === "ar" ? "en" : "ar";
	const t = await getTranslations("home");
	return (
		<LanguageButton next={next} label={t("switchLocale")} action={setLocale.bind(null, next)} />
	);
}
