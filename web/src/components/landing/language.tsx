import { getLocale, getTranslations } from "next-intl/server";

import { Button } from "@/components/common/button";
import { setLocale } from "@/i18n/actions";

/**
 * The language switch, in the header and the footer: the other language's code ("en" on the
 * Arabic page), named in full for screen readers. A form posting to a server action, so it
 * works before hydration and without JavaScript.
 */
export async function Language() {
	const next = (await getLocale()) === "ar" ? "en" : "ar";
	const t = await getTranslations("home");

	return (
		<form action={setLocale.bind(null, next)}>
			<Button
				type="submit"
				variant="ghost"
				track="switch-language"
				aria-label={t("switchLocale")}
				className="font-mono"
			>
				{next}
			</Button>
		</form>
	);
}
