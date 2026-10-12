import { route } from "@xhire/common";
import { getTranslations } from "next-intl/server";

import { ButtonLink } from "@/components/common/button";

/** Any URL that matches no route, and any page that calls notFound(). */
export default async function NotFound() {
	const t = await getTranslations("notFound");

	return (
		<main className="mx-auto flex min-h-dvh max-w-2xl flex-col items-start justify-center gap-6 px-6">
			<p className="text-mono-eyebrow text-mute">{t("eyebrow")}</p>
			<h1 className="text-heading-lg text-ink md:text-display-xl">{t("title")}</h1>
			<p className="text-body-lg text-body">{t("description")}</p>
			<ButtonLink href={route("home")} size="lg" track="home">
				{t("home")}
			</ButtonLink>
		</main>
	);
}
