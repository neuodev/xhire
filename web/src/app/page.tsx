import { getLocale, getTranslations } from "next-intl/server";

import { setLocale } from "@/i18n/actions";

export default async function Home() {
	const locale = await getLocale();
	const t = await getTranslations("home");

	return (
		<main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
			{/* A form posting to a server action: works before hydration and without JS. */}
			<form action={setLocale.bind(null, locale === "ar" ? "en" : "ar")} className="self-end">
				<button type="submit" className="text-sm text-neutral-500 hover:text-neutral-900">
					{t("switchLocale")}
				</button>
			</form>
			<h1 className="text-4xl font-semibold leading-tight">{t("tagline")}</h1>
			<p className="text-lg text-neutral-600">{t("description")}</p>
			<span className="w-fit rounded-full bg-neutral-900 px-5 py-2.5 text-white">{t("cta")}</span>
		</main>
	);
}
